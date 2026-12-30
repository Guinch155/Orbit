import { ContributionsModal } from "../contributions";
import { destinationOf, isPerpPnl, sourceOf } from "../../services/app";
import { useEffect, useState, type ReactNode } from "react";
import { Dec } from "../../core/decimal/decimal";
import { mineOnly } from "../../core/ownership";
import { type Transaction, type TxType } from "../../domain/types";
import type { TxFilter } from "../../database/repositories";
import type { Wallet } from "../../domain/types";
import { useApp, useData } from "../context";
import { Icon, Empty, Spinner, Modal } from "../components";
import { TYPE_LABELS, money, date, qty } from "../format";
import { TxForm } from "../tx-ui";
import { CostProvider, CostLines, CostDetail } from "../cost-step";
import { WalletPicker } from "../wallet-picker";
import { saveFile } from "../save-file";
import { explorerName, explorerTxUrl, explorerAddressUrl, txNetwork } from "../../services/explorers";
import { openExternal } from "../open-external";
import { AddressPill } from "../address";
import { AccountOperation } from "./Wallets";
import { tr, locale, lang } from "../i18n";


type Group = "all" | "in" | "out" | "swap" | "staking" | "trade" | "manual";
const GROUPS: { id: Group; label: string; types?: TxType[]; sources?: string[] }[] = [
  { id: "all", label: "Tout" },
  { id: "in", label: "Reçus", types: ["TRANSFER_IN", "DEPOSIT"] },
  { id: "out", label: "Envoyés", types: ["TRANSFER_OUT", "WITHDRAWAL", "INTERNAL_TRANSFER"] },
  { id: "swap", label: "Swaps", types: ["SWAP"] },
  { id: "staking", label: "Staking", types: ["STAKING_REWARD", "AIRDROP"] },
  { id: "trade", label: "Achats / ventes", types: ["BUY", "SELL"] },
  { id: "manual", label: "Saisies", sources: ["manual"] },
];
const ALL = "__all__";
const NO_WALLET = "__none__";

/**
 * Transactions, présentées comme un explorateur de blocs : un onglet par
 * wallet, puis Hash · Type · Montant · Valeur · Frais · Ancienneté.
 * Un clic sur une ligne ouvre le détail (et la correction).
 */
export function Transactions({ reviewOnly }: { reviewOnly?: boolean }) {
  const [toCex, setToCex] = useState<Transaction | null>(null);
  const [fromCex, setFromCex] = useState<Transaction | null>(null);
  const { app, currency, navigate, toast, route } = useApp();
  const toReview = useData(() => app.needsReviewCount());
  const settings = useData(() => app.settings());
  const wallets = useData(() => app.repos.wallets.all());
  const dash = useData(() => app.dashboard());
  const counts = useData(async () => {
    const m = new Map<string, number>();
    // même règle que la liste : tokens sans prix exclus sauf si on les affiche
    const d = await app.dashboard();
    const showAll = (await app.settings()).tx_show_unpriced === "1";
    const noPrice = new Set(d.report.positions.filter((p) => !p.price).map((p) => p.asset));
    for (const t of await app.activeTransactions()) {
      if (!showAll && noPrice.has(t.asset)) continue;
      for (const w of [t.walletId ?? NO_WALLET, t.counterWalletId].filter(Boolean) as string[]) m.set(w, (m.get(w) ?? 0) + 1);
      m.set(ALL, (m.get(ALL) ?? 0) + 1);
    }
    // wallets seulement suivis : leur onglet, jamais dans « Tous les wallets »
    const foreign = await app.foreignWallets();
    if (foreign.size) for (const t of await app.transactions()) if (t.walletId && foreign.has(t.walletId) && (showAll || !noPrice.has(t.asset))) m.set(t.walletId, (m.get(t.walletId) ?? 0) + 1);
    return m;
  });
  const [walletSel, setWalletSel] = useState<string | null>(null);
  const [group, setGroup] = useState<Group>("all");
  // lien direct vers les transactions d'un token : #/transactions/token/<id>
  const linked = route[1] === "token" && route[2] ? route[2] : null;
  const [search, setSearch] = useState(linked ?? "");
  useEffect(() => { if (linked) { setSearch(linked); setWalletSel(ALL); } }, [linked]);
  // achats et ventes dans une autre monnaie que l'euro : #/transactions/currency/USD
  const curFilter = route[1] === "currency" && route[2] ? route[2] : null;
  useEffect(() => { if (curFilter) { setSearch(""); setGroup("all"); setWalletSel(ALL); setOffset(0); } }, [curFilter]);
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [editing, setEditing] = useState<Transaction | "new" | null>(null);
  const editId = route[1] === "edit" && route[2] ? decodeURIComponent(route[2]) : null;
  useEffect(() => {
    if (!editId) return;
    let active = true;
    void app.transactions().then(txs => { if (active) setEditing(txs.find(t => t.id === editId) ?? null); });
    return () => { active = false; };
  }, [app, editId]);
  const [showContributions, setShowContributions] = useState(false);
  const [adding, setAdding] = useState(false);
  const [wEdit, setWEdit] = useState<string | null>(null);
  // « à vérifier » : sélection pour agir en lot
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulkType, setBulkType] = useState<string>("");
  const toggle = (id: string) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = async (action: "ok" | "reject" | { type: Transaction["type"] }) => {
    const n = await app.reviewBulk([...sel], action);
    toast(action === "ok" ? tr("{0} transaction(s) validée(s)", n) : action === "reject" ? tr("{0} transaction(s) rejetée(s) : hors calcul", n) : tr("{0} transaction(s) reclassée(s)", n));
    setSel(new Set());
  };
  const showUnpriced = settings.data?.tx_show_unpriced === "1";

  // Wallets qui ont des transactions (et « Sans wallet » pour les saisies/imports non rattachés)
  const allCount = (counts.data?.get(ALL) ?? 0);
  const tabs = [
    ...(allCount > 0 ? [{ id: ALL, name: tr("Tous les wallets"), network: "manual", address: null } as Wallet] : []),
    ...(wallets.data ?? []).filter((w) => (counts.data?.get(w.id) ?? 0) > 0),
    ...((counts.data?.get(NO_WALLET) ?? 0) > 0 ? [{ id: NO_WALLET, name: tr("Sans wallet"), network: "manual", address: null } as Wallet] : []),
  ];
  // vue globale par défaut ; un wallet choisi est retenu pendant la visite (pas d'une visite à l'autre)
  const current = walletSel && tabs.some((t) => t.id === walletSel) ? walletSel : tabs[0]?.id ?? null;
  const isAll = current === ALL;
  const wallet = tabs.find((t) => t.id === current) ?? null;
  // Tokens sans prix (et spam masqué) exclus par défaut
  const unpriced = dash.data ? [...dash.data.report.positions.filter((p) => !p.price).map((p) => p.asset)] : [];
  const filter: TxFilter = {
    walletId: current && current !== NO_WALLET && current !== ALL ? current : undefined,
    types: curFilter && group === "all" ? ["BUY", "SELL"] : GROUPS.find((g) => g.id === group)?.types,
    currency: curFilter ?? undefined,
    sources: GROUPS.find((g) => g.id === group)?.sources,
    status: reviewOnly ? "NEEDS_REVIEW" : undefined,
    search: search || undefined,
  };
  const page = useData(async () => {
    if (!current) return { rows: [] as Transaction[], total: 0 };
    const exclude = [...(await app.hiddenAssets()), ...(showUnpriced || curFilter || linked ? [] : unpriced)];
    const foreign = await app.foreignWallets(), own = foreign.size && !foreign.has(current);
    const r = await app.repos.transactions.page({ ...filter, excludeWallets: own ? [...foreign] : undefined, excludeAssets: exclude, limit: current === NO_WALLET ? 1_000_000 : pageSize, offset: current === NO_WALLET ? 0 : offset });
    if (own) r.rows = mineOnly(r.rows, foreign); // transfert vers un wallet qui n'est pas à toi : un envoi
    if (current !== NO_WALLET) return r;
    const rows = r.rows.filter((t) => !t.walletId);
    return { rows: rows.slice(offset, offset + pageSize), total: rows.length };
  }, [current, group, search, offset, pageSize, showUnpriced, unpriced.join(","), reviewOnly, curFilter]);
  useEffect(() => setOffset(0), [current, group, search]);
  // futures / perpétuels de la page : cours de leur monnaie (USDT…) le jour du résultat et valeur en €
  const perpRates = useData(async () => {
    const rows = (page.data?.rows ?? []).filter(isPerpPnl);
    return rows.length ? app.perpRates(rows, currency) : new Map<string, { rate: Dec; eur: Dec; at: string }>();
  }, [page.data?.rows.map((t) => t.id).join(","), currency]);

  const sym = (a: string) => dash.data?.symbols.get(a) ?? a.toUpperCase();
  const archivedW = useData(() => app.repos.wallets.archived());
  const wname = (id: string | null | undefined) => (id ? wallets.data?.find((w) => w.id === id)?.name ?? (archivedW.data?.find((w) => w.id === id) ? tr("{0} (archivé)", archivedW.data.find((w) => w.id === id)!.name) : "—") : "—");
  const total = page.data?.total ?? 0;
  const net = wallet?.network ?? null;

  /** Montant vu depuis le wallet affiché (une sortie d'un wallet est une entrée de l'autre). */
  const amount = (t: Transaction) => {
    const q = qty(Dec.from(t.quantity));
    const incoming = t.counterWalletId === current && t.walletId !== current;
    // vue globale : un transfert entre tes wallets ne change rien au total (ni + ni −)
    if (isAll && t.type === "INTERNAL_TRANSFER" && t.counterWalletId) return <span className="muted">{q} {sym(t.asset)}</span>;
    if (t.type === "SWAP") return <><span className="loss">−{q} {sym(t.asset)}</span> <span className="faint">→</span> <span className="gain">+{qty(Dec.from(t.counterQuantity ?? "0"))} {sym(t.counterAsset ?? "")}</span></>;
    const out = !incoming && ["TRANSFER_OUT", "WITHDRAWAL", "INTERNAL_TRANSFER", "SELL", "FEE"].includes(t.type);
    return <span className={out ? "loss" : t.type === "STAKING_REWARD" || t.type === "AIRDROP" ? "staking" : "gain"}>{out ? "−" : "+"}{q} {sym(t.asset)}</span>;
  };
  const typeLabel = (t: Transaction) => {
    if (t.type === "INTERNAL_TRANSFER" && isAll) return t.counterWalletId ? tr("Entre tes wallets") : tr("Vers un autre wallet");
    if (t.type === "INTERNAL_TRANSFER") return t.counterWalletId === current && t.walletId !== current ? tr("Reçu de {0}", wname(t.walletId)) : `Vers ${t.counterWalletId ? wname(t.counterWalletId) : tr("un autre wallet")}`;
    if (t.type === "TRANSFER_IN" && (t.notes ?? "").includes("[swap-arrival]")) return tr("Arrivée d'un swap");
    // résultat de trading de futures / perpétuels : ni un achat, ni une vente, ni un transfert
    if (isPerpPnl(t)) return t.type === "SELL" ? tr("Perte de trading (futures)") : tr("Gain de trading (futures)");
    return TYPE_LABELS[t.type] ?? t.type;
  };
  const ago = (iso: string) => {
    const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
    if (s < 3600) return tr("il y a {0} min", Math.max(1, Math.round(s / 60)));
    if (s < 86400) return tr("il y a {0} h", Math.round(s / 3600));
    if (s < 86400 * 45) return tr("il y a {0} j", Math.round(s / 86400));
    return date(iso);
  };

  return (
    <CostProvider dash={dash.data} ready={(page.data?.rows.length ?? 0) > 0 || (!!editing && editing !== "new")}>
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{reviewOnly ? tr("Transactions à vérifier") : "Transactions"}</h1>
          <p className="page-sub">{isAll ? tr("Tous tes wallets ensemble — choisis un wallet dans la liste ▾ pour voir son détail") : tr("Par wallet, comme sur un explorateur de blocs")}
            {reviewOnly
              ? <> · <button className="link-btn" onClick={() => navigate("transactions")}>{tr("← toutes les transactions")}</button></>
              : (toReview.data ?? 0) > 0 && <> · <button className="link-btn" title={tr("Transactions qu'Orbit n'a pas su classer seul : un clic sur une ligne permet de corriger son type")} onClick={() => navigate("transactions/review")}>{tr("à vérifier (")}{toReview.data})</button></>}
          </p>
        </div>
        <div className="btn-row">
          {!reviewOnly && <button className="btn" onClick={() => setShowContributions(true)}>{tr("Mes versements")}</button>}
          <button className="btn" onClick={() => navigate("import")} title={tr("Relevé d'exchange (Binance, SwissBorg…), export d'adresse, achats par carte : Excel ou CSV")}><Icon name="import" size={16} />{tr(" Importer un relevé")}</button>
          <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />{tr(" Ajouter une transaction")}</button>
        </div>
      </div>

      {showContributions && <ContributionsModal onClose={() => setShowContributions(false)} />}
      {tabs.length === 0 ? (
        <section className="panel"><Empty title={tr("Aucune transaction")}>{tr("Synchronise un wallet ou importe un relevé.")}</Empty></section>
      ) : (
        <>
          <section className="panel">
            {wallet && (
              <div className="explorer-head">
                <div style={{ minWidth: 0 }}>
                  <div className="explorer-title wp-title">
                    <WalletPicker value={current} onChange={setWalletSel} items={tabs.map((w) => ({
                      id: w.id,
                      name: w.name,
                      count: w.id === ALL ? allCount : counts.data?.get(w.id) ?? 0,
                      sub: w.id === ALL ? `${tabs.length - 1} wallets` : w.id === NO_WALLET ? tr("imports, saisies") : w.address ? app.networks().find((n) => n.id === w.network)?.label ?? w.network : tr("compte sans adresse"),
                      group: w.id === ALL ? "" : w.id === NO_WALLET ? "Autres" : w.address ? app.networks().find((n) => n.id === w.network)?.label ?? w.network : tr("Exchanges et comptes"),
                    }))} />
                    {wallet.id !== ALL && <button className="btn btn-sm btn-ghost" onClick={() => setWEdit(wallet.id)} aria-label={tr("Modifier ce wallet")} title={tr("Modifier ce wallet")}>✎</button>}
                  </div>
                  {wallet.address ? <AddressPill address={wallet.address} network={wallet.network} /> : <span className="muted" style={{ fontSize: 13 }}>{wallet.id === ALL ? tr("Toutes tes transactions, tous wallets confondus") : wallet.id === NO_WALLET ? tr("Transactions importées ou saisies, rattachées à aucun wallet") : tr("Wallet sans adresse (exchange, saisies)")}</span>}
                </div>
                <div className="explorer-count"><strong>{total.toLocaleString(locale())}</strong>{tr(" transaction")}{total > 1 ? "s" : ""}
                  <button className="btn btn-sm btn-ghost" style={{ marginLeft: 10 }} title={wallet.id === ALL ? tr("Toutes tes transactions en CSV") : tr("Les transactions de « {0} » seulement, en CSV", wallet.name)}
                    onClick={async () => { const csv = await app.exportCsv(wallet.id === ALL ? undefined : wallet.id === NO_WALLET ? null : wallet.id, lang()); const ok = await saveFile(new Blob([csv], { type: "text/csv" }), tr("Orbit-{0}-{1}.csv", (wallet.id === ALL ? "transactions" : wallet.name).replace(/[^\p{L}\p{N}_-]+/gu, "-"), new Date().toISOString().slice(0, 10))); if (ok) toast(tr("Export CSV enregistré")); }}>
                    <Icon name="download" size={14} />{tr(" CSV")}</button>
                </div>
              </div>
            )}

            <div className="explorer-filters">
              <div className="seg" role="group" aria-label={tr("Type")}>
                {GROUPS.map((g) => <button key={g.id} className={g.id === group ? "on" : ""} onClick={() => setGroup(g.id)}>{tr(g.label)}</button>)}
              </div>
              {curFilter && <button className="chip" onClick={() => navigate("transactions")} title={tr("Retirer ce filtre")}>{tr("Montants en {0}", curFilter)} ×</button>}
              <input className="input" style={{ maxWidth: 240 }} placeholder={tr("Rechercher un token ou un hash")} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={tr("Rechercher")} />
              <label className="btn-row muted" style={{ gap: 6, fontSize: 13 }}>
                <input type="checkbox" checked={showUnpriced} onChange={(e) => app.setSetting("tx_show_unpriced", e.target.checked ? "1" : "0")} />{tr(" Tokens sans prix")}</label>
            </div>

            {reviewOnly && (page.data?.rows.length ?? 0) > 0 && (
              <div className="bulk-bar">
                <label className="btn-row" style={{ gap: 6 }}>
                  <input type="checkbox" checked={sel.size > 0 && sel.size === (page.data?.rows.length ?? 0)} onChange={(e) => setSel(e.target.checked ? new Set((page.data?.rows ?? []).map((t) => t.id)) : new Set())} />{tr("Tout cocher ")}{sel.size > 0 && <span className="muted">({sel.size})</span>}
                </label>
                <button className="btn btn-sm btn-primary" disabled={!sel.size} onClick={() => void bulk("ok")} title={tr("Le classement proposé par Orbit est le bon")}>{tr("Valider")}</button>
                <button className="btn btn-sm" disabled={!sel.size} onClick={() => { if (confirm(tr("Rejeter {0} transaction(s) ?\n\nElles restent visibles mais ne comptent plus dans tes calculs (pas à toi, spam, doublon).", sel.size))) void bulk("reject"); }} title={tr("Hors calcul : pas à toi, spam, doublon")}>{tr("Rejeter")}</button>
                <select className="input" style={{ maxWidth: 200 }} value={bulkType} disabled={!sel.size} onChange={(e) => setBulkType(e.target.value)} aria-label={tr("Nouveau type")}>
                  <option value="">{tr("Changer le type…")}</option>
                  {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <button className="btn btn-sm" disabled={!sel.size || !bulkType} onClick={() => { void bulk({ type: bulkType as Transaction["type"] }); setBulkType(""); }}>{tr("Appliquer")}</button>
              </div>
            )}
            {page.data && page.data.rows.length === 0 ? (
              current && current !== NO_WALLET && group === "all" && !search ? <WalletEmpty walletId={current} /> : <Empty title={tr("Aucune transaction")}>{tr("Change de filtre ou de recherche.")}</Empty>
            ) : (
              <div className="table-wrap">
                <table className={"explorer-table" + (isAll ? "" : " one-wallet")}>
                  <thead>
                    <tr>{reviewOnly && <th style={{ width: 28 }} />}<th>{tr("Hash")}</th>{isAll && <th>{tr("Wallet")}</th>}<th>{tr("Type")}</th><th>{tr("Montant")}</th><th className="right">{tr("Valeur")}</th><th className="right">{tr("Frais")}</th><th className="right">{tr("Quand")}</th></tr>
                  </thead>
                  <tbody>
                    {(page.data?.rows ?? []).map((t) => {
                      const n = txNetwork(t.source, net);
                      const url = t.txHash && n ? explorerTxUrl(n, t.txHash, t.externalId) : null;
                      const feeText = t.feeAmount && t.feeAsset && (isAll || t.walletId === current) ? `${qty(Dec.from(t.feeAmount))} ${/^[A-Z]{3}$/.test(t.feeAsset) ? t.feeAsset : sym(t.feeAsset)}` : null;
                      // frais payés par le robot REStake du validateur (pas par toi)
                      const other = /\[frais-tiers:([\d.]+) ([^\]]+)\]/.exec(t.notes ?? "");
                      const fee: ReactNode = feeText ?? (other
                        ? <span className="fee-other" title={tr("Frais de cette opération payés par le robot REStake de ton validateur : rien n'est prélevé sur ton solde, ils ne comptent pas dans tes calculs")}>{qty(Dec.from(other[1]!))} {sym(other[2]!)}<small>{tr("payés par le validateur")}</small></span>
                        : "—");
                      return (
                        <tr key={t.id} className={"clickable" + (sel.has(t.id) ? " selected" : "")} tabIndex={0} onClick={() => setEditing(t)} onContextMenu={(e) => { e.preventDefault(); setEditing(t); }} title={tr("Clic ou clic droit : corriger cette transaction (type, échange, wallet…). Ta correction est conservée après chaque synchro.")} onKeyDown={(k) => k.key === "Enter" && setEditing(t)}>
                          {reviewOnly && <td className="tx-chk" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} aria-label={tr("Sélectionner")} /></td>}
                          <td className="tx-hash">
                            {url ? (
                              <a className="hash" href={url} title={tr("Voir sur {0} : {1}", explorerName(n!), t.txHash)} onClick={(e) => { e.preventDefault(); e.stopPropagation(); void openExternal(url); }}>{t.txHash!.slice(0, 6)}…{t.txHash!.slice(-4)} ↗</a>
                            ) : (
                              <span className="faint" style={{ fontSize: 13 }}>{t.source === "import:binance" ? tr("relevé Binance") : t.source.startsWith("import") ? "import" : t.source === "adjust" ? "ajustement" : t.source.startsWith("sync:") ? "blockchain" : "saisie"}</span>
                            )}
                          </td>
                          {isAll && (
                            <td className="tx-wallet">
                              <button className="link-btn" style={{ fontSize: 13 }} title={tr("Voir ce wallet")} onClick={(e) => { e.stopPropagation(); if (t.walletId) setWalletSel(t.walletId); }}>{wname(t.walletId)}</button>
                              {t.type === "INTERNAL_TRANSFER" && t.counterWalletId && <span className="faint" style={{ fontSize: 13 }}> → {wname(t.counterWalletId)}</span>}
                            </td>
                          )}
                          <td className="tx-type"><span className={"type-badge t-" + t.type.toLowerCase()}>{typeLabel(t)}</span>
                            {t.type === "TRANSFER_OUT" && !t.counterWalletId && t.source !== "adjust" && !isPerpPnl(t) && (
                              <button className="link-btn" style={{ fontSize: 12, marginLeft: 8 }} title={tr("Cet envoi est parti vers ton propre compte sur un exchange : il reste à toi")} onClick={(e) => { e.stopPropagation(); setToCex(t); }}>{tr("vers mon compte d'exchange ?")}</button>
                            )}
                            {t.type === "TRANSFER_IN" && !t.counterWalletId && t.source !== "adjust" && !isPerpPnl(t) && !(t.notes ?? "").includes("[reste-échange]") && (
                              <button className="link-btn" style={{ fontSize: 12, marginLeft: 8 }} title={tr("Cette réception vient de ton propre compte sur un exchange (retrait) : ce n'est pas un nouvel achat")} onClick={(e) => { e.stopPropagation(); setFromCex(t); }}>{tr("depuis mon compte d'exchange ?")}</button>
                            )}
                            {t.type === "INTERNAL_TRANSFER" && (t.notes ?? "").includes("[depuis mon compte d'exchange]") && (
                              <button className="link-btn" style={{ fontSize: 12, marginLeft: 8 }} onClick={async (e) => { e.stopPropagation(); if (!confirm(tr("Cette réception ne venait pas de ton compte d'exchange ?\n\nElle redevient une réception. L'adresse d'envoi est aussi oubliée."))) return; await app.unmarkReceivedFromOwnAccount(t.id, true); toast(tr("Association annulée")); }}>{tr("annuler")}</button>
                            )}
                            {t.type === "INTERNAL_TRANSFER" && (t.notes ?? "").includes("[vers mon compte d'exchange]") && (
                              <button className="link-btn" style={{ fontSize: 12, marginLeft: 8 }} onClick={async (e) => { e.stopPropagation(); if (!confirm(tr("Ce n'était pas vers ton compte d'exchange ?\n\nL'envoi redevient une sortie. L'adresse de destination est aussi oubliée : les autres envois vers elle redeviennent des sorties."))) return; await app.unmarkSentToOwnAccount(t.id, true); toast(tr("Association annulée")); }}>{tr("annuler")}</button>
                            )}{t.excluded && <span className="chip" style={{ marginLeft: 6 }} title={tr("Couverte par ton solde d'ouverture : affichée, non comptée")}>{tr("hors calcul")}</span>}</td>
                          <td className="tx-amt" style={{ fontWeight: 600 }}><span className="scroll-x">{amount(t)}</span><CostLines t={t} symbols={dash.data?.symbols} currency={currency} /></td>
                          <td className="right tx-val">{isPerpPnl(t) ? (() => {
                            // gain ou perte de trading : valeur en € au cours de sa monnaie le jour du résultat, et ce cours
                            const r = perpRates.data?.get(t.id);
                            return r ? <>{r.eur.isNeg() ? "−" : "+"}{money(r.eur.abs(), currency)}<br /><span className="faint" style={{ fontSize: 12 }}>{tr("1 {0} = {1}", sym(t.asset), money(r.rate, currency))}</span></> : <span className="faint" title={tr("Cours de ce jour-là pas encore connu")}>—</span>;
                          })() : t.fiatValue ? money(Dec.from(t.fiatValue), currency) : <span className="faint">—</span>}</td>
                          <td className="right muted tx-fee" style={{ fontSize: 13 }}>{fee === "—" ? <span className="tx-nofee">—</span> : <><span className="tx-fee-l">{tr("frais ")}</span>{fee}</>}</td>
                          <td className="right muted tx-when" title={new Date(t.timestamp).toLocaleString(locale())}>{ago(t.timestamp)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {total > 25 && (
              <Pager total={total} offset={offset} size={pageSize} onOffset={(o) => { setOffset(o); document.getElementById("main")?.scrollTo({ top: 0 }); }} onSize={(n) => { setPageSize(n); setOffset(0); }} />
            )}
          </section>
        </>
      )}
      {adding && <AccountOperation onClose={() => setAdding(false)} onDetailed={() => { setAdding(false); setEditing("new"); }} />}
      {editing && <TxForm initial={editing === "new" ? undefined : editing} wallets={wallets.data ?? []} costDetail={editing !== "new" ? <CostDetail t={editing} symbols={dash.data?.symbols} currency={currency} /> : undefined} onClose={() => setEditing(null)} />}
      {toCex && <SendToOwnAccount t={toCex} onClose={() => setToCex(null)} />}
      {wEdit && <WalletQuickEdit id={wEdit} noWallet={wEdit === NO_WALLET} onClose={() => setWEdit(null)} onMoved={(id) => { setWEdit(null); setWalletSel(id); }} />}
      {fromCex && <SendToOwnAccount t={fromCex} incoming onClose={() => setFromCex(null)} />}
    </div>
    </CostProvider>
  );
}


/** Aucun mouvement pour ce wallet : pourquoi, et comment les retrouver. */
function WalletEmpty({ walletId }: { walletId: string }) {
  const { app, toast } = useApp();
  const w = useData(() => app.repos.wallets.get(walletId), [walletId]);
  const status = useData(() => app.syncStatus(walletId), [walletId]);
  const [busy, setBusy] = useState(false);
  if (!w.data) return null;
  const url = w.data.address ? explorerAddressUrl(w.data.network, w.data.address) : null;
  return (
    <Empty title={tr("Aucune transaction enregistrée pour « {0} »", w.data.name)}>
      <p style={{ maxWidth: 560, margin: "6px auto 14px" }}>
        {!w.data.address
          ? tr("Ce wallet est alimenté par tes imports (relevé d'exchange, tableur) ou tes saisies.")
          : !w.data.lastSync
            ? tr("Ce wallet n'a pas encore été synchronisé.")
            : status.data && !status.data.ok
              ? tr("Dernière synchro en échec : {0}", tr(status.data.message))
              : tr("La synchro n'a trouvé aucune transaction : soit l'adresse n'en a pas, soit le serveur public ne garde pas un historique aussi ancien.")}
      </p>
      <div className="btn-row" style={{ justifyContent: "center" }}>
        {w.data.address && (
          <button className="btn btn-primary" disabled={busy} onClick={async () => {
            setBusy(true);
            try { const r = await app.resyncFromScratch(walletId); toast(tr("{0} transaction(s) retrouvée(s)", r.inserted)); }
            catch (e) { toast((e as Error).message, true); }
            finally { setBusy(false); }
          }}>{busy ? <><Spinner />{tr(" Récupération…")}</> : tr("Récupérer tout l'historique")}</button>
        )}
        {url && <button className="btn" onClick={() => void openExternal(url)}>{tr("Voir sur ")}{explorerName(w.data.network)} ↗</button>}
      </div>
    </Empty>
  );
}

/** Pagination : numéros de page cliquables, aller à une page, nombre de lignes par page. */
function Pager({ total, offset, size, onOffset, onSize }: { total: number; offset: number; size: number; onOffset: (o: number) => void; onSize: (n: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const cur = Math.floor(offset / size) + 1;
  const go = (p: number) => onOffset((Math.min(pages, Math.max(1, p)) - 1) * size);
  // 1 … (cur-2 … cur+2) … dernière
  const nums: (number | "…")[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - cur) <= 2) nums.push(p);
    else if (nums[nums.length - 1] !== "…") nums.push("…");
  }
  return (
    <div className="pager">
      <span>{offset + 1}–{Math.min(offset + size, total)}{tr(" sur ")}{total.toLocaleString(locale())}</span>
      <span className="btn-row pager-pages">
        <button className="btn btn-sm" disabled={cur === 1} onClick={() => go(cur - 1)} aria-label={tr("Page précédente")}>‹</button>
        {nums.map((n, i) => n === "…"
          ? <span key={"e" + i} className="faint">…</span>
          : <button key={n} className={"btn btn-sm" + (n === cur ? " btn-primary" : " btn-ghost")} aria-current={n === cur ? "page" : undefined} onClick={() => go(n)}>{n}</button>)}
        <button className="btn btn-sm" disabled={cur === pages} onClick={() => go(cur + 1)} aria-label={tr("Page suivante")}>›</button>
        {pages > 7 && (
          <label className="faint" style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>{tr("aller à")}<input className="input" type="number" min={1} max={pages} style={{ width: 64, padding: "3px 6px" }} onKeyDown={(e) => { if (e.key === "Enter") go(Number((e.target as HTMLInputElement).value)); }} placeholder={String(cur)} />
          </label>
        )}
        <select className="input" style={{ width: "auto", padding: "3px 6px" }} value={size} onChange={(e) => onSize(Number(e.target.value))} aria-label={tr("Lignes par page")}>
          {[25, 50, 100, 200].map((n) => <option key={n} value={n}>{n}{tr(" / page")}</option>)}
        </select>
      </span>
    </div>
  );
}

/** « Cet envoi est parti vers MON compte d'exchange » : il devient un transfert interne. */
function SendToOwnAccount({ t, onClose, incoming = false }: { t: Transaction; onClose: () => void; incoming?: boolean }) {
  const { app, toast } = useApp();
  const accounts = useData(async () => (await app.repos.wallets.all()).filter((w) => !w.address));
  // envoi : adresse de destination ; réception (retrait de l'exchange) : adresse d'envoi de l'exchange
  const address = incoming ? sourceOf(t) : destinationOf(t);
  const [choice, setChoice] = useState<string>("");
  const [newName, setNewName] = useState("OKX");
  // un exchange retire depuis la même adresse : la mémoriser est utile par défaut
  const [remember, setRemember] = useState(incoming);
  const [busy, setBusy] = useState(false);
  const list = accounts.data ?? [];
  const selected = choice || list[0]?.id || "new";
  async function save() {
    setBusy(true);
    try {
      let id = selected;
      if (id === "new") {
        if (!newName.trim()) throw new Error(tr("Donne un nom au compte."));
        id = (await app.addWallet({ name: newName.trim(), network: "manual", address: "", isOwned: true })).id;
      }
      await app.setExchangeActive(id, true);
      if (incoming) {
        await app.markReceivedFromOwnAccount(t.id, id, remember && !!address);
        toast(remember && address ? tr("Réception rattachée à ton compte ; les prochains retraits depuis cette adresse le seront aussi") : tr("Réception rattachée à ton compte"));
      } else {
        await app.markSentToOwnAccount(t.id, id, remember && !!address);
        toast(remember && address ? tr("Envoi rattaché à ton compte ; les prochains envois vers cette adresse le seront aussi") : tr("Envoi rattaché à ton compte"));
      }
      onClose();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={incoming ? tr("Réception depuis mon compte d'exchange") : tr("Envoi vers mon compte d'exchange")} onClose={onClose} foot={<><button className="btn" onClick={onClose}>{tr("Annuler")}</button><button className="btn btn-primary" disabled={busy} onClick={save}>{tr("Confirmer")}</button></>}>
      <p style={{ marginTop: 0 }}>{incoming
        ? <>{tr("Ces ")}{t.quantity} {t.asset.toUpperCase()}{tr(" viennent de ton propre compte sur un exchange (retrait) : ce n'est pas un nouvel achat. Ils gardent le prix de revient de l'achat fait sur l'exchange.")}</>
        : <>{tr("Ces ")}{t.quantity} {t.asset.toUpperCase()}{tr(" sont partis vers ton propre compte sur un exchange : ils restent à toi, avec leur prix de revient. Ce n'est ni une vente ni une perte.")}</>}</p>
      <div className="form-grid">
        <label className="field full"><span>{tr("Compte")}</span>
          <select className="input" value={selected} onChange={(e) => setChoice(e.target.value)}>
            {list.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            <option value="new">{tr("Nouveau compte…")}</option>
          </select>
        </label>
        {selected === "new" && <label className="field full"><span>{tr("Nom du nouveau compte")}</span><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} /></label>}
        {address ? (
          <label className="full" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <input type="checkbox" style={{ marginTop: 3, flex: "none" }} checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>{incoming ? tr("Mémoriser l'adresse d'envoi de l'exchange") : tr("Mémoriser cette adresse (facultatif ; seulement si l'exchange garde la même adresse de dépôt)")} <span className="mono" style={{ fontSize: 12 }}>{address.slice(0, 12)}…{address.slice(-6)}</span> : {incoming ? tr("les prochains retraits depuis elle") : tr("les prochains envois vers elle")}{tr(" seront reconnus tout seuls.")}</span>
          </label>
        ) : (
          <p className="muted full" style={{ margin: 0, fontSize: 13 }}>{incoming ? tr("L'adresse d'envoi de cette réception n'est pas connue : seule cette réception sera rattachée.") : tr("L'adresse de destination de cet envoi n'est pas connue : seul cet envoi sera rattaché.")}</p>
        )}
      </div>
      <p className="faint" style={{ fontSize: 12, marginBottom: 0 }}>{tr("Le compte devient « actif » : ce qu'il contient compte dans ta valeur. Tu pourras contrôler son solde dans Wallets.")}</p>
    </Modal>
  );
}

/** Modifier un wallet sans quitter Transactions : renommer ; « Sans wallet » : rattacher à un compte. */
function WalletQuickEdit({ id, noWallet, onClose, onMoved }: { id: string; noWallet: boolean; onClose: () => void; onMoved: (id: string) => void }) {
  const { app, toast, navigate } = useApp();
  const wallets = useData(() => app.repos.wallets.all());
  const orphans = useData(async () => (await app.transactions()).filter((t) => !t.walletId && t.type !== "INTERNAL_TRANSFER"));
  const w = wallets.data?.find((x) => x.id === id);
  const [name, setName] = useState<string | null>(null);
  const [target, setTarget] = useState("new");
  const [newName, setNewName] = useState("MoonPay");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={noWallet ? tr("Transactions sans wallet") : tr("Modifier « {0} »", w?.name ?? "")} onClose={onClose}>
      {noWallet ? (
        <>
          <p style={{ marginTop: 0 }}>{orphans.data?.length ?? "…"}{tr(" transaction(s) importée(s) ou saisie(s) ne sont rattachées à aucun wallet (ex. un import MoonPay). Rattache-les à un compte : il apparaîtra dans Wallets et dans ces onglets.")}</p>
          <div className="form-grid">
            <label className="full">{tr("Rattacher à")}<select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="new">{tr("Un nouveau compte…")}</option>
                {(wallets.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            {target === "new" && <label className="full">{tr("Nom du compte")}<input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} /></label>}
          </div>
          <div className="btn-row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
            <button className="btn" onClick={onClose}>{tr("Annuler")}</button>
            <button className="btn btn-primary" disabled={busy || !orphans.data?.length || (target === "new" && !newName.trim())} onClick={async () => {
              setBusy(true);
              try {
                const n = await app.attachTransactions(orphans.data!.map((t) => t.id), target === "new" ? { newAccount: newName.trim() } : { walletId: target });
                const dest = target === "new" ? (await app.repos.wallets.all()).find((x) => x.name === newName.trim())?.id : target;
                toast(tr("{0} transaction(s) rattachée(s)", n));
                if (dest) onMoved(dest); else onClose();
              } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
            }}>{tr("Rattacher")}</button>
          </div>
        </>
      ) : !w ? <Spinner /> : (
        <>
          <div className="form-grid">
            <label className="full">{tr("Nom")}<input className="input" value={name ?? w.name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
          </div>
          <div className="btn-row" style={{ justifyContent: "space-between", marginTop: 12 }}>
            <button className="link-btn" onClick={() => { onClose(); navigate("wallets"); }}>{tr("Plus d'options dans Wallets →")}</button>
            <span className="btn-row">
              <button className="btn" onClick={onClose}>{tr("Annuler")}</button>
              <button className="btn btn-primary" disabled={!name?.trim() || name.trim() === w.name} onClick={async () => { await app.renameWallet(w.id, name!.trim(), w.isOwned); toast(tr("Wallet renommé")); onClose(); }}>{tr("Enregistrer")}</button>
            </span>
          </div>
        </>
      )}
    </Modal>
  );
}
