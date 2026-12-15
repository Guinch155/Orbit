import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Dec } from "../../core/decimal/decimal";
import { useDust } from "../dust";
import { useApp, useData } from "../context";
import { tipAt, usePeriodWindow, Modal } from "../components";
import { money, qty, qtyExact, tone } from "../format";
import { tr, locale } from "../i18n";
import { setUiPref, useUiPref } from "../ui-prefs";

/**
 * Widget de l'accueil : les rewards par mois, en barres, et rien d'autre. Un appui (clic) sur une
 * barre ouvre le détail du mois ; glisser sur les barres choisit une période.
 */
export function RewardsChart() {
  const { app, currency } = useApp();
  const d = useData(() => app.stakingIncome());
  const st = useData(() => app.settings());
  const [month, setMonth] = useState<string | null>(null);
  // « gagnés » (par défaut) : chaque claim réparti sur les mois où il s'est accumulé ;
  // « reçus » : au jour où ils arrivent dans le wallet (la date qui compte pour les impôts)
  const view = useUiPref("rewards_view", st.data?.rewards_view) === "received" ? "received" : "earned";
  if (!d.data) return <div className="skeleton" style={{ height: 200 }} />;
  const x = d.data;
  if (!x.count && !x.pendingByAsset.length) return null;
  const series = view === "earned" ? x.seriesEarned : x.series;
  const tokens = view === "earned" ? x.monthTokensEarned : x.monthTokens;
  const v = month ? series.find((m) => m.month === month)?.value ?? Dec.ZERO : Dec.ZERO;
  const toks = month ? tokens?.get(month) ?? [] : [];
  const year = month?.slice(0, 4) ?? "";
  const yearValue = series.filter((m) => m.month.startsWith(year)).reduce((a, m) => a.add(m.value), Dec.ZERO);
  return (
    <section className="panel" aria-label={tr("Rewards par mois")}>
      <h2 className="panel-title">{tr("Rewards par mois ")}<small>{tr("appuie sur une barre pour le détail")}</small>
        <span className="seg seg-sm" role="group" aria-label={tr("Mode de calcul")} style={{ marginLeft: "auto" }}>
          <button type="button" aria-pressed={view === "earned"} className={view === "earned" ? "on" : ""} title={tr("Chaque reward compté dans les mois où il a été gagné (même s'il a été réclamé plus tard)")} onClick={() => void setUiPref(app, "rewards_view", "earned")}>{tr("Gagnés")}</button>
          <button type="button" aria-pressed={view === "received"} className={view === "received" ? "on" : ""} title={tr("Chaque reward compté le jour où il est arrivé dans ton wallet (claim) : la date retenue pour les impôts")} onClick={() => void setUiPref(app, "rewards_view", "received")}>{tr("Reçus")}</button>
        </span>
      </h2>
      <MonthBars id="mbars-home" series={series} currency={currency} tokens={tokens} onPick={setMonth} />
      <p className="faint" style={{ fontSize: 12, margin: "6px 0 0" }}>{view === "earned"
        ? tr("Gagnés : un claim qui ramasse plusieurs semaines (ou le claim automatique lors d'une délégation) est réparti sur les jours où il s'est accumulé. Valeur au cours du jour de réception : elle suit aussi le prix du token.")
        : tr("Reçus : chaque reward au jour où il est arrivé dans ton wallet, à sa valeur ce jour-là, même si tu l'as échangé depuis. C'est la date retenue pour les impôts.")}</p>
      {month && (
        <Modal title={new Date(month + "-15").toLocaleDateString(locale(), { month: "long", year: "numeric" })} onClose={() => setMonth(null)}>
          <div className="big-number staking">+{money(v, currency)}</div>
          <p className="faint" style={{ fontSize: 12, margin: "2px 0 12px" }}>{view === "earned" ? tr("gagnés ce mois-ci · valeur au cours du jour de réception") : tr("reçus ce mois-ci · valeur le jour de la réception")}</p>
          {toks.length ? (
            <div className="kv-list">
              {toks.map((t) => <div key={t.symbol} className="split-line"><span>{t.symbol}</span><strong className="staking">+{view === "earned" ? qty(t.quantity) : qtyExact(t.quantity)}</strong></div>)}
            </div>
          ) : <p className="muted">{tr("Aucun reward ce mois-là.")}</p>}
          <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>{tr("Année ")}{year} : {money(yearValue, currency)}</p>
          <CoverageNote />
        </Modal>
      )}
    </section>
  );
}

/** Widget de l'accueil : tout le détail du calcul et les réglages (replié). */
export function PerfDetails() {
  const { app } = useApp();
  const ob = useData(() => app.openingBalances());
  const settings = useData(() => app.settings());
  // capital d'avant le suivi pas encore renseigné : le résultat peut être faussé, on le dit
  const needCapital = (ob.data ?? []).length > 0 && !settings.data?.historical_capital;
  // contenu calculé seulement une fois ouvert : l'accueil s'affiche sans attendre ces calculs lourds
  const [opened, setOpened] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const moreRef = useRef<HTMLDetailsElement>(null);
  const fold = () => { const d = moreRef.current; if (!d) return; d.open = false; d.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  return (
    <>
      {needCapital && (
        <p className="notice warn" style={{ marginBottom: 12 }}>{tr("Tes soldes de départ (tableur) n'ont pas de « capital réellement versé » : ton résultat peut être faux. Renseigne-le dans « Détails et réglages ».")}</p>
      )}
      <details ref={moreRef} className="panel perf-more" onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; setIsOpen(o); if (o) setOpened(true); }}>
        <summary className="panel-title fold-summary">
          <span>{tr("Détails et réglages ")}<small>{tr("sources de tes euros, calcul complet, chaque reward…")}</small></span>
          <span className="fold-hint" aria-hidden="true">{isOpen ? tr("Réduire ▴") : tr("Ouvrir ▾")}</span>
        </summary>
        {opened && <div style={{ marginTop: 14 }}>
          <ResultBreakdown />
          <div style={{ height: 16 }} />
          <VersedSources />
          <CapitalBefore />
          <ResetUndo />
          <div className="fold-foot"><button type="button" className="btn btn-sm" onClick={fold}>{tr("Réduire ▴")}</button></div>
        </div>}
      </details>
    </>
  );
}

/** Capital réellement versé avant le suivi (soldes d'ouverture d'un tableur). */
function CapitalBefore() {
  const { app, currency, toast } = useApp();
  const ob = useData(() => app.openingBalances());
  const settings = useData(() => app.settings());
  const [capital, setCapital] = useState("");
  useEffect(() => setCapital(settings.data?.historical_capital ? settings.data.historical_capital.replace(".", ",") : ""), [settings.data?.historical_capital]);
  const saveCapital = async (v: string | null) => {
    const n = v === null ? null : Dec.tryFrom(v.replace(/\s/g, "").replace(",", "."));
    if (v !== null && (!n || n.isNeg())) return toast(tr("Montant invalide"), true);
    await app.setHistoricalCapital(n ? n.toString() : null);
    toast(n ? tr("Capital versé enregistré") : tr("Capital versé réinitialisé"));
  };
  if (!(ob.data ?? []).length) return null;
  return (
    <section className="panel" style={{ marginBottom: 16, borderColor: settings.data?.historical_capital ? undefined : "var(--warn)" }}>
      <h2 className="panel-title">{tr("Capital réellement versé avant le suivi")}</h2>
      <p className="muted" style={{ marginTop: 0 }}>{tr("Tes soldes d'ouverture ont coûté ")}<strong style={{ color: "var(--text)" }}>{money(Dec.sum((ob.data ?? []).map((t) => Dec.from(t.costBasisOverride ?? "0"))), currency)}</strong>{tr(" d'après tes prix de revient. Si une partie a été achetée avec des plus-values réinjectées, indique ici combien d'euros sont ")}<strong style={{ color: "var(--text)" }}>{tr("réellement sortis de ta banque")}</strong>{tr(" au total.")}</p>
      <div className="btn-row">
        <input className="input" style={{ maxWidth: 200 }} inputMode="decimal" placeholder={tr("ex. 25 000")} value={capital} onChange={(e) => setCapital(e.target.value)} aria-label={tr("Capital versé en euros")} />
        <span className="muted">€</span>
        <button className="btn btn-primary" onClick={() => saveCapital(capital)} disabled={!capital.trim()}>{tr("Enregistrer")}</button>
        {settings.data?.historical_capital && <button className="btn btn-ghost" onClick={() => saveCapital(null)}>{tr("Réinitialiser")}</button>}
      </div>
    </section>
  );
}


/**
 * Revenus mois par mois : une barre par mois, son initiale dessous, l'année sous janvier,
 * le mois en cours mis en avant ; au survol, le mois et le montant.
 */
function MonthBars({ series: all, currency, tokens, id = "mbars", onPick }: { series: { month: string; value: Dec }[]; currency: string; tokens?: Map<string, { symbol: string; quantity: Dec }[]>; id?: string; onPick?: (month: string) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  // période affichée : 1A · 5A · Tout, ou glisser pour zoomer (comme les courbes) ; au-delà de 6 ans, 5 dernières années par défaut
  const period = usePeriodWindow(all.map((m) => m.month + "-15"), id, 365);
  const series = all.slice(period.a, period.b + 1);
  const max = Math.max(1, ...series.map((m) => m.value.toNumber()));
  const cur = all.length - 1 - period.a;
  const h = hover !== null ? series[hover] : null;
  const at = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(series.length - 1, Math.floor(((e.clientX - r.left) / r.width) * series.length)));
  };
  // survol (souris) ou doigt qui glisse (téléphone) : le mois sous le pointeur, partout sur le graphique
  // au doigt, avec un détail par mois (onPick) : pas d'infobulle, l'appui ouvre le détail
  const pick = (e: React.PointerEvent<HTMLDivElement>) => { if (!onPick || e.pointerType === "mouse") setHover(at(e)); };
  const dense = series.length > 30;
  // total de l'année du mois survolé : « combien j'ai gagné en 2022 »
  const yearOf = (m: string) => m.slice(0, 4);
  const yearTotal = (y: string) => all.filter((m) => yearOf(m.month) === y).reduce((acc, m) => acc.add(m.value), Dec.ZERO);
  const yearTokens = (y: string) => {
    const t = new Map<string, Dec>();
    for (const [m, list] of tokens ?? []) if (yearOf(m) === y) for (const x of list) t.set(x.symbol, (t.get(x.symbol) ?? Dec.ZERO).add(x.quantity));
    return [...t].sort((p, q) => q[1].cmp(p[1]));
  };
  const lo = dragFrom !== null && hover !== null ? Math.min(dragFrom, hover) : null, hi = dragFrom !== null && hover !== null ? Math.max(dragFrom, hover) : null;
  return (
    <div className={`mbars${dense ? " dense" : ""}`} onPointerLeave={() => { setHover(null); setDragFrom(null); }}>
      {period.chips && <div className="mbars-head" title={tr("Clique et glisse sur les barres pour zoomer")}>{period.zoomed && series.length ? <small className="faint">{series[0]!.month} → {series[series.length - 1]!.month}</small> : <span />}{period.chips}</div>}
      <div className="mbars-plot" role="img" aria-label={tr("Revenus par mois")} onPointerMove={pick}
        onPointerDown={(e) => {
          pick(e);
          if (!period.chips) return;
          // souris ET doigt : glisser sur les barres choisit la période (au doigt, un glissement
          // vertical fait toujours défiler la page : « touch-action: pan-y »)
          setDragFrom(at(e));
          if (e.pointerType !== "mouse") e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerCancel={() => setDragFrom(null)}
        onPointerUp={(e) => {
          const i = at(e);
          if (dragFrom !== null && Math.abs(i - dragFrom) >= 1) period.zoom(Math.min(i, dragFrom), Math.max(i, dragFrom));
          else if (onPick && series[i]) { setHover(null); onPick(series[i]!.month); } // simple appui : détail du mois
          setDragFrom(null);
        }}
        style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))`, cursor: period.chips ? "crosshair" : undefined }}>
        {series.map((m, i) => {
          const jan = m.month.slice(5) === "01";
          return (
            <div key={m.month} className={`mbar${i === cur ? " cur" : ""}${hover === i ? " on" : ""}${jan && i > 0 ? " jan" : ""}${lo !== null && i >= lo && i <= hi! ? " sel" : ""}`}>
              <div className="mbar-fill" style={{ height: `${m.value.isPos() ? Math.max(3, (m.value.toNumber() / max) * 100) : 0}%` }} />
            </div>
          );
        })}
        {h && hover !== null && (
          <div className="mbar-tip" style={tipAt((hover + 0.5) / series.length)}>
            <span>{new Date(h.month + "-15").toLocaleDateString(locale(), { month: "long", year: "numeric" })}</span>
            {(() => {
              const tk = tokens?.get(h.month) ?? [];
              if (!tk.length) return <strong>{money(h.value, currency)}</strong>;
              return <>
                {tk.slice(0, 6).map((t) => <strong key={t.symbol}>+{qtyExact(t.quantity)} {t.symbol}</strong>)}
                {tk.length > 6 && <small className="faint">+ {tk.length - 6}{tr(" autre(s)")}</small>}
                <small className="faint">{money(h.value, currency)}</small>
              </>;
            })()}
            {(() => {
              const y = yearOf(h.month), yt = yearTokens(y);
              return <span className="mbar-year">{tr("Année ")}{y} : {yt.length ? yt.slice(0, 3).map(([s, q]) => `+${qtyExact(q)} ${s}`).join(" · ") + (yt.length > 3 ? " …" : "") + " · " : ""}{money(yearTotal(y), currency)}</span>;
            })()}
          </div>
        )}
      </div>
      <div className="mbars-axis" style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
        {series.map((m, i) => {
          const mo = Number(m.month.slice(5));
          return (
            <span key={m.month} className={i === cur ? "cur" : undefined}>
              <span className="mbar-m">{"JFMAMJJASOND"[mo - 1]}</span>
              {mo === 1 || i === 0 ? <span className="mbar-y">{m.month.slice(0, 4)}</span> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}


/**
 * Ancienne « remise à zéro sur les dépôts Binance » : l'outil n'est plus proposé (il doublait
 * « Euros versés depuis ta banque »), mais si elle a été faite, on peut toujours l'annuler.
 */
function ResetUndo() {
  const { app, toast } = useApp();
  const s = useData(() => app.settings());
  if (!s.data?.reset_backup) return null;
  return (
    <p className="muted" style={{ fontSize: 13 }}>{tr("Ton capital versé a été remis à zéro sur tes dépôts Binance.")}{" "}
      <button className="btn btn-sm btn-ghost" onClick={async () => { const n = await app.undoReset(); toast(tr("{0} élément(s) restauré(s)", n)); s.reload(); }}>{tr("Annuler la remise à zéro")}</button>
    </p>
  );
}

/** Tous les euros sortis de ta banque, source par source (Binance, SwissBorg, cartes…). */
function VersedSources() {
  const { app, navigate } = useApp();
  const d = useData(() => app.dashboard());
  if (!d.data) return null;
  const g = d.data.global;
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h2 className="panel-title">{tr("Euros versés depuis ta banque ")}<small>{money(g.versed, "EUR")}</small></h2>
      <dl className="kv kv-amounts">
        {g.bySource.map((x) => (
          <><dt key={x.label}>{tr(x.label)} <span className="muted">· {x.count}{tr(" opération")}{x.count > 1 ? "s" : ""}</span></dt><dd>{money(x.bought.sub(x.sold), "EUR")}</dd></>
        ))}
        {g.fiatOut.isPos() && (<><dt>{tr("Récupérés par des ventes en euros")}</dt><dd className="loss">−{money(g.fiatOut, "EUR")}</dd></>)}
      </dl>
      {g.otherCurrency.map((o) => <p key={o.currency} className="loss" style={{ fontSize: 13 }}>{o.count}{tr(" achat(s) en ")}{o.currency}{tr(" non comptés (seuls les euros comptent).")}</p>)}
      <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>{tr("Un autre exchange, un achat par carte (MoonPay, Transak…) ? Son relevé s'ajoute à ce total :")}{" "}
        <a href="#/import" onClick={(e) => { e.preventDefault(); navigate("import"); }}>{tr("importer un relevé")}</a>.
      </p>
    </section>
  );
}

/**
 * « D'où vient ton résultat » : chaque ligne s'ouvre sur son détail.
 * Le total est toujours exactement « Ton résultat » (valeur de tes adresses − versé).
 */
function ResultBreakdown() {
  const { app, currency } = useApp();
  const dust = useDust();
  const dash = useData(() => app.dashboard());
  const perp = useData(() => app.perpSummary());
  const txs = useData(() => app.activeTransactions());
  const [open, setOpen] = useState<string | null>(null);
  if (!dash.data || !txs.data) return null;
  const D = dash.data, R = D.report, g = D.global;
  const sym = (a: string) => D.symbols.get(a) ?? a.toUpperCase();
  // trading de perpétuels : USDC gagnés/perdus × cours de l'USDC du jour (stable, fidèle à la plateforme)
  const perpTotal = perp.data?.eur ?? Dec.ZERO;
  // les tokens sans origine connue (comptés à 0 €) font partie de l'évolution des prix
  // tout ce qui n'est pas du trading : prix, swaps, frais, rewards, airdrops
  const rest = g.result.sub(perpTotal);
  const kv = (items: [string, Dec][], note?: string) => (
    <div style={{ margin: "4px 0 10px 14px" }}>
      <dl className="kv kv-amounts" style={{ maxWidth: 560, fontSize: 13 }}>
        {items.map(([k, v]) => <Fragment key={k}><dt>{tr(k)}</dt><dd className={tone(v)}>{money(v, currency, { sign: true })}</dd></Fragment>)}
      </dl>
      {note && <p className="faint" style={{ fontSize: 12, margin: "4px 0 0" }}>{note}</p>}
    </div>
  );
  const lines: { id: string; label: string; v: Dec; cls?: string; show: boolean; hint: string; body: () => ReactNode }[] = [
    {
      id: "prix", label: tr("Tes cryptos"), v: rest, show: true,
      hint: tr("Ce que tes cryptos t'ont fait gagner ou perdre : évolution des prix, swaps, frais, rewards de staking et airdrops compris."),
      body: () => {
        // TOUS les tokens (gagnants et perdants), avec leur résultat complet :
        // encaissé (échanges, ventes) + en cours − frais. Puis le reste, pour que
        // le détail tombe exactement sur le total de la ligne.
        const all = R.positions.filter((p) => !p.totalPnl?.isZero() && p.totalPnl);
        const big = all.filter((p) => !dust.isDust(p.totalPnl!)).sort((a, b) => a.totalPnl!.cmp(b.totalPnl!));
        const small = Dec.sum(all.filter((p) => dust.isDust(p.totalPnl!)).map((p) => p.totalPnl!));
        const shown = Dec.sum(big.map((p) => p.totalPnl!)).add(small);
        const items: [string, Dec][] = big.map((p) => {
          const real = p.realizedPnl ?? Dec.ZERO;
          const cost = p.quantity.gt("0.000001") && p.averageCost && p.price ? ` · revient ${money(p.averageCost, currency, { precise: true })} → ${money(p.price, currency, { precise: true })}` : p.quantity.gt("0.000001") ? "" : tr(" · plus détenu");
          return [`${sym(p.asset)}${cost}${real.abs().gte("0.5") ? tr(" · dont encaissé {0}", money(real, currency, { sign: true })) : ""}`, p.totalPnl!];
        });
        if (!small.isZero()) items.push([tr("Petits montants ({0} tokens)", all.length - big.length), small]);
        const gap = rest.sub(shown);
        if (gap.abs().gte("0.01")) items.push([tr("Écarts d'historique (tokens reçus ou sortis sans trace complète)"), gap]);
        return kv(items, tr("Résultat complet par token : ce qui est déjà encaissé lors d'échanges ou de ventes, plus le gain ou la perte en cours, moins les frais. La dernière ligne regroupe ce que l'historique ne permet pas d'attribuer à un token (rewards estimés, tokens arrivés ou partis sans trace) : avec elle, le détail est exactement égal au total."));
      },
    },
    {
      id: "perps", label: tr("Trading de contrats perpétuels"), v: perpTotal, show: !perpTotal.isZero(),
      hint: tr("Positions, frais et financement : gain ou perte réellement encaissé."),
      body: () => kv((perp.data?.byPlatform ?? []).map((p) => [`${p.platform} · ${p.usdc.isNeg() ? "−" : "+"}${qty(p.usdc.abs())} USDC`, p.eur] as [string, Dec]), tr("Positions, frais et financement, tels que calculés par chaque plateforme (en USDC), convertis au cours de l'USDC du jour de chaque résultat. Produits dérivés : déclarés à part, pas dans l'annexe 2086.")),
    },
  ];
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <h2 className="panel-title">{tr("D'où vient ton résultat ")}<small>{tr("clique sur une ligne pour le détail")}</small></h2>
      <div style={{ maxWidth: 680 }}>
        {lines.filter((l) => l.show).map((l) => (
          <div key={l.id}>
            <button className="breakdown-line" onClick={() => setOpen(open === l.id ? null : l.id)} aria-expanded={open === l.id} title={l.hint}>
              <span>{tr(l.label)} <span className="faint">{open === l.id ? "▴" : "▾"}</span></span>
              <span className={l.cls ?? tone(l.v)}>{money(l.v, currency, { sign: true })}</span>
            </button>
            {open === l.id && l.body()}
          </div>
        ))}
        <div className="breakdown-line total"><span>{tr("Ton résultat")}</span><span className={tone(g.result)}>{money(g.result, currency, { sign: true })}</span></div>
      </div>
    </section>
  );
}


/** Années dont l'historique est incomplet : rewards anciens estimés, non datés. */
function CoverageNote() {
  const { app, currency } = useApp();
  const x = useData(() => app.stakingLive());
  if (!x.data?.coverage.length) return null;
  return (
    <div className="coverage-note">
      <strong>{tr("Historique incomplet : ces totaux sont un minimum.")}</strong>
      {x.data.coverage.map((c) => (
        <div key={c.wallet}>
          {c.wallet}{tr(" : historique visible depuis le ")}{c.firstVisible ? new Date(c.firstVisible).toLocaleDateString(locale()) : "?"} · {c.estimated.map((e) => `≈ ${qty(e.quantity)} ${e.symbol}${e.value ? tr(" ({0} au cours actuel)", money(e.value, currency)) : ""}`).join(", ")}{tr(" de rewards plus anciens, estimés d'après tes soldes mais ")}<strong>{tr("non datés")}</strong>{tr(" : ils ne figurent dans aucun mois ni aucune année.")}</div>
      ))}
      <div className="faint">{tr("Pour les retrouver avec leur vraie date et leur vraie valeur : relecture complète de l'adresse (synchro) ou export d'historique de l'adresse (Transactions → Importer un relevé).")}</div>
    </div>
  );
}
