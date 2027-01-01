import { useEffect, useRef, useState } from "react";
import { MissingCostPanel } from "../missing-cost";
import { Dec } from "../../core/decimal/decimal";
import type { Position } from "../../core/portfolio-engine/valuation";
import type { Range } from "../../core/performance-engine/performance";
import { useApp, useData } from "../context";
import { AssetBadge, LineChart, Money, Stat, Empty, Icon, PageSkeleton, Spinner, Segmented, usePeriodWindow } from "../components";
import { money, pct, qty, tone, date, formatUnit, displayRate, isPrivate } from "../format";
import { DustToggle, useDust } from "../dust";
import { useUnitRates } from "../unit-series";
import { costSplit } from "../../core/cost";
import { StakingStatus, type StakingIncomeRow, type StakingMerge, type StakingRow } from "../staking-status";
import { rewardKind } from "../../core/staking-income";
import { HowLink } from "./Methode";
import { setUiPref, useUiPref } from "../ui-prefs";
import { VoteHint } from "../workshop-vote";
import { parseAmount, projectCost, projectTokens, projectWorth, PROJECTION_YEARS } from "../../core/projection";
import { tr, locale } from "../i18n";

type SortKey = "value" | "pnl" | "perf" | "asset";

/** Périodes du graphique de prix d'un token */

/** Tes tokens. `widget` : bloc de l'accueil (sans titre de page ni bloc staking, qui est un widget à part). */
export function Portfolio({ widget = false }: { widget?: boolean } = {}) {
  const { app, currency, navigate, toast } = useApp();
  const miss = useData(() => app.missingCost());
  const dash = useData(() => app.dashboard());
  const hidden = useData(() => app.hiddenAssets());
  const pinned = useData(() => app.pinnedAssets());
  // rewards ESTIMÉS (historique manquant sur une adresse qui stake), par token : montrés à part
  const estRewards = new Map<string, Dec>();
  for (const t of dash.data?.adjustments ?? []) if (t.type === "STAKING_REWARD" && t.source === "adjust") estRewards.set(t.asset, (estRewards.get(t.asset) ?? Dec.ZERO).add(Dec.from(t.quantity)));
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    // fermé par un geste de l'utilisateur (clic, touche, molette, doigt) — pas par un défilement
    // automatique (un widget qui finit de charger au-dessus décale la page)
    const evs = ["click", "keydown", "wheel", "touchmove", "resize"] as const;
    for (const ev of evs) addEventListener(ev, close, { passive: true });
    return () => { for (const ev of evs) removeEventListener(ev, close); };
  }, [menu]);
  const vaults = useData(async () => {
    const ids = (dash.data?.report.positions ?? []).filter((p) => p.asset.startsWith("tf:")).map((p) => p.asset);
    return Object.fromEntries((await Promise.all(ids.map(async (id) => [id, await app.vaultInfo(id)] as const))).filter(([, v]) => v));
  }, [dash.data]);
  const [sort, setSort] = useState<SortKey>("value");
  const [showClosed, setShowClosed] = useState(false);
  // sélection de plusieurs tokens, pour les masquer d'un coup (spam encore affiché…)
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const togglePick = (a: string) => setPicked((p) => { const n = new Set(p); if (n.has(a)) n.delete(a); else n.add(a); return n; });
  const stopSelecting = () => { setSelecting(false); setPicked(new Set()); };
  const affRef = useRef<HTMLDetailsElement>(null);
  const dust = useDust();
  const pset = useData(() => app.settings());
  const showUnpriced = pset.data?.portfolio_show_unpriced === "1";
  const view = useUiPref("portfolio_view", (pset.data as Record<string, string | undefined> | null)?.portfolio_view) === "staking" ? "staking" : "all";
  if (!dash.data) return widget ? <div className="skeleton" style={{ height: 240 }} /> : <PageSkeleton label={tr("Chargement…")} />;
  const { report, symbols, prices } = dash.data;
  const s = report.summary;
  const sym = (a: string) => symbols.get(a) ?? a.toUpperCase();
  const num = (d: Dec | null) => d?.toNumber() ?? -Infinity;

  // Lignes affichées : soldées, sans prix et petits montants masqués par défaut
  let rows = report.positions.filter((p) => showClosed || p.quantity.gt("0.0000001"));
  // tokens « toujours affichés » (clic droit) : exception aux règles « sans prix » et « petits montants »
  const pin = pinned.data ?? new Set<string>();
  const dustRows = rows.filter((p) => !pin.has(p.asset) && dust.isDust(p.currentValue));
  rows = rows.filter((p) => pin.has(p.asset) || !dust.isDust(p.currentValue));
  const unpricedRows = rows.filter((p) => !p.price && !pin.has(p.asset));
  if (!showUnpriced) rows = rows.filter((p) => p.price || pin.has(p.asset));
  rows = [...rows].sort((a, b) =>
    sort === "asset" ? sym(a.asset).localeCompare(sym(b.asset)) : sort === "pnl" ? num(b.unrealizedPnl) - num(a.unrealizedPnl) : sort === "perf" ? num(b.unrealizedPct) - num(a.unrealizedPct) : num(b.currentValue) - num(a.currentValue),
  );

  // Même bilan que le Dashboard et la page Performance
  let change24 = Dec.ZERO;
  for (const p of report.positions) {
    const ch = prices.get(p.asset)?.change24h;
    if (ch && p.currentValue?.isPos()) change24 = change24.add(p.currentValue.mul(ch).div(Dec.from(100).add(ch)));
  }
  const hiddenList = [...(hidden.data ?? [])];
  const minor = dustRows.length + (showUnpriced ? 0 : unpricedRows.length);

  const th = (k: SortKey, label: string, right = true) => (
    <th className={right ? "right" : ""} aria-sort={sort === k ? "descending" : undefined}>
      <button className="sort-btn" style={{ color: sort === k ? "var(--text)" : "inherit" }} onClick={() => setSort(k)}>{tr(label)}{sort === k ? " ▾" : ""}</button>
    </th>
  );

  return (
    <div className={widget ? "widget-tokens" : "page"}>
      <div className={widget ? "widget-head" : "page-head"}>
        <div>
          {widget ? <h2 className="widget-title">{tr("Tes tokens")}</h2> : <h1 className="page-title">{tr("Portfolio")}</h1>}
          <p className="page-sub">{rows.length}{tr(" token")}{rows.length > 1 ? "s" : ""} · {money(s.currentValue, currency)}</p>
        </div>
        <div className="btn-row">
          <Segmented label={tr("Afficher")} options={["Tous", "Staking"]} value={view === "staking" ? "Staking" : "Tous"} onChange={(v) => { void setUiPref(app, "portfolio_view", v === "Staking" ? "staking" : ""); }} />
          <details className="menu" ref={affRef}>
            <summary className="btn btn-sm">{tr("Affichage ▾")}</summary>
            <div className="menu-panel">
              <button className="btn btn-sm btn-ghost" style={{ justifyContent: "flex-start", width: "100%" }} onClick={() => { setSelecting(true); affRef.current?.removeAttribute("open"); }} title={tr("Cocher plusieurs tokens pour les masquer d'un coup")}>{tr("☑ Masquer plusieurs tokens…")}</button>
              <label className="btn-row"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />{tr(" Positions soldées")}</label>
              <label className="btn-row"><input type="checkbox" checked={showUnpriced} onChange={(e) => app.setSetting("portfolio_show_unpriced", e.target.checked ? "1" : "0")} />{tr(" Tokens sans prix")}{unpricedRows.length ? ` (${unpricedRows.length})` : ""}</label>
              <DustToggle hiddenCount={dustRows.length} hiddenValue={dustRows.reduce((a, p) => a.add(p.currentValue ?? Dec.ZERO), Dec.ZERO)} />
              {hiddenList.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>{tr("Tokens masqués (spam) :")}</div>
                  <div className="btn-row" style={{ flexWrap: "wrap", gap: 6 }}>
                    {hiddenList.map((id) => <button key={id} className="chip" onClick={() => app.setAssetsHidden([id], false)} title={tr("Réafficher")}>{sym(id)}{tr(" ×")}</button>)}
                  </div>
                </div>
              )}
            </div>
          </details>
          
        </div>
      </div>



      {menu && (
        <div className="menu-panel ctx-menu" style={{ position: "fixed", left: Math.min(menu.x, innerWidth - 270), top: Math.min(menu.y, innerHeight - 120), zIndex: 60, minWidth: 250 }} onClick={(e) => e.stopPropagation()} role="menu">
          <div className="faint" style={{ fontSize: 12, marginBottom: 6 }}>{sym(menu.id)}</div>
          {pin.has(menu.id) ? (
            <button className="btn btn-sm btn-ghost" role="menuitem" onClick={async () => { await app.setAssetPinned(menu.id, false); setMenu(null); toast(tr("{0} suit de nouveau les règles d'affichage", sym(menu.id))); }}>{tr("Ne plus forcer l'affichage")}</button>
          ) : (
            <button className="btn btn-sm btn-ghost" role="menuitem" onClick={async () => { await app.setAssetPinned(menu.id, true); setMenu(null); toast(tr("{0} est toujours affiché, même sans prix", sym(menu.id))); }}>{tr("📌 Toujours afficher (même sans prix)")}</button>
          )}
          <button className="btn btn-sm btn-ghost" role="menuitem" onClick={() => { setSelecting(true); setPicked(new Set([menu.id])); setMenu(null); }}>{tr("☑ Sélectionner plusieurs tokens à masquer…")}</button>
          <button className="btn btn-sm btn-ghost" role="menuitem" onClick={async () => { await app.setAssetsHidden([menu.id], true); setMenu(null); toast(tr("{0} masqué (réaffichable dans « Affichage »)", sym(menu.id))); }}>{tr("Masquer ce token (spam)")}</button>
        </div>
      )}

      {selecting && (
        <div className="select-bar" role="toolbar" aria-label={tr("Sélection")}>
          <span>{picked.size ? tr("{0} token(s) coché(s)", picked.size) : tr("Coche les tokens à masquer")}</span>
          <button className="btn btn-sm btn-primary" disabled={!picked.size} onClick={async () => {
            const ids = [...picked];
            await app.setAssetsHidden(ids, true);
            toast(tr("{0} token(s) masqué(s) — réaffichables dans « Affichage »", ids.length));
            stopSelecting(); hidden.reload();
          }}>{tr("Masquer")}</button>
          <button className="btn btn-sm btn-ghost" onClick={stopSelecting}>{tr("Annuler")}</button>
        </div>
      )}
      {view === "staking" ? <StakingView showClosed={showClosed} showUnpriced={showUnpriced} pinned={pin} hidden={hidden.data ?? new Set<string>()} select={selecting ? { set: picked, toggle: togglePick } : null} /> : rows.length === 0 ? (
        <section className="panel"><Empty title={tr("Aucun token à afficher")}>{tr("Ajoute une adresse publique dans Wallets, ou change les options d'affichage.")}</Empty></section>
      ) : (
        <>
        {!widget && <StakingStatus />}
        <section className="panel" style={{ padding: "4px 16px" }}>
          <div className="table-wrap">
            <table className={"portfolio-table" + (selecting ? " selecting" : "")}>
              <thead>
                <tr>
                  {selecting && <th style={{ width: 28 }} aria-label={tr("Sélection")} />}
                  {th("asset", "Token", false)}
                  <th className="right">{tr("Quantité")}</th>
                  <th className="right" title={tr("Prix actuel ; en dessous, ton prix d'achat moyen")}>{tr("Prix")}</th>
                  {th("value", "Valeur")}
                  {th("pnl", tr("Gain / perte"))}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const v = vaults.data?.[p.asset];
                  return (
                    <tr key={p.asset} className={"clickable" + (picked.has(p.asset) ? " selected" : "")} onClick={() => (selecting ? togglePick(p.asset) : navigate(`asset/${p.asset}`))} tabIndex={0}
                      onContextMenu={(e) => { e.preventDefault(); setMenu({ id: p.asset, x: e.clientX, y: e.clientY }); }}
                      title={tr("Clic : détail du token · clic droit (appui long sur téléphone) : options d'affichage")} onKeyDown={(e) => e.key === "Enter" && navigate(`asset/${p.asset}`)}>
                      {selecting && <td className="sel-cell" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={tr("Sélectionner {0}", sym(p.asset))} checked={picked.has(p.asset)} onChange={() => togglePick(p.asset)} /></td>}
                      <td>
                        <div className="asset-cell">
                          <AssetBadge id={p.asset} symbol={sym(p.asset)} />
                          <div>
                            <div className="asset-name">{sym(p.asset)}{pin.has(p.asset) && <span className="faint" title={tr("Toujours affiché (clic droit pour changer)")} style={{ marginLeft: 6, fontSize: 11 }}>📌</span>}</div>
                            {v?.kind === "lst" ? (
                              <div className="asset-sub clip" title={tr("Staking liquide : la valeur d'un {0} grandit avec les rewards (taux lu sur le contrat {1}).", sym(p.asset), v.contract)}>{tr("Staking liquide · 1 ")}{sym(p.asset)} = {qty(Dec.from(v.underlyingPerShare))} {readable(sym(v.depositAsset))}</div>
                            ) : v ? (
                              <div className="asset-sub clip" title={tr("Vault{0} · 1 part = {1} {2}", v.label ? ` « ${v.label} »` : "", qty(Dec.from(v.underlyingPerShare)), readable(sym(v.depositAsset)))}>{tr("Vault")}{v.label ? ` « ${v.label} »` : ""}{tr(" · 1 part = ")}{qty(Dec.from(v.underlyingPerShare))} {readable(sym(v.depositAsset))}</div>
                            ) : p.staking.heldQuantity.isPos() ? (
                              <div className="asset-sub staking" title={tr("Rewards de staking reçus au total : {0} {1}{2}. {3}", qty(p.staking.totalQuantity), sym(p.asset), estRewards.get(p.asset)?.isPos() ? tr(", dont {0} ESTIMÉS (tokens en plus de ton historique sur une adresse qui stake : anciens rewards non retrouvés chez les nœuds publics — détail sur la page du token) et {1} lus transaction par transaction", qty(estRewards.get(p.asset)!), qty(p.staking.totalQuantity.sub(estRewards.get(p.asset)!))) : "", p.staking.totalQuantity.sub(p.staking.heldQuantity).gt("0.000001") ? tr("{0} ont servi à tes échanges ou envois (règle « payé avec mes rewards » ou sorties).", qty(p.staking.totalQuantity.sub(p.staking.heldQuantity))) : tr("Tous encore détenus."))}>{qty(p.staking.totalQuantity)}{tr(" reçus en staking")}{estRewards.get(p.asset)?.isPos() ? <span className="faint">{tr(" · dont ")}{qty(estRewards.get(p.asset)!)}{tr(" estimés")}</span> : null}</div>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="right qty-cell">{qty(p.quantity)}<span className="qty-sym"> {sym(p.asset)}</span></td>
                      <td className="right">
                        {p.price ? money(p.price, currency, { precise: true }) : <span className="faint">{tr("sans prix")}</span>}
                        {(() => {
                          const missing = miss.data?.get(p.asset);
                          const c = costSplit(p, missing);
                          if (missing?.isPos()) {
                            const note = <div className="warn-text" style={{ fontSize: 12 }} title={tr("Arrivés sur ton adresse sans achat retrouvé : leur coût d'acquisition est inconnu. Ils ne sont pas comptés comme gratuits. Ajoute le wallet ou l'import qui les explique.")}>{tr("dont ")}{qty(missing)}{tr(" à coût manquant")}</div>;
                            if (!c.revient || !p.costBasis.isPos()) return note;
                            return <>{note}<div className="faint" style={{ fontSize: 12 }}>{tr("payé ")}{money(c.revient, currency, { precise: true })} / {sym(p.asset)}{tr(" (lots connus)")}</div></>;
                          }
                          if (!c.revient || !p.costBasis.isPos()) return null;
                          const S = sym(p.asset);
                          const withStaking = c.achat && c.baisse && c.baisse.gt("0.01");
                          const explain = withStaking
                            ? tr("Tu as payé en moyenne {0} par {1} acheté. Tes {2} {3} reçus en staking ou airdrop sont gratuits : sur l'ensemble, chaque {4} te revient à {5}. Tu es gagnant dès que le cours dépasse {6}.", money(c.achat!, currency, { precise: true }), S, qty(c.free), S, S, money(c.revient, currency, { precise: true }), money(c.revient, currency, { precise: true }))
                            : tr("Tu as payé en moyenne {0} par {1}. Tu es gagnant dès que le cours dépasse ce prix.", money(c.revient, currency, { precise: true }), S);
                          return (
                            <div title={explain} style={{ cursor: "help" }}>
                              <div className="asset-sub">{tr("revient ")}{money(c.revient, currency, { precise: true })} / {S}</div>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="right strong">{money(p.currentValue, currency)}</td>
                      {(() => {
                        // Lots à coût manquant : exclus du gain (ni gratuits, ni au coût moyen)
                        const missing = miss.data?.get(p.asset);
                        const g = knownGain(p, missing);
                        return (
                          <td className={"right " + tone(g.pnl)}>
                            {g.pnl ? <>{g.pnl.isPos() ? "+" : ""}{money(g.pnl, currency)}</> : "—"}
                            <div className="asset-sub" style={{ color: "inherit", opacity: 0.85 }}>{g.pct ? pct(g.pct, { sign: true }) : p.costBasis.isZero() && p.currentValue?.isPos() ? tr("coût 0 €") : ""}</div>
                            {missing?.isPos() && <div className="asset-sub" title={tr("Le gain est calculé sur les lots dont le coût est connu ; les tokens à coût manquant n'y entrent pas.")}>{tr("sur les lots connus")}</div>}
                          </td>
                        );
                      })()}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {minor > 0 && (
            <p className="faint" style={{ fontSize: 12, margin: "10px 0 14px" }}>
              {minor}{tr(" token")}{minor > 1 ? "s" : ""}{tr(" masqué")}{minor > 1 ? "s" : ""}{tr(" (petits montants ou sans prix).")}{" "}
              <button className="link-btn" onClick={async () => { await app.setSetting("portfolio_show_unpriced", "1"); await app.setSetting("hide_dust", "0"); }}>{tr("Tout afficher")}</button>
            </p>
          )}
          {showUnpriced && (
            <p className="faint" style={{ fontSize: 12, margin: "0 0 14px" }}>{tr("Tous les tokens sont affichés. ")}<button className="link-btn" onClick={async () => { await app.setSetting("portfolio_show_unpriced", "0"); await app.setSetting("hide_dust", "1"); }}>{tr("Masquer les petits montants et tokens sans prix")}</button>
            </p>
          )}
        </section>
        </>
      )}
      {void toast}
    </div>
  );
}

export function AssetPage({ id }: { id: string }) {
  const { app, currency } = useApp();
  const missAsset = useData(() => app.missingCost(), [id]);
  const vault = useData(() => app.vaultPerformance(id), [id], { heavy: true });
  const lst = useData(() => app.lstPerformance(id), [id], { heavy: true });
  const dash = useData(() => app.dashboard());
  const wallets = useData(() => app.repos.wallets.all());
  const balances = useData(() => app.repos.balances.all());
  const archivedW = useData(() => app.repos.wallets.archived());
  const st_ = useData(() => app.settings());
  if (!dash.data) return <PageSkeleton label={tr("Chargement…")} />;
  const { report, symbols } = dash.data;
  const sym = (a: string) => symbols.get(a) ?? a.toUpperCase();
  const p: Position | undefined = report.positions.find((x) => x.asset === id);
  if (!p) return <div className="page"><Empty title={tr("Actif introuvable")} /></div>;
  const wname = (w: string) => wallets.data?.find((x) => x.id === w)?.name ?? (archivedW.data?.find((x) => x.id === w) ? tr("{0} (archivé)", archivedW.data.find((x) => x.id === w)!.name) : w === "__unassigned__" ? tr("Sans wallet") : w);
  const st = p.staking;

  return (
    <div className="page">
      <button className="btn btn-ghost btn-sm" onClick={() => history.back()} style={{ marginBottom: 12 }}><Icon name="back" size={16} />{tr(" Retour")}</button>
      <div className="page-head">
        <div className="asset-cell">
          <AssetBadge id={id} symbol={sym(id)} size={44} />
          <div>
            <h1 className="page-title">{qty(p.quantity)} {sym(id)}</h1>
            <p className="page-sub">{money(p.currentValue, currency)} · {pct(p.allocation, { sign: false })}{tr(" du portefeuille")}</p>
          </div>
        </div>
      </div>

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <div className="panel"><Stat k={tr("Prix actuel")} v={p.price ? money(p.price, currency, { precise: true }) : tr("Prix indisponible")} /></div>
        <div className="panel">
          <Stat k={tr("Tu es gagnant au-dessus de")} hint={tr("Ton prix de revient : ce que tu as payé au total ÷ tous les tokens que tu détiens, y compris ceux reçus gratuitement en staking ou airdrop. Il baisse à chaque reward.")} v={costSplit(p, missAsset.data?.get(id)).revient ? money(costSplit(p, missAsset.data?.get(id)).revient, currency, { precise: true }) : "—"}
            s={costSplit(p, missAsset.data?.get(id)).achat && costSplit(p, missAsset.data?.get(id)).baisse?.gt("0.001") ? tr("payé {0} à l'achat · −{1} grâce au staking", money(costSplit(p, missAsset.data?.get(id)).achat, currency, { precise: true }), pct(costSplit(p, missAsset.data?.get(id)).baisse, { sign: false })) : tr("payé {0} au total", money(p.costBasis, currency))} />
        </div>
        <div className="panel"><Stat k={tr("Gain/perte en cours")} hint={tr("Si tu vendais aujourd'hui : valeur − prix payé")} v={<Money v={knownGain(p, missAsset.data?.get(id)).pnl} currency={currency} sign colored />} s={pct(knownGain(p, missAsset.data?.get(id)).pct)} /></div>
        <div className="panel"><Stat k={tr("Gains encaissés")} v={<Money v={p.realizedPnl} currency={currency} sign colored />} s={p.feeCost.isPos() ? tr("frais {0}", money(p.feeCost, currency)) : undefined} /></div>
      </div>
      {missAsset.data?.get(id)?.isPos() && !vault.data && <MissingCostPanel id={id} symbol={sym(id)} quantity={missAsset.data.get(id)!} sym={sym} />}
      {vault.data && <VaultPanel id={id} v={vault.data} onChange={() => vault.reload()} />}
      {id.startsWith("tf:") && <VoteHint asset={id} />}
      {lst.data && <LstPanel l={lst.data} />}
      <LstCombinedPanel id={id} />

      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 className="panel-title">{tr("Où sont tes ")}{sym(id)}{st.totalQuantity.isPos() && <small className="staking"> · {qty(st.totalQuantity)}{tr(" reçus en staking")}</small>}</h2>
        <div className="rows">
          {p.byWallet.map((w) => {
            const b = balances.data?.find((x) => x.wallet_id === w.walletId && x.asset_id === id);
            return (
              <div className="row" key={w.walletId}>
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{wname(w.walletId)}</div>
                  {archivedW.data?.some((x) => x.id === w.walletId) && <div className="faint" style={{ fontSize: 12 }} title={tr("Un wallet archivé n'est plus synchronisé : son historique est figé. Pour le mettre à jour, rajoute son adresse dans Wallets (il revient avec son historique), puis « Relire tout l'historique ».")}>{tr("wallet archivé, plus synchronisé")}{w.quantity.isNeg() ? tr(" : historique incomplet (négatif)") : ""}</div>}
                  {b && <div className="muted" style={{ fontSize: 13 }}>{tr("on-chain : ")}{qty(Dec.from(b.liquid))}{tr(" disponibles · ")}{id === "sol" && st_.data?.[`stake_unread:${w.walletId}`] === "1" && !Dec.from(b.staked).isPos() ? tr("staking pas encore lu") : <>{qty(Dec.from(b.staked))}{tr(" stakés")}</>}{Dec.from(b.unbonding).isPos() ? tr(" · {0} en unbonding", qty(Dec.from(b.unbonding))) : ""}</div>}
                </div>
                {/* un compte ne peut pas être en négatif : affiché 0, l'écart (achats non saisis) en clair */}
                {w.quantity.isNeg()
                  ? <span title={tr("Selon les mouvements connus : {0} {1}. Il manque des achats (ou réceptions) de {2} {3} sur ce compte.", qty(w.quantity), sym(id), qty(w.quantity.abs()), sym(id))}>0 <small className="faint" style={{ display: "block", fontSize: 11 }}>{tr("manque ")}{qty(w.quantity.abs())}{tr(" d'achats")}</small></span>
                  : <span>{qty(w.quantity)}</span>}
              </div>
            );
          })}
        </div>
      </section>

      <VsBase id={id} symbol={sym(id)} />
      <CostChart id={id} />

      <PricePanel id={id} average={p.averageCost} />

      <Projection id={id} symbol={sym(id)} />
      {(p.staking.totalQuantity.isPos() || p.airdrop.totalQuantity.isPos()) && <RewardsFirst id={id} symbol={sym(id)} />}

    </div>
  );
}

/** Courbe du prix d'un token, avec ton prix moyen en pointillés. */
export function PricePanel({ id, average }: { id: string; average: Dec | null }) {
  const { app, currency } = useApp();
  const range: Range = "ALL";
  // cours déjà connus tout de suite, puis les cours manquants (anciens) récupérés en arrière-plan
  const series = useData(() => app.assetPriceHistory(id, range, { fetchMissing: false }), [id, range]);
  const [fetchingPrices, setFetchingPrices] = useState(true);
  useEffect(() => {
    let alive = true;
    setFetchingPrices(true);
    void app.assetPriceHistory(id, range).catch(() => []).finally(() => { if (alive) { setFetchingPrices(false); series.reload(); } });
    return () => { alive = false; };
  }, [id, range]);
  const rateAt = useUnitRates((series.data ?? []).map((x) => x.timestamp), currency);
  const allPts = series.data ?? [];
  const period = usePeriodWindow(allPts.map((x) => x.timestamp), `asset:${id}`);
  const [wa, wb] = [period.a, period.b];
  const pts = allPts.slice(wa, wb + 1);
  const rateOff = (i: number) => rateAt(i + wa);
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-title">
        <span title={tr("Clique et glisse sur le graphique pour zoomer")}>{tr("Prix ")}<small>{period.zoomed && pts.length ? `${date(pts[0]!.timestamp)} → ${date(pts[pts.length - 1]!.timestamp)}` : tr("en pointillés : le cours au-dessus duquel tu es gagnant")}</small></span>
        {period.chips}
      </div>
      <LineChart
        height={200}
        loading={!series.data || (fetchingPrices && pts.length < 2)}
        labels={pts.map((x) => date(x.timestamp))}
        times={pts.map((x) => Date.parse(x.timestamp))}
        onSelect={period.zoom}
        format={(n) => formatUnit(n, currency, { precise: true })}
        series={[
          { name: tr("Prix"), color: "var(--accent)", area: true, values: pts.map((x, i) => x.price.toNumber() * rateOff(i)) },
          ...(average ? [{ name: tr("Prix moyen"), color: "var(--faint)", dashed: true, values: pts.map(() => average!.toNumber() * (displayRate(currency) ?? 1)) }] : []),
        ]}
      />
    </section>
  );
}

/** Le prix de revient d'un token mois par mois : il baisse à chaque reward de staking. */
/**
 * Projection à 1, 2, 5 et 10 ans : ce que deviennent tes tokens avec le staking
 * (rendement lu sur la chaîne, sinon mesuré sur tes rewards), et leur valeur à un prix
 * que tu choisis (le prix d'aujourd'hui par défaut). Une hypothèse, pas une prévision.
 */
const staking0 = (d: { apr: number | null; staked: Dec }) => d.apr != null && d.staked.isPos();

/** « 3 », « 3 ans », « 1,5 an », « 18 mois », « 6m » → années (entre 1 mois et 50 ans), sinon null. */
export function parseDuration(v: string): number | null {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(ans?|années?|y|yrs?|years?|m|mois|months?)?\s*$/i.exec(v);
  if (!m) return null;
  const n = Number(m[1]!.replace(",", "."));
  const years = m[2] && /^(m|mois|months?)$/i.test(m[2]) ? n / 12 : n;
  return years >= 1 / 12 - 1e-9 && years <= 50 ? Math.round(years * 1200) / 1200 : null;
}
/** 1 an, 3 ans, 18 mois, 2 ans et 6 mois… */
function durationLabel(years: number): string {
  const months = Math.round(years * 12);
  const y = Math.floor(months / 12), mo = months % 12;
  const ys = y ? tr(y > 1 ? "{0} ans" : "{0} an", y) : "";
  const ms = mo ? tr("{0} mois", mo) : "";
  return !y ? ms : !mo ? ys : tr("{0} et {1}", ys, ms);
}

export function Projection({ id, symbol, wallets }: { id: string; symbol: string; /** un feuillet : ces seuls wallets */ wallets?: readonly string[] }) {
  const { app, currency } = useApp();
  const x = useData(() => app.projectionInputs(id, wallets), [id, wallets?.join(",")], { heavy: true }); // bas de page : après le reste
  const [compound, setCompound] = useState<boolean | null>(null);
  const [priceIn, setPriceIn] = useState("");
  const [buyIn, setBuyIn] = useState(""), [buyPriceIn, setBuyPriceIn] = useState(""), [stakeBuy, setStakeBuy] = useState(true);
  const [durIn, setDurIn] = useState(() => { try { return localStorage.getItem("orbit_proj_duration") ?? ""; } catch { return ""; } });
  const setDuration = (v: string) => { setDurIn(v); try { localStorage.setItem("orbit_proj_duration", v); } catch { /* sans importance */ } };
  const d = x.data;
  if (!d || !d.quantity.isPos()) return null;
  const rate = displayRate(currency) ?? 1;
  const reinvest = compound ?? d.compound;
  const typed = Number(priceIn.replace(",", "."));
  // staking liquide à taux de change (hATOM) : la quantité est fixe, sa valeur en token sous-jacent grandit ;
  // le prix supposé est alors celui du token sous-jacent (ATOM)
  const g = d.growth, basePrice = g ? g.price : d.price;
  const priceEur = priceIn.trim() && typed > 0 ? Dec.from((typed / rate).toFixed(12)) : basePrice;
  // durée libre en plus des horizons proposés (ex. 3 ans, 18 mois) — retenue sur cet appareil
  const custom = parseDuration(durIn);
  const horizons = [...new Set([...PROJECTION_YEARS, ...(custom ? [custom] : [])])].sort((a, b) => a - b);
  const staking = staking0(d);
  // achat simulé, dans la monnaie affichée : au cours du token aujourd'hui, ou au prix choisi. Rien n'est enregistré.
  const inEur = (v: Dec | null) => v && v.div(Dec.from(rate.toFixed(12)));
  const spent = inEur(parseAmount(buyIn)), buyPrice = buyPriceIn.trim() ? inEur(parseAmount(buyPriceIn)) : d.price;
  const bought = spent && buyPrice?.isPos() ? spent.div(buyPrice) : null;
  const extra = bought ?? Dec.ZERO, quantity = d.quantity.add(extra);
  const staked = d.rebasing ? quantity : stakeBuy ? d.staked.add(extra) : d.staked;
  const cost = (rewards: Dec) => projectCost({ costBasis: d.costBasis, known: d.known, spent: bought ? spent! : Dec.ZERO, bought: extra, rewards });
  const rows = horizons.map((years) => {
    if (g) { const w = g.apr == null ? null : projectWorth({ worth: g.worth.mul(quantity).div(d.quantity), apr: g.apr, years }); return { years, q: quantity, gain: Dec.ZERO, value: w && priceEur ? w.mul(priceEur) : null, pru: cost(Dec.ZERO), worth: w }; }
    const q = projectTokens({ quantity, staked, apr: d.apr ?? 0, compound: reinvest, years });
    const gain = q.sub(quantity);
    // prix de revient : les rewards entrent à 0 € — le même coût total réparti sur plus de tokens
    return { years, q, gain, value: priceEur && !d.unknownGrowth ? q.mul(priceEur) : null, pru: cost(gain), worth: null as Dec | null };
  });
  const showPru = (staking && !!d.averageCost?.isPos()) || !!bought;
  /** Écart avec le prix de revient d'aujourd'hui : vert s'il baisse, rouge s'il monte. */
  const move = (pru: Dec | null) => { const x = pru && d.averageCost?.isPos() ? pru.sub(d.averageCost).div(d.averageCost) : null; return x && x.abs().gte("0.00005") ? <span className={x.isNeg() ? "gain" : "loss"} style={{ fontSize: 12, whiteSpace: "nowrap" }}> {x.isNeg() ? "↓" : "↑"} {pct(x.abs(), { sign: false })}</span> : null; };
  const pruCell = (pru: Dec | null, cmp = true) => <td className="right">{pru ? money(pru, currency, { precise: true }) : "—"}{cmp && move(pru)}</td>;
  const unit = currency === "EUR" ? "€" : currency === "USD" ? "$" : currency;
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-title">
        <span>{tr("Projection ")}<small>{staking ? tr("{0} par an sur {1} {2} stakés · {3}", pct(Dec.from(d.apr!.toFixed(6)), { sign: false }), qty(d.staked), symbol, d.source === "chain" ? tr("rendement lu sur la chaîne") : d.source === "protocol" ? tr("rendement publié par Lido") : tr("rendement mesuré sur tes rewards")) : g ? (g.apr == null ? tr("staking liquide : rendement affiché dès {0} jours de relevés", 2) : tr(g.days < 7 ? "ton nombre de {0} ne change pas, sa valeur en {1} grandit de {2} par an · provisoire : taux observé sur {3} jours seulement" : "ton nombre de {0} ne change pas, sa valeur en {1} grandit de {2} par an · taux observé sur {3} jours", symbol, g.symbol, pct(Dec.from(g.apr.toFixed(6)), { sign: false }), g.days)) : d.unknownGrowth ? tr("ce token prend de la valeur avec les rewards, mais Orbit ne connaît pas son taux : valeur future non calculée") : tr("pas de staking : la quantité reste la même")}</small></span>
      </div>
      <div className="explorer-filters" style={{ marginBottom: 8 }}>
        {staking && <label className="btn-row muted" style={{ gap: 6, fontSize: 13 }} title={tr("Rewards restakés (REStake ou à la main) : ils produisent à leur tour")}><input type="checkbox" checked={reinvest} onChange={(e) => setCompound(e.target.checked)} />{tr(" Rewards réinvestis")}{d.compound ? tr(" (REStake actif)") : ""}</label>}
        <label className="btn-row muted" style={{ gap: 6, fontSize: 13 }} title={tr("En années (3, 1,5…) ou en mois (18 mois, 6m)")}>{tr("Autre durée")}<input className="input" style={{ maxWidth: 110 }} placeholder={tr("ex. 3 ans")} value={durIn} onChange={(e) => setDuration(e.target.value)} aria-label={tr("Autre durée de projection")} aria-invalid={!!durIn.trim() && !custom} />
        </label>
        <label className="btn-row muted" style={{ gap: 6, fontSize: 13 }}>{g ? tr("Prix supposé de l'{0}", g.symbol) : tr("Prix supposé")}<input className="input" style={{ maxWidth: 140 }} inputMode="decimal" placeholder={basePrice ? (basePrice.toNumber() * rate).toPrecision(4) : tr("prix")} value={priceIn} onChange={(e) => setPriceIn(e.target.value)} aria-label={tr("Prix supposé")} />
        </label>
      </div>
      <div className="explorer-filters proj-buy" style={{ marginBottom: 8 }}>
        <label className="btn-row muted" style={{ gap: 6, fontSize: 13 }}>{tr("Si j'achète")}<input className="input" style={{ maxWidth: 110 }} inputMode="decimal" placeholder="500" value={buyIn} onChange={(e) => setBuyIn(e.target.value)} aria-label={tr("Montant de l'achat simulé")} aria-invalid={!!buyIn.trim() && !spent} />{unit}</label>
        <label className="btn-row muted" style={{ gap: 6, fontSize: 13 }}>{tr("à")}<input className="input" style={{ maxWidth: 110 }} inputMode="decimal" placeholder={d.price ? (d.price.toNumber() * rate).toPrecision(4) : tr("prix")} value={buyPriceIn} onChange={(e) => setBuyPriceIn(e.target.value)} aria-label={tr("Prix de l'achat simulé")} aria-invalid={!!buyPriceIn.trim() && !buyPrice} />{unit}</label>
        {staking && bought && !d.rebasing && <label className="btn-row muted" style={{ gap: 6, fontSize: 13 }}><input type="checkbox" checked={stakeBuy} onChange={(e) => setStakeBuy(e.target.checked)} />{tr("et je les stake")}</label>}
      </div>
      {bought && <p className="proj-buy-result">{tr("Prix de revient")} {d.averageCost ? <>{money(d.averageCost, currency, { precise: true })} → </> : null}<strong>{money(cost(Dec.ZERO), currency, { precise: true })}</strong>{move(cost(Dec.ZERO))} <span className="faint">{tr("pour {0} {1} de plus, hors frais. Rien n'est enregistré.", qty(bought), symbol)}</span></p>}
      <div className="table-wrap"><table className="stk-table proj-table">
        <thead><tr><th>{tr("Dans")}</th><th className="right">{tr("Tokens")}</th>{g && <th className="right">{tr("Valent")}</th>}{staking && <th className="right">{tr("Gagnés en staking")}</th>}<th className="right">{tr("Valeur")}{priceIn.trim() ? "" : tr(" au prix d'aujourd'hui")}</th>{showPru && <th className="right" title={tr("Ce que t'a coûté chaque token : les tokens gagnés en staking entrent à 0 €, ton prix de revient baisse")}>{tr("Prix de revient")}</th>}</tr></thead>
        <tbody>
          {(showPru || (g && g.apr == null)) && (
            <tr className="faint">
              <td>{tr("Aujourd'hui")}</td>
              <td className="right">{qty(d.quantity)} {symbol}</td>
              {g && <td className="right">{two(g.worth)} {g.symbol}</td>}
              {staking && <td className="right">—</td>}
              <td className="right">{g ? (priceEur ? money(g.worth.mul(priceEur), currency) : "—") : priceEur && !d.unknownGrowth ? money(d.quantity.mul(priceEur), currency) : "—"}</td>
              {showPru && pruCell(d.averageCost, false)}
            </tr>
          )}
          {bought && (
            <tr className="proj-custom">
              <td>{tr("Après l'achat")}</td>
              <td className="right">{qty(quantity)} {symbol}</td>
              {g && <td className="right">{two(g.worth.mul(quantity).div(d.quantity))} {g.symbol}</td>}
              {staking && <td className="right">—</td>}
              <td className="right">{g ? (priceEur ? money(g.worth.mul(quantity).div(d.quantity).mul(priceEur), currency) : "—") : priceEur && !d.unknownGrowth ? money(quantity.mul(priceEur), currency) : "—"}</td>
              {pruCell(cost(Dec.ZERO))}
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.years} className={custom === r.years && !(PROJECTION_YEARS as readonly number[]).includes(r.years) ? "proj-custom" : undefined}>
              <td>{durationLabel(r.years)}</td>
              <td className="right">{qty(r.q)} {symbol}</td>
              {g && <td className="right staking">{r.worth ? `${two(r.worth)} ${g.symbol}` : "—"}</td>}
              {staking && <td className="right staking">+{qty(r.gain)}</td>}
              <td className="right">{r.value ? money(r.value, currency) : "—"}</td>
              {showPru && pruCell(r.pru)}
            </tr>
          ))}
        </tbody>
      </table></div>
      {showPru && staking && !bought && <p className="faint" style={{ fontSize: 12, margin: "6px 0 0" }}>{tr("Prix de revient : ce que t'a coûté chaque token. Les tokens gagnés en staking entrent à 0 € : le même coût est réparti sur plus de tokens, ton prix de revient baisse (sans nouvel achat ni vente).")}</p>}
      <p className="faint" style={{ fontSize: 12, marginBottom: 0 }}>{g ? tr("Hypothèse : le taux observé reste le même. Il est mesuré sur peu de jours : plus l'horizon est long, plus c'est incertain.") : tr("Hypothèse : rendement et part stakée constants. Le rendement d'une chaîne baisse souvent avec le temps, et l'inflation qui le paie dilue aussi les autres détenteurs.")}</p>
    </section>
  );
}

/**
 * stETH comparé à l'ETH : ton stETH, et le même ETH gardé sans staking (ta quantité moins les
 * rewards reçus), chacun à son propre cours. L'écart = ce que le staking t'a rapporté.
 */
function VsBase({ id, symbol }: { id: string; symbol: string }) {
  const { app, currency } = useApp();
  const v = useData(() => app.liquidVsBase(id), [id], { heavy: true });
  const allPts = (v.data?.points ?? []).filter((x) => x.staked && x.plain);
  const period = usePeriodWindow(allPts.map((x) => x.timestamp), `vsbase:${id}`);
  const d = v.data;
  if (v.data === null || (d && !d.quantity.isPos())) return null;
  const B = d ? d.base.toUpperCase() : "";
  const pts = allPts.slice(period.a, period.b + 1);
  const rate = displayRate(currency) ?? 1;
  const gain = d?.value && d.plainValue ? d.value.sub(d.plainValue) : null;
  const gainPct = gain && d?.plainValue?.isPos() ? gain.div(d.plainValue) : null;
  const depeg = d?.ratio ? d.ratio.sub(1) : null;
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-title">
        <span title={tr("Clique et glisse sur le graphique pour zoomer")}>{symbol}{tr(" comparé à l'")}{B} <small>{tr("ce que le staking t'a rapporté")}</small></span>
        {period.chips}
      </div>
      {!d ? <div className="skeleton" style={{ height: 180 }} /> : (
        <>
          <div className="grid cols-4 vsbase-stats" style={{ marginBottom: 12, gap: 12 }}>
            <Stat k={tr("Tes {0}", symbol)} v={<>{qty(d.quantity)} {symbol}</>} s={d.value ? money(d.value, currency) : undefined} />
            <Stat k={tr("Si tu étais resté en {0}", B)} v={<>{qty(d.principal)} {B}</>} s={d.plainValue ? money(d.plainValue, currency) : undefined} />
            <Stat k={tr("Gagné grâce au staking")} v={<span className="staking">+{qty(d.earned)} {symbol}</span>} s={gain ? <span className={tone(gain)}>{gain.isNeg() ? "" : "+"}{money(gain, currency)}{gainPct ? ` (${pct(gainPct)})` : ""}</span> : undefined} />
            {depeg && <Stat k={tr("1 {0} vaut", symbol)} v={<>{qty(d.ratio!)} {B}</>} s={Math.abs(depeg.toNumber()) < 0.002 ? tr("au même prix") : <span className={tone(depeg)}>{depeg.isNeg() ? tr("décote") : tr("prime")} {pct(depeg, { sign: false })}</span>} />}
          </div>
          {pts.length >= 2 && (
            <LineChart
              labels={pts.map((x) => date(x.timestamp))}
              times={pts.map((x) => Date.parse(x.timestamp))}
              onSelect={period.zoom}
              format={(n) => formatUnit(n, currency)}
              series={[
                { name: tr("Gagné grâce au staking"), color: "var(--staking)", area: true, values: pts.map((x) => x.staked!.sub(x.plain!).toNumber() * rate) },
              ]}
            />
          )}
          <p className="faint" style={{ fontSize: 12, margin: "6px 0 0" }}>{tr("La courbe : ce que tes ")}{symbol}{tr(" valent de plus que le même ")}{B}{tr(" gardé sans staking, mois par mois. Le ")}{symbol}{tr(", c'est de l'")}{B}{tr(" staké chez Lido : le solde grossit chaque jour (rebase). « Sans staking » = ta quantité moins les rewards reçus, au cours de l'")}{B}{tr(" (l'écart inclut donc aussi la petite différence de cours entre les deux).")}</p>
        </>
      )}
    </section>
  );
}

function CostChart({ id }: { id: string }) {
  const { app, currency } = useApp();
  const h = useData(() => app.costHistory(id), [id], { heavy: true });
  const allPts = (h.data ?? []).filter((x) => x.revient);
  const period = usePeriodWindow(allPts.map((x) => x.timestamp), `cost:${id}`);
  if (h.data && allPts.length < 2) return null;
  const [wa, wb] = [period.a, period.b];
  const pts = allPts.slice(wa, wb + 1);
  const last = pts[pts.length - 1];
  const rate = displayRate(currency) ?? 1;
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-title">
        <span title={tr("Clique et glisse sur le graphique pour zoomer")}>{tr("Ce que te coûte chaque token, dans le temps ")}<small>{last?.revient && last.achat ? tr("payé {0} · avec le staking {1}", money(last.achat, currency, { precise: true }), money(last.revient, currency, { precise: true })) : ""}</small></span>
        {period.chips}
      </div>
      {!h.data ? <div className="skeleton" style={{ height: 180 }} /> : (
        <LineChart
          labels={pts.map((x) => date(x.timestamp))}
          times={pts.map((x) => Date.parse(x.timestamp))}
          onSelect={period.zoom}
          format={(n) => formatUnit(n, currency, { precise: true })}
          series={[
            { name: tr("Avec le staking"), color: "var(--staking)", values: pts.map((x) => x.revient!.toNumber() * rate) },
            { name: tr("Prix payé"), color: "var(--text)", dashed: true, values: pts.map((x) => (x.achat ?? x.revient!).toNumber() * rate) },
          ]}
        />
      )}
      <div className="legend" style={{ marginTop: 8 }}>
        <span><span className="swatch-line" style={{ background: "var(--text)" }} />{tr("Prix payé à l'achat (pointillés)")}</span>
        <span><span className="swatch-line" style={{ background: "var(--staking)" }} />{tr("Avec le staking : ce que chaque token te revient")}</span>
      </div>
      <p className="faint" style={{ fontSize: 12, margin: "6px 0 0" }}>{tr("L'écart entre les deux courbes, ce sont tes rewards et airdrops : gratuits, ils font baisser ce que chaque token te coûte réellement. Tu es gagnant quand le cours passe au-dessus de la courbe dorée.")}</p>
    </section>
  );
}

/**
 * « Payé avec mes rewards » : quand j'échange ce token, utiliser d'abord ceux
 * reçus gratuitement (staking, airdrops). Aperçu de l'effet avant d'activer.
 */
function RewardsFirst({ id, symbol }: { id: string; symbol: string }) {
  const { app, currency, toast } = useApp();
  const pv = useData(() => app.rewardsFirstPreview(id), [id], { heavy: true });
  const [busy, setBusy] = useState(false);
  // état affiché tout de suite au clic, avant la fin du recalcul
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  if (!pv.data) return null;
  const on = optimistic ?? pv.data.on;
  const S = (a: string) => (a === id ? symbol : a.toUpperCase());
  const moves = pv.data.changes.filter((c) => c.before && c.after && !c.before.eq(c.after));
  const de = /^[aeiouyh]/i.test(symbol) ? `d'${symbol}` : `de ${symbol}`; // « d'ATOM », « de TIA »
  return (
    <details className="panel rf-options" style={{ marginBottom: 16 }}>
      <summary><span className="muted">{tr("⚙ Option de calcul")}</span>{tr(" · échanges et frais pris d'abord dans tes ")}{symbol}{tr(" gratuits : ")}<strong className={on ? "gain" : "faint"}>{on ? tr("activé") : tr("désactivé")}</strong></summary>
      <label className="rf-toggle" style={{ marginTop: 10 }}>
        <input type="checkbox" checked={on} disabled={busy} onChange={() => {
          const next = !on;
          setOptimistic(next);
          setBusy(true);
          // la case change immédiatement ; le recalcul démarre juste après l'affichage
          setTimeout(async () => {
            try {
              await app.setRewardsFirst(id, next);
              toast(next ? tr("Tes échanges {0} utilisent d'abord tes {1} gratuits", de, symbol) : tr("Règle retirée pour {0} : coût moyen", symbol));
              pv.reload();
            } finally { setBusy(false); setOptimistic(null); }
          }, 30);
        }} />
        <span>
          <strong>{tr("Mes échanges ")}{de}{tr(" utilisent d'abord mes ")}{symbol}{tr(" reçus gratuitement")}</strong>
          <span className="muted" style={{ display: "block", fontSize: 13 }}>
            {busy ? <><Spinner />{tr(" Recalcul de tes prix de revient… ")}</> : on ? tr("Activé : ") : ""}{tr("activé par défaut sur tous tes tokens. Quand tu échanges des ")}{symbol}{tr(" (ou payes des frais avec), Orbit prend d'abord dans tes rewards et airdrops (gratuits), puis dans tes ")}{symbol}{tr(" achetés : ce que tu obtiens avec tes rewards arrive à 0 €. Sans effet sur tes impôts.")}</span>
        </span>
      </label>
      {moves.length > 0 && !busy && (
        <div className="rf-preview">
          <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>{on ? tr("Si tu la retires :") : tr("Si tu l'actives :")}</div>
          {moves.map((c) => (
            <div key={c.asset} style={{ fontSize: 13 }}>
              {c.asset === id ? tr("Tes {0} restants", symbol) : tr("Ton {0}", S(c.asset))} : {money(c.before!, currency, { precise: true })} → <strong>{money(c.after!, currency, { precise: true })}</strong>{tr(" par ")}{S(c.asset)}
            </div>
          ))}
        </div>
      )}
      {moves.length === 0 && <p className="faint" style={{ fontSize: 12, margin: "6px 0 0" }}>{tr("Aucun échange ")}{de}{tr(" pour l'instant : la règle s'appliquera à tes prochains échanges.")}</p>}
    </details>
  );
}


/** Nom lisible d'un token non reconnu : « ERC20:0xabc…def » → « token 0xabc…def ». */
function readable(symbol: string): string {
  const m = /^(?:ERC20:|IBC\/|FACTORY\/)?(0x[0-9a-f]{6})[0-9a-f]*([0-9a-f]{4})$/i.exec(symbol);
  if (m) return `token ${m[1]}…${m[2]}`;
  return symbol.length > 18 ? `${symbol.slice(0, 10)}…${symbol.slice(-4)}` : symbol;
}

/**
 * Gain latent sur les lots à coût CONNU : valeur de ces lots − coût. Les tokens à coût
 * d'acquisition manquant en sont exclus (les compter à 0 € gonflerait le gain).
 */
function knownGain(p: { quantity: Dec; price: Dec | null; costBasis: Dec; unrealizedPnl: Dec | null; unrealizedPct: Dec | null }, missing?: Dec): { pnl: Dec | null; pct: Dec | null } {
  if (!missing || !missing.isPos() || !p.price) return { pnl: p.unrealizedPnl, pct: p.unrealizedPct };
  const known = Dec.max(p.quantity.sub(missing), Dec.ZERO);
  const pnl = known.mul(p.price).sub(p.costBasis);
  return { pnl, pct: p.costBasis.isPos() ? pnl.div(p.costBasis) : null };
}

/** Montant à deux décimales, format français (pour un vault libellé en dollars). */
function two(d: Dec): string {
  if (isPrivate()) return "••••"; // mode discret : masqué comme tous les montants
  return new Intl.NumberFormat(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(d.toFixed(2)));
}

/** Staking liquide : pas un vault — taux de change, valeur en ATOM, gain, rendement. La page hATOM est le modèle voulu par le propriétaire : mêmes blocs pour tous. */
export function LstPanel({ l }: { l: NonNullable<Awaited<ReturnType<ReturnType<typeof useApp>["app"]["lstPerformance"]>>> }) {
  const { currency } = useApp();
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h2 className="panel-title">{tr("Staking liquide ")}<small>{l.issuer !== "Hydro" && l.name && l.name !== l.symbol && <><strong>{l.name}</strong><br /></>}{l.symbol}{tr(" est un token de staking liquide d'")}{l.underSymbol}{l.issuer && l.issuer !== l.symbol ? ` (${l.issuer})` : ""}{tr(" : ton nombre de ")}{l.symbol}{tr(" ne change pas, c'est sa valeur en ")}{l.underSymbol}{tr(" qui grandit avec les rewards")}</small></h2>
      <div className="grid cols-3">
        <Stat k={tr("Taux actuel")} v={`1 ${l.symbol} = ${qty(l.rate)} ${l.underSymbol}`} s={l.apr ? tr("≈ {0} par an (taux observé)", pct(l.apr)) : tr("rendement annuel : dès 2 jours de relevés")} />
        <Stat k={tr("Tes {0} valent", l.symbol)} v={`${two(l.worth)} ${l.underSymbol}`} s={[l.underPrice ? money(l.worth.mul(l.underPrice), currency) : null, l.locked.isPos() ? tr("dont {0} {1} bloqués dans ton engagement", qty(l.locked), l.symbol) : null].filter(Boolean).join(" · ") || undefined} />
        <Stat k={tr("Gagné depuis l'achat")} v={<span className={l.gained.isNeg() ? "loss" : "gain"}>{l.gained.isNeg() ? "−" : "+"}{qty(l.gained.abs())} {l.underSymbol}</span>} s={[l.gainedPct ? pct(l.gainedPct, { sign: true }) : null, l.underPrice ? money(l.gained.mul(l.underPrice), currency) : null].filter(Boolean).join(" · ") || undefined} />
      </div>
      <p className="faint" style={{ fontSize: 12, margin: "10px 0 0" }}>{tr("Taux lu sur le contrat de {0} (", l.issuer ?? l.symbol)}{l.contract.slice(0, 12)}…{l.contract.slice(-6)}{tr(") à chaque synchro. Le gain compte la hausse du taux depuis ton échange ")}{l.underSymbol} → {l.symbol}{l.since ? ` (${new Date(l.since).toLocaleDateString(locale())})` : ""}{tr(". Ce n'est pas un revenu imposable : aucun token n'est versé.")}</p>
    </section>
  );
}

/** Un token et ses versions de staking liquide (ATOM + hATOM) vus ensemble, sur la page du token. */
function LstCombinedPanel({ id }: { id: string }) {
  const { app, currency } = useApp();
  const c = useData(() => app.lstCombined(id), [id], { heavy: true });
  if (!c.data) return null;
  const x = c.data;
  const others = x.parts.slice(1).filter((p) => p.quantity.isPos()).map((p) => p.symbol).join(" + ");
  return (
    <section className="panel" style={{ marginBottom: 16 }} aria-label={tr("{0} + {1} ensemble", x.symbol, others)}>
      <h2 className="panel-title">{x.symbol} + {others}{tr(" ensemble ")}<small>{tr("ton exposition totale à l'")}{x.symbol}{tr(" : un échange ")}{x.symbol} ↔ {others}{tr(" déplace le coût d'une ligne à l'autre, sans changer ce total")}</small></h2>
      <div className="grid cols-3">
        <Stat k={tr("En équivalent {0}", x.symbol)} v={`${two(x.quantity)} ${x.symbol}`} s={x.parts.filter((p) => p.quantity.isPos()).map((p) => p.rate ? `${two(p.quantity)} ${p.symbol} = ${two(p.equivalent)} ${x.symbol}` : `${two(p.quantity)} ${p.symbol}`).join(" · ")} />
        <Stat k={tr("Prix de revient")} v={money(x.cost, currency)} s={x.unitCost ? `${money(x.unitCost, currency)} / ${x.symbol} en moyenne` : undefined} />
        <Stat k={tr("Gain / perte")} v={x.gain ? <span className={x.gain.isNeg() ? "loss" : "gain"}>{money(x.gain, currency, { sign: true })}</span> : "—"} s={[x.value ? tr("valeur {0}", money(x.value, currency)) : null, x.gainPct ? pct(x.gainPct, { sign: true }) : null].filter(Boolean).join(" · ") || undefined} />
      </div>
    </section>
  );
}

/** Vault : déposé, valeur, gagné ; déclaration des dépôts ; « alimenté par mes rewards ». */
function VaultPanel({ id, v, onChange }: { id: string; v: NonNullable<Awaited<ReturnType<ReturnType<typeof useApp>["app"]["vaultPerformance"]>>>; onChange: () => void }) {
  const { app, currency, toast } = useApp();
  const funded = useData(() => app.isRewardFunded(id), [id]);
  const until = useData(() => app.rewardFundedUntil(id), [id]);
  const naming = useData(() => app.vaultNaming(id), [id]);
  const [otherName, setOtherName] = useState<string | null>(null);
  const rename = async (name: string) => { await app.setVaultName(id, name); naming.reload(); onChange(); toast(name ? tr("Vault nommé « {0} »", name) : tr("Nom par défaut rétabli")); };
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const partial = v.knownShares.lt(v.heldShares.sub("0.000001"));
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h2 className="panel-title">{tr("Dans le vault ")}<small>{tr("comme sur l'interface du vault : ce que tu as déposé, ce que ça vaut, ce que tu as gagné")}</small></h2>
      {v.knownShares.isPos() ? (
        <div className="grid cols-3">
          <Stat k={tr("Déposé")} v={`${two(v.deposited)} ${v.depositSymbol}`} s={v.depositPrice ? money(v.deposited.mul(v.depositPrice), currency) : undefined} />
          <Stat k={tr("Valeur actuelle")} v={`${two(v.underlyingNow)} ${v.depositSymbol}`} s={tr("1 part = {0} {1}", qty(v.perShare), v.depositSymbol)} />
          <Stat k={tr("Gagné dans le vault")} v={<span className={v.earned.isNeg() ? "loss" : "gain"}>{v.earned.isNeg() ? "−" : "+"}{two(v.earned.abs())} {v.depositSymbol}</span>} s={v.earnedPct ? pct(v.earnedPct, { sign: true }) : undefined} />
        </div>
      ) : <p className="muted" style={{ margin: 0, fontSize: 13 }}>{tr("Orbit n'a retrouvé aucun dépôt dans ce vault : déclare-les ci-dessous.")}</p>}
      {partial && v.knownShares.isPos() && <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{tr("Calculé sur ")}{qty(v.knownShares)}{tr(" parts dont le dépôt est connu, sur ")}{qty(v.heldShares)}{tr(" détenues.")}</p>}
      <div className="btn-row" style={{ gap: 8, marginTop: 12, fontSize: 13, alignItems: "center" }}>
        <span className="muted">{tr("Nom du vault")}</span>
        <select className="input" style={{ width: "auto", padding: "4px 8px" }} value={otherName !== null ? "__other" : naming.data?.custom ? (naming.data.choices.includes(naming.data.current ?? "") ? naming.data.current! : "__other") : ""}
          onChange={(e) => { const v = e.target.value; if (v === "__other") setOtherName(naming.data?.custom ? naming.data.current ?? "" : ""); else { setOtherName(null); void rename(v); } }}>
          <option value="">{naming.data && !naming.data.custom ? tr("{0} (par défaut)", naming.data.current ?? "Vault") : tr("Nom par défaut")}</option>
          {(naming.data?.choices ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
          <option value="__other">{tr("Autre nom…")}</option>
        </select>
        {otherName !== null && <>
          <input className="input" style={{ width: 220, padding: "4px 8px" }} placeholder={tr("nom du vault")} value={otherName} onChange={(e) => setOtherName(e.target.value)} />
          <button className="btn btn-sm" onClick={() => { void rename(otherName); setOtherName(null); }}>{tr("OK")}</button>
        </>}
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 12, fontSize: 13 }}>
        <input type="checkbox" style={{ marginTop: 3, flex: "none" }} checked={!!funded.data} onChange={async (e) => { await app.setRewardFunded(id, e.target.checked); funded.reload(); onChange(); toast(e.target.checked ? tr("Parts du vault à 0 € : payées avec tes rewards") : tr("Règle retirée")); }} />
        <span><strong>{tr("Ce vault est alimenté par mes rewards")}</strong>{tr(" : ses parts coûtent 0 €, et le coût reste sur le token d'origine. Sans effet sur tes impôts ni sur « Tu as versé ».")}</span>
      </label>
      {funded.data && (
        <div className="btn-row" style={{ gap: 8, marginTop: 6, marginLeft: 26, fontSize: 13, alignItems: "center" }}>
          <span className="muted">{tr("pour les dépôts jusqu'au")}</span>
          <input className="input" type="date" style={{ width: "auto", padding: "3px 8px" }} value={(until.data ?? "").slice(0, 10)}
            onChange={async (e) => { if (!e.target.value) return; await app.setRewardFundedUntil(id, e.target.value); until.reload(); onChange(); }} />
          <span className="faint" style={{ fontSize: 12 }}>{tr("Après cette date (euros, autres tokens), un dépôt est compté normalement : il reprend le coût de ce que tu as déposé. Avance la date si tu y remets des rewards.")}</span>
        </div>
      )}
      <details className="data-more" open={partial || !v.knownShares.isPos()}>
        <summary>{tr("Déclarer mes dépôts ")}{partial ? tr("(il en manque)") : ""}</summary>
        <p className="faint" style={{ fontSize: 12, margin: "6px 0" }}>{tr("Copie l'historique affiché par le vault : une ligne par dépôt, la date puis le montant (« 2026-08-28 15,03 »). Orbit laisse ceux qu'il connaît déjà et n'ajoute que les manquants : tu peux tout coller sans risque de doublon.")}</p>
        <textarea className="input mono" rows={6} style={{ width: "100%", resize: "vertical" }} placeholder={"2026-08-21 4,55\n2026-08-28 15,03"} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button className="btn btn-sm btn-primary" disabled={busy || !text.trim()} onClick={async () => {
            setBusy(true);
            try {
              const r = await app.declareVaultDeposits(id, text);
              toast(r.added ? tr("{0} dépôt{1} ajouté{2} ({3} déjà connu{4})", r.added, r.added > 1 ? "s" : "", r.added > 1 ? "s" : "", r.known, r.known > 1 ? "s" : "") : tr("Rien à ajouter : {0} dépôt{1} sur {2} déjà connu{3}, et toutes tes parts sont expliquées", r.known, r.known > 1 ? "s" : "", r.declared, r.known > 1 ? "s" : ""));
              setText(""); onChange();
            } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
          }}>{tr("Enregistrer ces dépôts")}</button>
        </div>
      </details>
    </section>
  );
}


/**
 * Vue « Staking » de « Tes tokens » : le tableau « Ton staking » (staké, disponible, déstaking,
 * à réclamer, part stakée, détail par wallet) complété par les rewards déjà reçus, et les tokens
 * qui ont rapporté sans être stakés. Mêmes règles d'affichage que la liste (positions soldées,
 * tokens sans prix, petits montants, tokens masqués, tokens « toujours affichés »).
 */
function StakingView({ showClosed, showUnpriced, pinned, hidden, select }: { showClosed: boolean; showUnpriced: boolean; pinned: Set<string>; hidden: Set<string>; select: StakingMerge["select"] }) {
  const { app, currency } = useApp();
  const dust = useDust();
  const data = useData(async () => {
    const [inc, d] = await Promise.all([app.stakingIncome(), app.dashboard()]);
    const received = new Map<string, StakingIncomeRow>(inc.perAsset.filter((r) => r.qtyAll.isPos() || r.qty12.isPos()).map((r) => {
      const p = d.report.positions.find((y) => y.asset === r.asset);
      const c = p ? costSplit(p) : null;
      const effect = c?.achat && c.revient && c.baisse?.gt("0.001") ? { achat: c.achat, revient: c.revient, baisse: c.baisse } : null;
      return [r.asset, { qty: r.qtyAll, value: r.valueAll, qty12: r.qty12, value12: r.value12, apr: r.apr ?? null, coveredMonths: r.coveredMonths, interest: rewardKind(r.asset) === "Intérêts", effect }];
    }));
    const extraRows: StakingRow[] = [...received.keys()].map((asset) => {
      const p = d.report.positions.find((x) => x.asset === asset);
      const price = d.prices.get(asset)?.price ?? null;
      const q = p?.quantity ?? Dec.ZERO;
      return { asset, symbol: d.symbols.get(asset) ?? asset.toUpperCase(), liquid: q, staked: Dec.ZERO, unbonding: Dec.ZERO, pending: Dec.ZERO, total: q, price, value: price ? q.mul(price) : null, liquidStaking: false, byWallet: [], returns: [] } as StakingRow;
    });
    return { received, extraRows, unpriced: inc.unpriced ?? 0 };
  });
  if (!data.data) return <div className="skeleton" style={{ height: 200 }} />;
  const { received, extraRows, unpriced } = data.data;
  const active = (r: StakingRow) => r.staked.isPos() || r.pending.isPos() || r.unbonding.isPos();
  const keep = (r: StakingRow) => {
    if (hidden.has(r.asset)) return false;
    if (pinned.has(r.asset)) return true;
    if (!showClosed && !r.total.gt("0.0000001") && !r.pending.isPos()) return false; // positions soldées
    if (!showUnpriced && !r.price) return false; // tokens sans prix
    return active(r) || !dust.isDust(r.value); // petits montants
  };
  const all = [...extraRows];
  const recTotal = Dec.sum([...received.entries()].filter(([a]) => !hidden.has(a)).map(([, x]) => x.value));
  const header = (
    <p className="muted" style={{ fontSize: 13, margin: "10px 0 6px" }}>
      {tr("Rewards reçus : ")}<strong className="staking">{money(recTotal, currency)}</strong>{tr(" (valeur le jour de la réception)")}{unpriced ? tr(" · {0} rewards encore en cours de valorisation (prix historiques)", unpriced) : ""}{" · "}{tr("clique un token pour le détail : 12 mois, rendement, effet sur ton prix de revient")}
      {" · "}<HowLink to="staking-portfolio" />
    </p>
  );
  return (
    <section className="panel" style={{ padding: "4px 16px" }}>
      <StakingStatus merge={{ received, extraRows: all, keep, select, header }} />
    </section>
  );
}
