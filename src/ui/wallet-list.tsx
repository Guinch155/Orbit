import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { Dec } from "../core/decimal/decimal";
import type { Wallet } from "../domain/types";
import { COSMOS_CHAINS } from "../blockchain/cosmos/chains";
import { EVM_CHAINS } from "../blockchain/evm/connector";
import { useApp, useData } from "./context";
import { AssetBadge, Modal, Spinner } from "./components";
import { baseHistoryState } from "./swipe-drawer";
import { attachPressDrag, type PressDragHandlers } from "./press-drag";
import { RestakeChip } from "./restake";
import { money, relative } from "./format";
import { reveal } from "./reveal";
import { tr, locale } from "./i18n";

type View = "groups" | "type" | "network";
type Sort = "manual" | "value" | "name";
type Step = { status: string; step: string; message?: string };
type Section = { id: string; name: string; ws: Wallet[]; kind: "group" | "none" | "closed" | "auto" };

/** Token qui représente un réseau (icône de la ligne). */
const iconOf = (n: string): string | null => COSMOS_CHAINS[n]?.nativeAsset ?? EVM_CHAINS[n]?.native ?? ({ bitcoin: "btc", solana: "sol", theta: "theta", bittensor: "tao", hyperliquid: "hype" } as Record<string, string>)[n] ?? null;

/** Une ligne. Mémorisée : pendant une synchro, seule la ligne du wallet lu est redessinée. */
const Row = memo(function Row({ w, open, picking, picked, value, step, failed, net, closed, busy, on }: {
  w: Wallet; open: boolean; picking: boolean; picked: boolean; value: Dec | undefined; step: Step | undefined; failed: string | null; net: string; closed: string; busy: boolean;
  on: (what: "main" | "sync" | "stop" | "copy", w: Wallet) => void;
}) {
  const { currency } = useApp();
  const running = step?.status === "running", icon = iconOf(w.network);
  return (
    <div className="wl-row">
      <button className="wl-main" onClick={() => on("main", w)} aria-expanded={picking ? undefined : open} aria-pressed={picking ? picked : undefined}>
        <span className={"wl-ico" + (picked ? " on" : "")} aria-hidden="true">{picked ? "✓" : icon ? <AssetBadge id={icon} symbol={icon.toUpperCase()} size={30} /> : <span className="wl-ico-txt">{w.name.slice(0, 1).toUpperCase()}</span>}</span>
        <span className="wl-id">
          <span className="wl-name"><strong>{w.name}</strong> <RestakeChip walletId={w.id} />{closed && <span className="closed-chip" title={tr("Compte clôturé : plus synchronisé, son historique reste")}>{tr("clôturé le ")}{new Date(closed).toLocaleDateString(locale())}</span>}</span>
          <span className="wl-sub">
            {w.isOwned === false ? tr("Pas à toi, hors calculs · ") : ""}{net}
            {w.address && <span className="wl-addr"> · </span>}{w.address && <span className="wl-addr mono copyable" title={tr("Cliquer pour copier l'adresse")} onClick={(e) => { if (picking) return; e.stopPropagation(); on("copy", w); }}>{w.address.slice(0, 8)}…{w.address.slice(-4)}</span>}
            {" · "}
            {running ? <span className="wl-step" title={tr(step!.step)}><Spinner /> {tr(step!.step)}</span>
              : step?.status === "pending" ? <span className="wl-step">{tr("en attente…")}</span>
              : step?.status === "done" || step?.status === "error" ? <span className={"wl-step " + (step.status === "error" ? "loss" : "")} title={tr(step.message)}>{step.status === "error" ? "× " : "✓ "}{tr(step.message ?? step.step)}</span>
              : <>{failed ? <span className="loss" title={tr(failed)}>{"× "}</span> : null}{w.address ? relative(w.lastSync) : "import"}</>}
          </span>
        </span>
        <span className="wl-val">{value ? money(value, currency) : "—"}</span>
      </button>
      {w.address && !closed && !picking && (running
        ? <button className="btn-icon wl-sync-btn" onClick={() => on("stop", w)} title={tr("Arrêter la synchro de ce wallet (les autres continuent)")} aria-label={tr("Arrêter la synchro de {0}", w.name)}>■</button>
        : <button className="btn-icon wl-sync-btn" onClick={() => on("sync", w)} title={busy ? tr("Synchroniser ce wallet maintenant (passe en tête de la synchro en cours)") : tr("Synchroniser ce wallet")} aria-label={tr("Synchroniser {0}", w.name)}>↻</button>)}
    </div>
  );
});

/** Menu « ⋯ » d'une section : fermé dès qu'on touche ailleurs. */
function HeadMenu({ children, label }: { children: (close: () => void) => ReactNode; label: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => { if (ref.current) ref.current.open = false; }, []);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!(e.target instanceof Node && ref.current?.contains(e.target))) close(); };
    document.addEventListener("pointerdown", out, true);
    return () => document.removeEventListener("pointerdown", out, true);
  }, [open, close]);
  return <details className="wl-menu" ref={ref} onToggle={(e) => setOpen(e.currentTarget.open)}><summary aria-label={label} title={label}>⋯</summary>{open && <div className="menu-panel wl-menu-panel">{children(close)}</div>}</details>;
}

/**
 * Liste des wallets, sur une seule colonne. Aucun mode « édition » : appui long pour cocher, appui long puis glisser
 * pour déplacer (d'un groupe à l'autre aussi) ; à la souris, glisser ou clic droit. Voir press-drag.ts.
 */
export function WalletList(props: {
  focus?: string;
  version?: number;
  wallets: Wallet[];
  order: string[];
  onOrder: (ids: string[]) => Promise<void>;
  values: Map<string, Dec>;
  statuses: Record<string, { ok: boolean; at: string; message: string } | null | undefined>;
  busy: boolean;
  onSync: (w: Wallet) => void;
  onSyncMany: (ids: string[]) => void;
  progress: (id: string) => Step | undefined;
  onRetire: (network: string) => Promise<void>;
  onEdit: (w: Wallet) => void;
  onExport: (w: Wallet) => void;
  onDelete: (w: Wallet) => Promise<void>;
  /** showAll : « tous les tokens » coché pour la section du wallet */
  detail: (w: Wallet, showAll: boolean) => ReactNode;
}) {
  const { app, currency, toast } = useApp();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  // notification : le wallet concerné s'ouvre et vient à l'écran
  useEffect(() => {
    if (!props.focus) return;
    setOpen((o) => new Set([...o, props.focus!]));
    return reveal(`[data-wallet="${CSS.escape(props.focus)}"]`);
  }, [props.focus]);
  const groups = useData(() => app.walletGroups(), [props.version]);
  const st = useData(() => app.settings(), [props.version]);
  // affichage immédiat de ce que tu viens de faire ; l'enregistrement suit
  const [local, setLocal] = useState<{ order?: string[]; groups?: { id: string; name: string }[]; of?: Record<string, string>; set: Record<string, string> }>({ set: {} });
  const setting = (k: string) => local.set[k] ?? st.data?.[k];
  const save = (k: string, v: string) => { setLocal((l) => ({ ...l, set: { ...l.set, [k]: v } })); void app.setSetting(k, v); };
  const view = (setting("wallet_view") as View | undefined) ?? "groups";
  const sort = (setting("wallet_sort") as Sort | undefined) ?? "manual";
  const folded = useMemo(() => new Set((setting("wallet_fold") ?? "").split(",").filter(Boolean)), [local, st.data]);
  const showAllOf = (id: string) => (setting(`wallets_show_all:${id}`) ?? st.data?.wallets_show_all) === "1";
  const closedAt = (id: string) => st.data?.[`wallet_closed:${id}`] || "";
  const of = local.of ?? groups.data?.of ?? {}, gs = local.groups ?? groups.data?.groups ?? [];
  const order = local.order ?? props.order;
  const nets = useMemo(() => new Map(app.networks().map((n) => [n.id, n])), [app]);
  const label = (n: string) => nets.get(n)?.label ?? (n === "manual" ? tr("compte") : n);

  const sections = useMemo((): Section[] => {
    const rank = new Map<string, number>(order.map((id: string, i: number) => [id, i] as [string, number]));
    const list = [...props.wallets].sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6) || a.createdAt.localeCompare(b.createdAt));
    if (sort === "value") list.sort((a, b) => (props.values.get(b.id)?.toNumber() ?? 0) - (props.values.get(a.id)?.toNumber() ?? 0));
    if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    const live = list.filter((w) => !closedAt(w.id));
    const out: Section[] = [];
    if (view === "groups") {
      for (const g of gs) out.push({ id: g.id, name: g.name, kind: "group", ws: live.filter((w) => of[w.id] === g.id) });
      out.push({ id: "__none__", name: gs.length ? tr("Sans groupe") : tr("Tes wallets"), kind: "none", ws: live.filter((w) => !gs.some((g) => g.id === of[w.id])) });
    } else {
      const type = (w: Wallet): [string, string] => {
        if (!w.address) return ["7", tr("Comptes et exchanges")];
        if (view === "network") return [w.network, label(w.network)];
        const f = nets.get(w.network)?.family;
        return f === "cosmos" ? ["1", "Cosmos"] : f === "evm" ? ["2", tr("Ethereum et compatibles")] : f === "bitcoin" ? ["3", "Bitcoin"] : f === "solana" ? ["4", "Solana"] : ["6", tr("Autres réseaux")];
      };
      const by = new Map<string, Section>();
      for (const w of live) { const [id, name] = type(w); const k = `${view}:${id}`; (by.get(k) ?? by.set(k, { id: k, name, kind: "auto", ws: [] }).get(k)!).ws.push(w); }
      const sum = (s: Section) => s.ws.reduce((a, w) => a + (props.values.get(w.id)?.toNumber() ?? 0), 0);
      out.push(...[...by.values()].sort((a, b) => (view === "type" ? a.id.localeCompare(b.id) : sum(b) - sum(a) || a.name.localeCompare(b.name, "fr"))));
    }
    out.push({ id: "__closed__", name: tr("Comptes clôturés"), kind: "closed", ws: list.filter((w) => closedAt(w.id)) });
    return out.filter((s) => s.ws.length);
  }, [props.wallets, props.values, order, of, gs, sort, view, st.data]);
  // un wallet qui n'est pas à toi garde sa valeur sur sa ligne, jamais dans un total
  const total = (ws: Wallet[]) => ws.filter((w) => w.isOwned !== false).reduce((a, w) => a.add(props.values.get(w.id) ?? Dec.ZERO), Dec.ZERO);

  // ── Cocher ────────────────────────────────────────────────────────────
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filing, setFiling] = useState(false);
  const picking = picked.size > 0;
  const stop = useCallback(() => setPicked(new Set()), []);
  // bouton retour (Android), Échap : décoche tout au lieu de quitter la page
  useEffect(() => {
    if (!picking) return;
    history.pushState({ ...baseHistoryState(), orbitPick: true }, "");
    const mine = () => !!(history.state as { orbitPick?: boolean } | null)?.orbitPick;
    let byBack = false;
    const pop = () => { if (mine()) return; byBack = true; stop(); }; // une fenêtre par-dessus qui se ferme : rien à faire
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".backdrop")) stop(); };
    window.addEventListener("popstate", pop); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("popstate", pop); window.removeEventListener("keydown", key); if (!byBack && mine()) history.back(); };
  }, [picking, stop]);
  const file = async (to: { id: string } | { name: string } | null) => {
    const ids = [...picked], name = to && ("id" in to ? gs.find((g) => g.id === to.id)?.name : to.name.trim());
    setFiling(false); stop();
    await app.setWalletsGroup(ids, to);
    const g = await app.walletGroups();
    setLocal((l) => ({ ...l, groups: g.groups, of: g.of, set: { ...l.set, wallet_view: "groups" } }));
    if (view !== "groups") await app.setSetting("wallet_view", "groups");
    toast(name ? tr("{0} wallet(s) rangé(s) dans « {1} »", ids.length, name) : tr("{0} wallet(s) retiré(s) de leur groupe", ids.length));
  };

  // ── Gestes ────────────────────────────────────────────────────────────
  const shown = sections.flatMap((s) => s.ws.map((w) => w.id));
  const h = useRef<PressDragHandlers>(null!);
  h.current = {
    onPress: (id) => { if (!closedAt(id)) setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; }); },
    onLift: (id) => { if (open.has(id)) flushSync(() => setOpen((o) => { const n = new Set(o); n.delete(id); return n; })); },
    locked: () => view !== "groups",
    fixed: (sec, moving) => sec === "__closed__" || (moving && sec === "__none__"),
    together: (id) => (picked.has(id) ? [...picked] : [id]),
    onDrop: (id, sec, before) => {
      const moving = picked.has(id) && view === "groups" ? shown.filter((x) => picked.has(x)) : [id];
      const rest = shown.filter((x) => !moving.includes(x));
      const last = sections.find((s) => s.id === sec)?.ws.filter((w) => !moving.includes(w.id)).pop()?.id;
      const at = before ? rest.indexOf(before) : last ? rest.indexOf(last) + 1 : rest.length;
      const next = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
      const nextOf = { ...of };
      if (view === "groups") for (const m of moving) if (!closedAt(m)) { if (sec === "__none__") delete nextOf[m]; else nextOf[m] = sec; }
      const regroup = view === "groups" && moving.some((m) => (of[m] ?? "") !== (nextOf[m] ?? ""));
      flushSync(() => { setLocal((l) => ({ ...l, order: next, of: nextOf, set: { ...l.set, wallet_sort: "manual" } })); setPicked(new Set()); });
      void (async () => {
        if (regroup) { await app.setWalletsGroup(moving, sec === "__none__" ? null : { id: sec }); const g = await app.walletGroups(); setLocal((l) => ({ ...l, groups: g.groups, of: g.of })); }
        if (sort !== "manual") await app.setSetting("wallet_sort", "manual"); // l'ordre affiché devient le tien
        await props.onOrder(next);
      })();
    },
    onDropSection: (id, before) => {
      const x = gs.find((g) => g.id === id);
      if (!x) return;
      const rest = gs.filter((g) => g.id !== id), at = before ? rest.findIndex((g) => g.id === before) : -1;
      rest.splice(at < 0 ? rest.length : at, 0, x);
      flushSync(() => setLocal((l) => ({ ...l, groups: rest })));
      void app.placeWalletGroup(id, before);
    },
  };
  useEffect(() => (root.current ? attachPressDrag(root.current, () => h.current) : undefined), []);

  const act = useRef<(what: "main" | "sync" | "stop" | "copy", w: Wallet) => void>(null!);
  act.current = (what, w) => {
    if (what === "sync") props.onSync(w);
    else if (what === "stop") app.stopWalletSync(w.id);
    else if (what === "copy") void navigator.clipboard.writeText(w.address!).then(() => toast(tr("Adresse de « {0} » copiée", w.name)), () => toast(tr("Copie impossible"), true));
    else if (picking) h.current.onPress(w.id);
    else setOpen((o) => { const n = new Set(o); if (n.has(w.id)) n.delete(w.id); else n.add(w.id); return n; });
  };
  const on = useCallback((what: "main" | "sync" | "stop" | "copy", w: Wallet) => act.current(what, w), []);

  const [renaming, setRenaming] = useState<string | null>(null);
  const [gname, setGname] = useState("");
  const reload = async () => { const g = await app.walletGroups(); setLocal((l) => ({ ...l, groups: g.groups, of: g.of })); };
  const fold = (id: string) => { const n = new Set(folded); if (n.has(id)) n.delete(id); else n.add(id); save("wallet_fold", [...n].join(",")); };

  return (
    <section className={"panel wl" + (picking ? " picking" : "")} aria-label={tr("Tes wallets")}>
      <div className="wl-toolbar">
        <span className="seg" role="group" aria-label={tr("Classer les wallets")}>
          {([["groups", "Groupes"], ["type", "Types"], ["network", "Réseaux"]] as const).map(([k, l]) => <button key={k} className={view === k ? "on" : ""} aria-pressed={view === k} onClick={() => save("wallet_view", k)}>{tr(l)}</button>)}
        </span>
        <select className="input wl-sort" value={sort} aria-label={tr("Tri des wallets")} onChange={(e) => save("wallet_sort", e.target.value)}>
          <option value="manual">{tr("Mon ordre")}</option><option value="value">{tr("Par valeur")}</option><option value="name">{tr("Par nom")}</option>
        </select>
        <span className="faint wl-hint">{tr("Appui long : cocher · glisser : déplacer")}</span>
      </div>
      <div ref={root} className="wl-sections">
        {sections.map((sec) => {
          const shut = folded.has(sec.id), n = sec.ws.filter((w) => picked.has(w.id)).length;
          return (
            <div key={sec.id} data-sec={sec.id} className={"wl-group" + (sec.kind === "closed" ? " closed" : "") + (shut ? " shut" : "")}>
              <div className="wl-group-head" data-sec-head>
                {sec.kind === "group" && renaming === sec.id ? (
                  <form className="btn-row" style={{ gap: 6 }} onSubmit={async (e) => { e.preventDefault(); await app.renameWalletGroup(sec.id, gname); setRenaming(null); await reload(); }}>
                    <input className="input" style={{ maxWidth: 220, padding: "2px 8px" }} value={gname} onChange={(e) => setGname(e.target.value)} autoFocus aria-label={tr("Nom du groupe")} />
                    <button className="btn btn-sm btn-primary" type="submit">{tr("OK")}</button>
                    <button className="btn btn-sm" type="button" onClick={() => setRenaming(null)}>{tr("Annuler")}</button>
                  </form>
                ) : (
                  <button className="wl-fold" aria-expanded={!shut} onClick={() => { if (picking && sec.kind !== "closed") setPicked((p) => { const s = new Set(p); for (const w of sec.ws) if (n < sec.ws.length) s.add(w.id); else s.delete(w.id); return s; }); else fold(sec.id); }}>
                    <span className="wl-chev" aria-hidden="true">{picking && sec.kind !== "closed" ? (n === sec.ws.length ? "☑" : n ? "◪" : "☐") : "▾"}</span><strong>{sec.name}</strong><span className="wl-count">{sec.ws.length}</span>
                  </button>
                )}
                <span className="wl-total">{money(total(sec.ws), currency)}</span>
                <HeadMenu label={tr("Options de « {0} »", sec.name)}>{(close) => <>
                  <button onClick={() => { close(); save(`wallets_show_all:${sec.id}`, showAllOf(sec.id) ? "0" : "1"); }}>{showAllOf(sec.id) ? "✓ " : ""}{tr("Tous les tokens")}</button>
                  {sec.kind !== "closed" && sec.ws.some((w) => w.address) && <button onClick={() => { close(); props.onSyncMany(sec.ws.filter((w) => w.address).map((w) => w.id)); }}>{tr("Synchroniser ces wallets")}</button>}
                  {sec.kind !== "closed" && <button onClick={() => { close(); setPicked(new Set(sec.ws.map((w) => w.id))); }}>{tr("Tout cocher")}</button>}
                  {sec.kind === "group" && <button onClick={() => { close(); setRenaming(sec.id); setGname(sec.name); }}>{tr("Renommer le groupe")}</button>}
                  {sec.kind === "group" && <button onClick={async () => { close(); if (confirm(tr("Défaire le groupe « {0} » ? Ses wallets restent, sans groupe.", sec.name))) { await app.deleteWalletGroup(sec.id); await reload(); } }}>{tr("Défaire le groupe")}</button>}
                </>}</HeadMenu>
              </div>
              {!shut && sec.ws.map((w) => {
                const isOpen = open.has(w.id) && !picking, s = props.statuses[w.id];
                return (
                  <div key={w.id} data-wallet={w.id} className={"wl-item" + (isOpen ? " open" : "") + (picked.has(w.id) ? " picked" : "")}>
                    <Row w={w} open={isOpen} picking={picking} picked={picked.has(w.id)} value={props.values.get(w.id)} step={props.progress(w.id)} failed={s && !s.ok ? s.message : null} net={label(w.network)} closed={closedAt(w.id)} busy={props.busy} on={on} />
                    {isOpen && (
                      <div className="wl-actions">
                        {props.progress(w.id)?.status === "error" && nets.get(w.network)?.family === "cosmos" && <button className="btn btn-sm btn-ghost" title={tr("Chaîne arrêtée ou injoignable : la retirer (plus de synchro ni d'erreur). Réversible : rajoute l'adresse.")} onClick={() => void props.onRetire(w.network)}>{tr("Retirer la chaîne")}</button>}
                        <button className="btn btn-sm" onClick={() => props.onEdit(w)}>{tr("Modifier")}</button>
                        <button className="btn btn-sm btn-ghost" onClick={() => props.onExport(w)} title={tr("Toutes les opérations de ce wallet, pour vérifier ou archiver. Ce n'est pas un document fiscal : l'impôt se calcule sur l'ensemble de tes wallets.")}>{tr("Relevé (CSV)")}</button>
                        <button className="btn btn-sm btn-ghost btn-danger" onClick={() => void props.onDelete(w)} title={tr("Supprimer définitivement")} aria-label={tr("Supprimer définitivement {0}", w.name)}>{tr("Supprimer")}</button>
                      </div>
                    )}
                    {isOpen && <div className="wl-detail">{props.detail(w, showAllOf(sec.id))}</div>}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {picking && createPortal(
        <div className="wl-bar" role="toolbar" aria-label={tr("Wallets cochés")}>
          <button className="btn-icon wl-bar-x" onClick={stop} aria-label={tr("Tout décocher")}>×</button>
          <span className="wl-bar-n"><strong>{tr("{0} coché(s)", picked.size)}</strong><span className="faint">{money(total(props.wallets.filter((w) => picked.has(w.id))), currency)}</span></span>
          <button className="btn btn-sm" onClick={() => { const ids = props.wallets.filter((w) => picked.has(w.id) && w.address).map((w) => w.id); stop(); if (ids.length) props.onSyncMany(ids); }}>{tr("Synchroniser")}</button>
          <button className="btn btn-sm btn-primary" onClick={() => setFiling(true)}>{tr("Ranger…")}</button>
        </div>, document.body)}
      {filing && <FileInto groups={gs} n={picked.size} onClose={() => setFiling(false)} onFile={file} />}
    </section>
  );
}

/** Choix du groupe : un appui suffit ; ou un nouveau nom. */
function FileInto({ groups, n, onClose, onFile }: { groups: { id: string; name: string }[]; n: number; onClose: () => void; onFile: (to: { id: string } | { name: string } | null) => Promise<void> }) {
  const [name, setName] = useState("");
  return (
    <Modal title={tr("Ranger {0} wallet(s)", n)} onClose={onClose}>
      <div className="wl-dests">
        {groups.map((g) => <button key={g.id} className="btn" onClick={() => void onFile({ id: g.id })}>{g.name}</button>)}
        {groups.length > 0 && <button className="btn btn-ghost" onClick={() => void onFile(null)}>{tr("Sans groupe")}</button>}
      </div>
      <form className="btn-row" style={{ gap: 8, marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) void onFile({ name }); }}>
        <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("Nouveau groupe (ex. Ledger, Keplr…)")} aria-label={tr("Nom du nouveau groupe")} />
        <button className="btn btn-primary" type="submit" disabled={!name.trim()}>{tr("Créer")}</button>
      </form>
    </Modal>
  );
}
