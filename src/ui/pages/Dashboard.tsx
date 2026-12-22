import { orRecord } from "../../services/errors";
import { useEffect, useState } from "react";
import { Dec } from "../../core/decimal/decimal";
import { useApp, useData } from "../context";
import { AllocationPanel } from "../allocation";
import { LineChart, Empty, usePeriodWindow, Modal } from "../components";
import { ResultBreakdown } from "./Performance";
import { money, pct, tone, date, formatUnit, qty, qtyExact } from "../format";
import { useUnitRates, cumulativeInUnit } from "../unit-series";
import { HowLink } from "./Methode";
import { VersedDetail } from "../versed-detail";
import { ContributionsLink } from "../contributions";
import { tr } from "../i18n";


/**
 * Widgets de l'accueil (page unique, voir Home.tsx) : chiffres clés, évolution, répartition.
 * Chacun lit ses propres données (mémorisées par l'application : aucun calcul en double).
 */

/** Accueil vide : rien à afficher tant qu'aucun wallet ni relevé n'est là. */
export function DashEmpty() {
  const { navigate } = useApp();
  return (
    <div className="panel">
      <Empty title={tr("Ton portefeuille est vide")}>
        <p>{tr("Ajoute un wallet pour synchroniser automatiquement, ou importe ton relevé d'exchange.")}</p>
        <div className="btn-row" style={{ justifyContent: "center" }}>
          <button className="btn btn-primary" onClick={() => navigate("wallets")}>{tr("Ajouter un wallet")}</button>
          <button className="btn" onClick={() => navigate("import")}>{tr("Importer un fichier")}</button>
          <ContributionsLink />
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 16, maxWidth: 560, marginInline: "auto" }}>
          <strong>{tr("Tu as déjà utilisé Orbit ailleurs ?")}</strong>{tr(" Glisse ta sauvegarde dans cette fenêtre (ou Réglages → Restaurer) : tu gardes cette version d'Orbit, la plus récente, avec toutes tes données. Elle conserve tout l'historique déjà récupéré, alors que les serveurs publics des blockchains en effacent une partie avec le temps : repartir de zéro peut faire perdre des rewards anciens et changer tes chiffres.")}</p>
      </Empty>
    </div>
  );
}

/** Valeur aujourd'hui, versé, résultat, rewards du mois. */
export function DashKpis() {
  const { app, currency } = useApp();
  const exA = useData(() => app.exchangeAccounts(), [], { heavy: true });
  const exch = (exA.data ?? []).filter((a) => a.active && a.value.isPos()).length;
  const dash = useData(() => app.dashboard());
  const manual = useData(() => app.dashboardContributions()).data;
  if (!dash.data) return <div className="skeleton" style={{ height: 130 }} />;
  const { report, prices } = dash.data;
  const s = report.summary;
  // Variation sur 24 h
  let change24 = Dec.ZERO;
  for (const p of report.positions) {
    const ch = prices.get(p.asset)?.change24h;
    if (ch && p.quantity.isPos() && p.currentValue?.isPos()) change24 = change24.add(p.currentValue.mul(ch).div(Dec.from(100).add(ch)));
  }
  const g = dash.data.global;
  const realOut = g.fiatOut; // euros réellement récupérés (ventes en €)
  const versed = manual?.total ?? g.versed;
  const value = manual ? g.value.add(manual.cash) : g.value;
  const gain = manual ? value.sub(versed) : g.result;
  const ratio = manual ? (versed.isPos() ? gain.div(versed) : null) : g.resultPct;
  return (
    <div className="dash-kpis">
      <section className="panel hero" aria-label={tr("Valeur du portefeuille")}>
        <div className="muted tile-head" title={exch > 0 ? tr("Adresses et comptes d'exchange") : undefined}>{tr("Valeur aujourd'hui")}</div>
        <div className="hero-value">{money(value, currency)}</div>
        {manual?.cash.isPos() && <div className="tile-help faint">{tr("Dont {0} disponibles sur les plateformes", money(manual.cash, currency))}</div>}
        {g.debt.isPos() && <div className="muted" style={{ fontSize: 12 }} title={g.debts.map((d) => `${qtyExact(d.quantity)} ${d.underlying}`).join(" · ")}>{tr("emprunts Aave déduits : −{0}", money(g.debt, currency))}</div>}
        {!change24.isZero() && <div className={tone(change24)} style={{ fontSize: 13 }}>{change24.isPos() ? "+" : ""}{money(change24, currency)}{tr(" sur 24 h")}</div>}
      </section>
      <section className="panel">
        <div className="muted tile-head">{tr("Tu as versé ")}<HowLink to="verse" label="?" /></div>
        <div className="big-number" title={manual?.replace ? tr("Mes versements") : tr("Euros sortis de ta banque pour acheter des cryptos{0}", realOut.isPos() ? tr(", moins {0} récupérés", money(realOut, currency)) : "")}>{money(versed, currency)}</div>
        {manual?.replace ? <div className="tile-help faint">{tr("Base de calcul · Mes versements")}</div> : <VersedDetail g={g} currency={currency} />}
        {manual && !manual.replace && <div className="tile-help faint">{tr("dont {0} saisis dans Mes versements", money(manual.added, currency))}{manual.added.mul("2").gt(manual.net) && manual.net.isPos() ? tr(" · déjà dans tes achats ? Vérifie ci-dessous") : ""}</div>}
        <ContributionsLink />
      </section>
      <section className="panel">
        <div className="muted tile-head">{tr("Ton résultat ")}<HowLink to="resultat" label="?" />{ratio && <span className={"chip kpi-chip " + tone(gain)}>{pct(ratio, { sign: true })}</span>}</div>
        <div className={"big-number " + tone(gain)} title={tr("{0} aujourd'hui − {1} versés", money(value, currency), money(versed, currency))}>{gain.isPos() ? "+" : ""}{money(gain, currency)}</div>
        {manual && <div className="tile-help faint">{tr(manual.replace ? "Avec les achats nets · {0}" : "Sans tes versements saisis · {0}", money(g.result, currency, { sign: true }))}</div>}
        <ResultSplit gain={g.result} />
      </section>
      <StakingTile />
    </div>
  );
}

/** Courbe de la valeur et de l'argent versé, sur tout l'historique (glisser pour zoomer). */
export function DashEvolution() {
  const { app, currency } = useApp();
  // tout l'historique, depuis la première transaction ; une période se choisit en glissant sur la courbe
  const hist = useData(() => app.dashboardHistory(), ["ALL"], { heavy: true });
  useEffect(() => {
    let alive = true;
    // affichage immédiat avec les prix déjà connus ; les prix manquants arrivent en arrière-plan
    // la courbe se complète au fur et à mesure (au plus toutes les 4 s), pas seulement à la fin
    let last = Date.now();
    const onProgress = () => { if (alive && Date.now() - last > 4000) { last = Date.now(); hist.reload(); } };
    void app.history("ALL", { fetchMissing: true, onProgress }).catch(orRecord("Dashboard.tsx:37", null)).finally(() => { if (alive) hist.reload(); });
    return () => { alive = false; };
  }, []);
  const allPts = hist.data?.points ?? [];
  const period = usePeriodWindow(allPts.map((p) => p.timestamp), "dashboard");
  const pts = allPts.slice(period.a, period.b + 1);
  const rateAt = useUnitRates(pts.map((p) => p.timestamp), currency);
  const labels = pts.map((p) => date(p.timestamp));
  const investedLabel = hist.data?.replace ? tr("Mes versements cumulés") : tr("Argent versé");
  return (
    <section className="panel dash-chart" aria-label={tr("Évolution")}>
      <div className="panel-title">
        <span title={tr("Clique et glisse sur le graphique pour zoomer")}>{tr("Évolution")}{period.zoomed ? <small> · {labels[0]} → {labels[labels.length - 1]}</small> : null}</span>
        {period.chips}
      </div>
      <LineChart
        height={260}
        loading={hist.loading || !hist.data}
        labels={labels}
        format={(n) => formatUnit(n, currency)}
        onSelect={period.zoom}
        times={pts.map((p) => Date.parse(p.timestamp))}
        series={[
          // chaque point converti au cours de sa propre date (€ → $ / ₿)
          { name: tr("Valeur"), color: "var(--accent)", area: true, values: pts.map((p, i) => p.value === null ? null : p.value.toNumber() * rateAt(i)) },
          { name: investedLabel, step: hist.data?.manual, color: "var(--faint)", dashed: true, values: cumulativeInUnit(pts.map((p) => p.netInvested.toNumber()), rateAt) },
        ]}
      />
      <div className="legend" style={{ marginTop: 8 }}>
        <span><span className="swatch-line" style={{ background: "var(--accent)" }} />{tr("Valeur")}</span>
        <span><span className="swatch-line" style={{ background: "var(--faint)" }} />{investedLabel}</span>
        <HowLink to="courbe" />
      </div>
    </section>
  );
}

/** Répartition du portefeuille. */
export function DashAllocation() {
  const { app } = useApp();
  const dash = useData(() => app.dashboard());
  if (!dash.data) return <div className="skeleton" style={{ height: 200 }} />;
  // PC (pleine largeur) : anneau et liste côte à côte, comme avant ; téléphone : l'un sous l'autre
  return <AllocationPanel dash={dash.data} compact={typeof matchMedia !== "undefined" && matchMedia("(max-width: 760px)").matches} />;
}

/** Revenus de staking, version épurée : ce mois-ci en euros, les tokens reçus, 6 mois en barres. */
function StakingTile() {
  const { app } = useApp();
  const inc = useData(() => app.stakingIncome());
  const d = inc.data;
  // tokens GAGNÉS depuis le 1er, réclamés ou non (lecture de la chaîne), et non les claims reçus
  const toks = d?.earnedThisMonth ?? [];
  const lsts = d?.lstThisMonth ?? [];
  const pending = (d?.pendingByAsset ?? []).filter((p) => p.quantity.isPos());
  return (
    <section className="panel stk-tile" style={{ cursor: "pointer" }} onClick={() => document.querySelector('[data-rid="rewards"]')?.scrollIntoView({ behavior: "smooth", block: "start" })} title={tr("Rewards reçus ce mois-ci — détail par mois plus bas")}>
      <div className="muted tile-head" title={tr("Tokens gagnés en staking du 1er du mois à maintenant, lus sur la chaîne (versés depuis le 1er et à réclamer).")}>{tr("Gagnés ce mois-ci")}</div>
      {/* tous les tokens à la même police, la même taille ; trop nombreux : la liste défile dans la case */}
      {!d ? <div className="skeleton" style={{ height: 60 }} /> : !toks.length && !lsts.length && !pending.length ? (
        <div className="stk-list"><div className="stk-row faint"><span>{tr("Aucun reward ce mois-ci")}</span></div></div>
      ) : (
        <div className="stk-list" onClick={(e) => e.stopPropagation()}>
          {toks.map((t) => <div key={t.symbol} className="stk-row" title={tr("Lu sur la chaîne, du 1er du mois à maintenant")}><span>{t.symbol}</span><span className="staking">+{qty(t.quantity)}</span></div>)}
          {(d?.lstThisMonth ?? []).map((t) => <div key={"l" + t.asset} className="stk-row" title={tr("Staking liquide : aucun {0} n'est versé, c'est sa valeur qui grandit. Ce mois-ci, tes {1} valent {2} {3} de plus (taux lu sur le contrat).", t.symbol, t.symbol, qtyExact(t.quantity), t.underlyingSymbol)}><span>{t.symbol}</span><span className="staking">+{qtyExact(t.quantity)} {t.underlyingSymbol}</span></div>)}
          {pending.length > 0 && <div className="stk-sub">{tr("À réclamer maintenant")}</div>}
          {pending.map((p) => <div key={"p" + p.symbol} className="stk-row" title={tr("Gagnés, pas encore versés")}><span>{p.symbol}</span><span>{qtyExact(p.quantity)}</span></div>)}
        </div>
      )}
    </section>
  );
}

function ResultSplit({ gain }: { gain: Dec }) {
  const { app, currency } = useApp();
  const { navigate } = useApp();
  const x = useData(() => app.resultSplit());
  const [open, setOpen] = useState(false);
  const ob = useData(() => app.openingBalances());
  const st = useData(() => app.settings());
  // capital d'avant le suivi pas encore renseigné : le résultat peut être faussé, on le dit
  const needCapital = (ob.data ?? []).length > 0 && !st.data?.historical_capital;
  if (!x.data) return null;
  const rest = gain.sub(x.data.current).sub(x.data.perps);
  const parts = [
    { label: tr("Tokens détenus"), v: x.data.current, hint: tr("Valeur d'aujourd'hui − prix de revient des tokens que tu détiens") },
    ...(x.data.perps.isZero() ? [] : [{ label: tr("Futures et perpétuels"), v: x.data.perps, hint: tr("Trading à levier (Binance, Bybit, dYdX, Hyperliquid…) : résultat des positions fermées, frais et financement. Rangé à part de tes cryptos.") }]),
    ...(rest.isZero() ? [] : [{ label: tr("Ventes et frais"), v: rest, hint: tr("Gains ou pertes réalisés en vendant, et frais payés") }]),
  ];
  return (
    <div className="result-split">
      {parts.map((p) => (
        <div key={p.label} className="split-line" title={p.hint}><span>{tr(p.label)}</span><span className={tone(p.v)}>{p.v.isPos() ? "+" : ""}{money(p.v, currency)}</span></div>
      ))}
      <div className="tile-help faint">
        <button className="link-btn" onClick={() => setOpen(true)}>{tr("Détail par token ▸")}</button>
        {needCapital && <> · <button className="link-btn warn" onClick={() => navigate("settings")}>{tr("capital d'avant le suivi à renseigner")}</button></>}
      </div>
      {open && <Modal title={tr("D'où vient ton résultat")} onClose={() => setOpen(false)}><ResultBreakdown /></Modal>}
    </div>
  );
}


