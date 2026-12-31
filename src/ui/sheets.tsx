import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Dec } from "../core/decimal/decimal";
import { inSheet, NO_GROUP, type WalletSheet } from "../core/sheet";
import type { Wallet } from "../domain/types";
import type { Dashboard, PortfolioApp } from "../services/app";
import { AllocationPanel } from "./allocation";
import { AssetBadge, Empty, Modal } from "./components";
import { useApp, useData } from "./context";
import { useDust } from "./dust";
import { money, pct, qty } from "./format";
import { tr } from "./i18n";
import { attachSheetDrag } from "./sheet-drag";

/** Feuillet affiché : le même dans Wallets et sur le Dashboard. Jamais retenu à la fermeture : Orbit s'ouvre sur « Tout », ou sur le feuillet choisi dans Réglages (`start_sheet`). */
let shown = "", started = false;
const listeners = new Set<() => void>();
export const showSheet = (id: string) => { started = true; if (id !== shown) { shown = id; for (const f of listeners) f(); } };
const useShown = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => shown);

/** Feuillets que tu viens de changer : affichés tout de suite, l'enregistrement suit (jamais « Tout » un instant entre les deux). */
let local: WalletSheet[] | null = null;
async function saveSheets(app: PortfolioApp, list: WalletSheet[], show?: string) {
  started = true; local = list; if (show !== undefined) shown = show;
  for (const f of listeners) f();
  await app.saveWalletSheets(list);
}
const NONE: WalletSheet[] = [];
/** Liste enregistrée ; dès qu'elle a rattrapé tes changements, la copie d'écran n'est plus utile. */
async function readSaved(app: PortfolioApp) {
  const s = await app.walletSheets();
  // premier affichage : feuillet d'ouverture, sauf si un lien ou toi avez déjà choisi ; supprimé entre-temps = « Tout »
  if (!started) { const id = (await app.settings()).start_sheet; if (!started && id && s.some((x) => x.id === id)) { shown = id; for (const f of listeners) f(); } started = true; }
  if (local && JSON.stringify(local) === JSON.stringify(s)) local = null;
  return s;
}
const useLocal = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => local);

/** Page d'un token : celle du feuillet d'où tu viens, sinon la page complète. */
export const assetRoute = (asset: string, sheet?: string | null) => "asset/" + encodeURIComponent(asset) + (sheet ? "/" + encodeURIComponent(sheet) : "");

/** Feuillets, et wallets de celui qui est affiché (null = « Tout »), ou du feuillet demandé. */
export function useSheets(wanted?: string) {
  const { app } = useApp();
  const current = useShown(), id = wanted ?? current, mine = useLocal();
  const data = useData(async () => ({ sheets: await readSaved(app), groups: await app.walletGroups(), wallets: await app.repos.wallets.all() }));
  const sheets = mine ?? data.data?.sheets ?? NONE, sheet = sheets.find((s) => s.id === id) ?? null;
  const ids = useMemo(() => {
    if (!sheet || !data.data) return null;
    const known = new Set(data.data.groups.groups.map((g) => g.id));
    return new Set(data.data.wallets.filter((w) => inSheet(sheet, w.id, data.data!.groups.of, known)).map((w) => w.id));
  }, [sheet, data.data]);
  return { sheets, sheet, ids, ready: !!data.data };
}

/** Bande de feuillets : toucher = afficher ; appui long = renommer ou modifier ; glisser = déplacer (après l'appui long, au doigt). Souris : double-clic aussi. */
export function SheetTabs() {
  const { app } = useApp();
  const { sheets, sheet } = useSheets();
  const [editing, setEditing] = useState<WalletSheet | "new" | null>(null);
  const root = useRef<HTMLDivElement>(null), latest = useRef(sheets);
  latest.current = sheets;
  useEffect(() => root.current ? attachSheetDrag(root.current, (ids) => {
    const by = new Map(latest.current.map((s) => [s.id, s]));
    void saveSheets(app, ids.map((i) => by.get(i)).filter((s): s is WalletSheet => !!s));
  }, (id) => { const s = latest.current.find((y) => y.id === id); if (s) { showSheet(id); setEditing(s); } }) : undefined, [app]);
  useEffect(() => { root.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [sheet?.id]);
  const touch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  return (
    <>
      <div className="sheets" role="tablist" aria-label={tr("Feuillets")} ref={root}>
        <button type="button" role="tab" className="sheet-tab" aria-selected={!sheet} onClick={() => showSheet("")}>{tr("Tout")}</button>
        {sheets.map((s) => (
          <button type="button" role="tab" key={s.id} data-sheet={s.id} className="sheet-tab" aria-selected={sheet?.id === s.id} onClick={(e) => { if (sheet?.id !== s.id) showSheet(s.id); else if ((e.nativeEvent as PointerEvent).pointerType !== "touch") setEditing(s); }}
            title={touch ? tr("Appui long sur « {0} » : le renommer ; en glissant : le déplacer", s.name) : tr("Glisse pour déplacer « {0} » ; double-clic pour le modifier", s.name)}>{s.name}</button>
        ))}
        <button type="button" className="sheet-tab sheet-add" onClick={() => setEditing("new")} aria-label={tr("Nouveau feuillet")} title={tr("Nouveau feuillet")}>＋{!sheets.length && <span>{" "}{tr("Nouveau feuillet")}</span>}</button>
      </div>
      {editing && <SheetEditor sheet={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Nom et contenu d'un feuillet : groupes entiers, wallets un par un, exclusions. */
export function SheetEditor({ sheet, onClose }: { sheet: WalletSheet | null; onClose: () => void }) {
  const { app } = useApp();
  const data = useData(async () => ({ wallets: await app.repos.wallets.all(), groups: await app.walletGroups(), order: ((await app.settings()).wallet_order ?? "").split(",") }));
  const [name, setName] = useState(sheet?.name ?? "");
  const [pick, setPick] = useState<WalletSheet>(sheet ?? { id: `s${Date.now().toString(36)}`, name: "", groups: [], wallets: [], except: [] });
  const sections = useMemo(() => {
    if (!data.data) return [];
    const { wallets, groups, order } = data.data, rank = (w: Wallet) => order.indexOf(w.id) + 1 || 1e6;
    const list = [...wallets].sort((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt)), known = new Set(groups.groups.map((g) => g.id));
    return [...groups.groups.map((g) => ({ id: g.id, name: g.name, ws: list.filter((w) => groups.of[w.id] === g.id) })), { id: NO_GROUP, name: groups.groups.length ? tr("Sans groupe") : tr("Tes wallets"), ws: list.filter((w) => !known.has(groups.of[w.id] ?? "")) }].filter((s) => s.ws.length);
  }, [data.data]);
  const without = (a: string[], ids: string[]) => a.filter((x) => !ids.includes(x));
  const on = (gid: string, w: string) => pick.wallets.includes(w) || (pick.groups.includes(gid) && !pick.except.includes(w));
  const toggleGroup = (gid: string, ws: string[]) => setPick((p) => { const full = ws.every((w) => on(gid, w)); return { ...p, groups: full ? without(p.groups, [gid]) : [...without(p.groups, [gid]), gid], wallets: without(p.wallets, ws), except: without(p.except, ws) }; });
  const toggle = (gid: string, w: string) => setPick((p) => (p.groups.includes(gid) ? { ...p, wallets: without(p.wallets, [w]), except: on(gid, w) ? [...p.except, w] : without(p.except, [w]) } : { ...p, wallets: on(gid, w) ? without(p.wallets, [w]) : [...p.wallets, w] }));
  const save = async () => {
    const clean = name.trim();
    if (!clean) return;
    const alive = new Set(data.data?.wallets.map((w) => w.id)), next = { ...pick, name: clean, wallets: pick.wallets.filter((w) => alive.has(w)), except: pick.except.filter((w) => alive.has(w)) }, all = local ?? await app.walletSheets();
    onClose();
    await saveSheets(app, sheet ? all.map((s) => (s.id === sheet.id ? next : s)) : [...all, next], next.id);
  };
  return (
    <Modal title={sheet ? tr("Modifier le feuillet") : tr("Nouveau feuillet")} onClose={onClose} action={<button className="btn btn-primary modal-act" disabled={!name.trim()} onClick={() => void save()}>{tr("Enregistrer")}</button>} foot={sheet && <button className="btn btn-ghost btn-danger" style={{ marginRight: "auto" }} onClick={async () => { if (!confirm(tr("Supprimer le feuillet « {0} » ? Tes wallets ne sont pas touchés.", sheet.name))) return; onClose(); await saveSheets(app, (local ?? await app.walletSheets()).filter((s) => s.id !== sheet.id), ""); }}>{tr("Supprimer le feuillet")}</button>}>
      <label className="field"><span>{tr("Nom du feuillet")}</span><input className="input" value={name} maxLength={40} enterKeyHint="done" onFocus={(e) => sheet && name === sheet.name && e.target.select()} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } }} onChange={(e) => setName(e.target.value)} placeholder={tr("Ex. Mes wallets, Famille, Long terme…")} /></label>
      <p className="muted" style={{ fontSize: 13, margin: "14px 0 8px" }}>{tr("Coche ce que tu veux y voir : des groupes entiers, des wallets un par un. Un wallet peut être dans plusieurs feuillets.")}</p>
      <div className="sheet-pick">
        {sections.map((s) => {
          const n = s.ws.filter((w) => on(s.id, w.id)).length;
          return (
            <fieldset key={s.id}>
              <label className="sheet-group" title={tr("Groupe entier : un wallet ajouté plus tard à ce groupe entrera aussi dans le feuillet.")}><input type="checkbox" checked={n === s.ws.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < s.ws.length; }} onChange={() => toggleGroup(s.id, s.ws.map((w) => w.id))} /><strong>{s.name}</strong><span className="faint">{n}/{s.ws.length}</span></label>
              {s.ws.map((w) => <label key={w.id} className="sheet-wallet"><input type="checkbox" checked={on(s.id, w.id)} onChange={() => toggle(s.id, w.id)} /><span>{w.name}</span>{w.isOwned === false && <span className="faint">{tr("pas à toi")}</span>}</label>)}
            </fieldset>
          );
        })}
      </div>
      <p className="faint" style={{ fontSize: 12.5, margin: "12px 0 0" }}>{tr("Appui long sur un feuillet : le renommer ou changer son contenu. En glissant : le déplacer.")}</p>
    </Modal>
  );
}

/** Feuillet sans wallet : on propose de le remplir. */
export function SheetEmpty({ sheet }: { sheet: WalletSheet }) {
  const [editing, setEditing] = useState(false);
  return <div className="panel"><Empty title={tr("Ce feuillet est vide")}>{tr("Choisis les wallets à y mettre.")}</Empty><div className="btn-row" style={{ justifyContent: "center" }}><button className="btn btn-primary" onClick={() => setEditing(true)}>{tr("Choisir les wallets")}</button></div>{editing && <SheetEditor sheet={sheet} onClose={() => setEditing(false)} />}</div>;
}

/** Dashboard d'un feuillet : ce que contiennent ces seuls wallets. */
export function SheetBoard({ sheet, ids }: { sheet: WalletSheet; ids: ReadonlySet<string> }) {
  const { app, currency, navigate } = useApp();
  const dust = useDust();
  const key = [...ids].join(",");
  const x = useData(() => app.sheetReport(key ? key.split(",") : []), [key]);
  const dash = useData(() => app.dashboard());
  // la répartition réutilise le même anneau que « Tout », limité au contenu du feuillet
  const scoped = useMemo(() => {
    if (!x.data || !dash.data) return null;
    const by = new Map(dash.data.report.positions.map((p) => [p.asset, p])), any = dash.data.report.positions[0];
    const positions = x.data.rows.filter((r) => r.value?.isPos()).map((r) => ({ ...(by.get(r.asset) ?? any)!, asset: r.asset, quantity: r.quantity, currentValue: r.value, allocation: r.allocation }));
    return any ? ({ ...dash.data, report: { ...dash.data.report, positions, summary: { ...dash.data.report.summary, currentValue: x.data.value } } } as Dashboard) : null;
  }, [x.data, dash.data]);
  if (!ids.size) return <SheetEmpty sheet={sheet} />;
  if (!x.data) return <div className="skeleton" style={{ height: 130 }} />;
  const d = x.data, tone = (v: Dec) => (v.isNeg() ? "loss" : v.isZero() ? "" : "gain"), sym = (a: string) => d.symbols.get(a) ?? a.toUpperCase();
  const rows = d.rows.filter((r) => r.value && !dust.isDust(r.value)), noPrice = d.rows.filter((r) => !r.value).length, compact = typeof matchMedia !== "undefined" && matchMedia("(max-width: 760px)").matches;
  return (
    <div className="sheet-board">
      <div className="dash-kpis">
        <section className="panel hero" aria-label={tr("Valeur de ce feuillet")}>
          <div className="muted tile-head">{sheet.name}</div>
          <div className="hero-value">{money(d.net, currency)}</div>
          {!d.change24.isZero() && <div className={tone(d.change24)} style={{ fontSize: 13 }}>{d.change24.isPos() ? "+" : ""}{money(d.change24, currency)}{tr(" sur 24 h")}</div>}
          {d.debt.isPos() && <div className="tile-help faint">{tr("dettes déduites : −{0}", money(d.debt, currency))}</div>}
          {d.othersValue.isPos() && <div className="tile-help faint">{tr("dont {0} dans des wallets qui ne sont pas à toi", money(d.othersValue, currency))}</div>}
        </section>
        <section className="panel">
          <div className="muted tile-head">{tr("Gain en cours")}</div>
          {d.cost.isPos() ? <>
            <div className={"big-number " + tone(d.gain)}>{d.gain.isPos() ? "+" : ""}{money(d.gain, currency)}</div>
            <div className="tile-help faint">{tr("Sur {0} de prix de revient", money(d.cost, currency))} · {pct(d.gain.div(d.cost), { sign: true })}</div>
            {d.unknown && <div className="tile-help faint">{tr("Hors tokens sans prix d'achat connu")}</div>}
          </> : <div className="muted" style={{ fontSize: 13 }}>{d.othersValue.isPos() ? tr("Aucun prix d'achat : ces wallets ne sont pas à toi.") : "—"}</div>}
        </section>
      </div>
      {scoped && <AllocationPanel dash={scoped} compact={compact} sheet={sheet.id} />}
      <section className="panel" aria-label={tr("Tokens du feuillet")}>
        <h2 className="panel-title">{tr("Tokens du feuillet")}</h2>
        <ul className="sheet-rows">
          {rows.map((r) => (
            <li key={r.asset}><button type="button" onClick={() => navigate(assetRoute(r.asset, sheet.id))}>
              <AssetBadge id={r.asset} symbol={sym(r.asset)} size={26} />
              <span className="sheet-row-id"><strong>{sym(r.asset)}</strong><span className="faint">{qty(r.quantity)}</span></span>
              <span className="sheet-row-val"><strong>{money(r.value!, currency)}</strong><span className={r.gain ? tone(r.gain) : "faint"}>{r.gain ? money(r.gain, currency, { sign: true }) : "—"}{r.allocation ? <span className="faint"> · {pct(r.allocation, { sign: false })}</span> : null}</span></span>
            </button></li>
          ))}
        </ul>
        {noPrice > 0 && <p className="faint" style={{ fontSize: 12.5 }}>{tr("{0} token(s) sans prix", noPrice)}</p>}
        <p className="faint" style={{ fontSize: 12.5, marginBottom: 0 }}>{tr("Prix de revient moyen sur tous tes wallets, au prorata. Versements, courbe, staking et résultat complet : dans « Tout ».")}</p>
      </section>
    </div>
  );
}
