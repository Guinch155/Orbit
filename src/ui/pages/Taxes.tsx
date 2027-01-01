import { yearOf, monthKey } from "../../core/dates";
import { useEffect, useState, type ReactNode } from "react";
import { IN_APP, lastSavedPath, saveFile } from "../save-file";
import { Dec } from "../../core/decimal/decimal";
import { type Platform3916 } from "../../core/tax/platforms";
import { refreshPlatforms, refreshTaxRates } from "../../services/platform-update";
import { getFetch } from "../update-check";
import { TAX_ESTIMATE_LABELS, type TaxAccount } from "../../core/tax/operations";
import { parseTaxPortfolioValue } from "../../core/tax/france";
import { useApp, useData } from "../context";
import { Icon, PageSkeleton, Spinner } from "../components";
import { SUPPORT_TELEGRAM } from "../tip";
import { Orbits } from "./Atelier";
import { HowLink } from "./Methode";
import { money, date, qty, formatUnit } from "../format";
import { openExternal } from "../open-external";
import { tr, lang, displayNumber, locale } from "../i18n";
import { DeclarationGuide } from "../tax-guide";
import { AccountSheet } from "../account-sheet";
import { ReviewWizard } from "../tax-fixes";
import { SaleSimulator } from "../tax-sim";

/** Pages officielles (vérifiées) */
const fiscalDate = (iso: string) => new Date(iso).toLocaleDateString(locale(), { timeZone: "Europe/Paris" });
const LINKS = {
  faq: "https://www.impots.gouv.fr/particulier/questions/comment-declarer-les-plus-ou-moins-values-sur-cessions-dactifs-numeriques",
  form2086: "https://www.service-public.gouv.fr/particuliers/vosdroits/R70452",
};

/** « ? » jamais seul au début d'une ligne. */
const nb = (s: string) => s.replace(/ ([?!:;»])/g, "\u00a0$1");

/** Année fiscale proposée par défaut selon la date du jour. */
function defaultYear(now = new Date()) {
  // janvier → juin : saison de déclaration des revenus de l'année précédente
  return Number(monthKey(now).slice(5)) <= 6 ? yearOf(now) - 1 : yearOf(now);
}

/** Étape du calendrier fiscal pour les revenus de `year`. */
function phase(year: number, now = new Date()): { step: 0 | 1 | 2 | 3; label: string } {
  const y = yearOf(now);
  const m = Number(monthKey(now).slice(5)) - 1; // 0 = janvier
  if (y <= year) return { step: 0, label: tr("Rien à faire pour l'instant : tu déclareras au printemps {0}.", year + 1) };
  if (y === year + 1 && m < 3) return { step: 1, label: tr("La déclaration ouvre en général en avril {0}.", year + 1) };
  if (y === year + 1 && m < 6) return { step: 2, label: tr("C'est le moment de déclarer (date limite entre fin mai et début juin, selon ton département).") };
  return { step: 3, label: tr("Déclaration passée. Un oubli ? La correction en ligne ouvre en général d'août à décembre {0}.", year + 1) };
}

/** Fiscalité : un onglet par pays calculé (la France aujourd'hui), et un pour les autres. Le dernier choisi est retenu. */
export function Taxes({ settings }: { /** déjà lus par App : les relire ici retardait la page */ settings: Record<string, string | undefined> | null }) {
  const { app } = useApp();
  const [picked, setPicked] = useState<"fr" | "other" | null>(null);
  if (!settings) return <PageSkeleton label={tr("Calcul de ta situation fiscale…")} />;
  const tab = picked ?? (settings.tax_country === "other" ? "other" : "fr");
  const pick = (t: "fr" | "other") => { setPicked(t); void app.setSetting("tax_country", t); };
  const tabs = (
    <div className="sheets tax-tabs no-print" role="tablist" aria-label={tr("Pays de déclaration")}>
      <button type="button" role="tab" className="sheet-tab" aria-selected={tab === "fr"} onClick={() => pick("fr")}>{tr("France")}</button>
      <button type="button" role="tab" className="sheet-tab" aria-selected={tab === "other"} onClick={() => pick("other")}>{tr("Autres pays")} <span className="soon">{tr("à venir")}</span></button>
    </div>
  );
  return tab === "fr" ? <FranceTaxes tabs={tabs} /> : <OtherCountries tabs={tabs} />;
}

/** Aucun calcul ici, et aucun chiffre français : seulement ce qui vaut dans tous les pays. */
function OtherCountries({ tabs }: { tabs: ReactNode }) {
  const { app, toast, navigate } = useApp();
  const csv = async () => {
    try { const ok = await saveFile(new Blob([await app.exportCsv(undefined, lang(), true)], { type: "text/csv" }), tr("Orbit-{0}-{1}.csv", "transactions", new Date().toISOString().slice(0, 10))); if (ok) toast(tr("Export CSV enregistré")); } catch (e) { toast((e as Error).message, true); }
  };
  return (
    <div className="page tax-page">
      <div className="page-head"><h1 className="page-title">{tr("Fiscalité")}</h1></div>
      {tabs}
      <div className="tax-other">
        <section className="ws-hero"><Orbits /><div><h2>{nb(tr("Hors de France ?"))}</h2><p>{tr("Ton impôt n'est pas encore calculé. Les montants de l'onglet France ne valent pas pour toi.")}</p></div></section>
        <section className="ws-ask">
          <div><h2>{tr("Donne tes opérations à ton comptable")}</h2><p>{tr("Achats, ventes, échanges, rewards et transferts, dans un fichier CSV.")}</p></div>
          <button className="btn" onClick={() => void csv()}><Icon name="download" size={18} />{tr("Télécharger")}</button>
        </section>
        <section className="ws-ask">
          <div><h2>{nb(tr("Quel pays te manque ?"))}</h2><p>{tr("Dis-le-moi sur Telegram. Pour un calcul exact, il me faut quelqu'un qui le compare à sa vraie déclaration.")}</p></div>
          <button className="btn btn-primary" onClick={() => void openExternal(`https://t.me/${SUPPORT_TELEGRAM}`)}><Icon name="send" size={18} />{tr("Proposer mon pays")}</button>
        </section>
        <button className="linklike" onClick={() => navigate("atelier")}>{tr("Voir ce qui arrive dans Orbit")}</button>
      </div>
    </div>
  );
}

function FranceTaxes({ tabs }: { tabs: ReactNode }) {
  const { app, toast, navigate, demo } = useApp();
  // La fiscalité française se déclare en euros, quelle que soit l'unité d'affichage
  const currency = "EUR";
  const [year, setYear] = useState(defaultYear());
  const [guide, setGuide] = useState(false);
  const [more, setMore] = useState(false);
  const r = useData(() => app.taxReport(year, { fetchMissing: true }), [year]);
  const s = useData(() => app.settings());
  // tranche d'impôt : demandée une fois, retenue ensuite
  const [picked, setPicked] = useState<number | null>(null);
  const tmi = picked ?? (Number(s.data?.tax_tmi ?? 30) || 0);
  const setTmi = (n: number) => { setPicked(n); void app.setSetting("tax_tmi", String(n)); };
  const txs = useData(() => app.transactions());
  // l'autre traitement des rewards, calculé à côté pour comparer (sans changer le réglage)
  const curMode = s.data?.tax_rewards_mode === "income" ? "income" : "zero";
  const other = useData(() => app.taxReport(year, { rewardsMode: curMode === "income" ? "zero" : "income" }), [year, curMode]);
  const missingCost = useData(() => app.missingCostRanked());
  // taux d'impôt et sociétés des plateformes : listes vérifiées, relues en ligne au plus une fois par jour
  useEffect(() => { if (!demo) void getFetch().then(async (f) => { await refreshTaxRates(app, f); await refreshPlatforms(app, f); }).catch(() => {}); }, [app, demo]);

  if (!r.data) return r.error ? <div className="page"><div className="notice error">{tr(r.error.message)}</div></div> : <PageSkeleton label={tr("Calcul de ta situation fiscale…")} />;
  const d = r.data;
  const ph = phase(year);
  // récompenses reçues sans traitement choisi : la question passe avant tout document ou montant à recopier
  const ask = d.income.choiceNeeded, ready = d.complete && !ask;
  const firstYear = Math.min(yearOf(new Date()), ...(txs.data ?? []).map((t) => yearOf(t.timestamp)), ...d.accountCandidates.filter(a => a.opened).map(a => Number(a.opened.slice(0,4))), year);
  const years = Array.from({ length: yearOf(new Date()) - firstYear + 1 }, (_, i) => yearOf(new Date()) - i);
  const ratePct = (x: Dec) => `${displayNumber(Number(x.mul(100).toFixed(1)))}\u00a0%`;
  const save = async (name: string, make: () => Promise<string>) => { try { download(name, await make(), "text/csv"); } catch (e) { toast(tr((e as Error).message), true); } };
  const bareme = d.bareme(tmi);
  const best = d.pfu.lte(bareme) ? "pfu" : "bareme";

  // ── La réponse : combien, et y a-t-il quelque chose à faire ────────────
  const gainTax = d.exempt || !d.net.isPos() ? Dec.ZERO : d.pfu;
  const total = gainTax.add(d.income.mode === "income" ? d.income.estimate(tmi) : Dec.ZERO);
  const review = (txs.data ?? []).filter((t) => t.status === "NEEDS_REVIEW" && yearOf(t.timestamp) <= year).length;
  const blocked = d.inputIssues.length + d.missingValuations.length;
  const questions = blocked + (!d.complete && !blocked ? 1 : 0) + (ask ? 1 : 0) + d.unclassifiedAccounts.length + (review ? 1 : 0);
  const why = !d.lines.length ? tr("Tu n'as rien vendu contre des euros en {0}. Les échanges entre cryptos ne sont pas imposés.", year)
    : d.exempt ? tr("Tes ventes font {0} : sous 305 €, c'est exonéré.", money(d.totalCessions, currency))
    : d.net.isPos() ? tr("{0} de gain sur tes ventes, taxé à {1}.", money(d.net, currency), ratePct(d.rates.total))
    : tr("Tes ventes font une perte de {0} : pas d'impôt dessus.", money(d.net.neg(), currency));
  // rewards sans cours : une copie dont l'origine n'est pas prouvée ne vaut rien tant qu'elle ne l'est pas — à savoir, rien à faire
  const noPrice = d.income.byToken.filter((x) => x.unpriced > 0).sort((a, b) => b.unpriced - a.unpriced);
  const copies = noPrice.filter((x) => /^(unverified|fake):/.test(x.key)), waiting = noPrice.filter((x) => !copies.includes(x));
  const nWaiting = waiting.reduce((n, x) => n + x.unpriced, 0), nCopies = copies.reduce((n, x) => n + x.unpriced, 0);
  const noCost = missingCost.data?.main ?? [];
  const minor = d.inputWarnings.length + (d.nearbyPrices.length ? 1 : 0) + (nWaiting ? 1 : 0) + (noCost.length ? 1 : 0);
  const sym = (a: string) => missingCost.data?.symbols.get(a) ?? a.split(":")[a.includes(":") ? 1 : 0]!.toUpperCase();
  // la page d'un token n'existe que s'il est encore détenu
  const names = (list: string[]) => list.map((a, i) => <span key={a}>{i > 0 && ", "}{missingCost.data?.held.has(a) ? <button className="linklike" onClick={() => navigate(`asset/${a}`)}>{sym(a)}</button> : sym(a)}</span>);
  const cheaper = year >= 2023 && gainTax.isPos() && best === "bareme";

  return (
    <div className="page tax-page">
      <div className="page-head">
        <h1 className="page-title">{tr("Fiscalité")}</h1>
        <select className="input no-print" style={{ width: "auto" }} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label={tr("Année fiscale")}>
          {years.map((y) => <option key={y} value={y}>{tr("Revenus ")}{y}</option>)}
        </select>
      </div>
      {tabs}

      <div className="two-cols"><div>
      <section className="panel hero tax-hero">
        <span className="muted">{tr("Impôt estimé sur tes cryptos en {0}", year)}</span>
        {ready ? <div className={"big-number" + (total.isPos() ? "" : " gain")}>{money(total, currency)}</div> : <div className="big-number" style={{ fontSize: 24 }}>{tr("Il manque ta réponse")}</div>}
        <p>{ready ? <>{why}{d.income.mode === "income" && d.income.count > 0 && " " + tr("Tes rewards comptent pour {0} (tranche à {1} %).", money(d.income.estimate(tmi), currency), tmi)}</> : tr("Réponds ci-dessous : le montant s'affiche aussitôt.")}</p>
        {ready && <p className="muted tax-when">{tr(ph.label)}</p>}
        {ready && d.rates.provisional && <p className="muted tax-when">{tr("Taux de {0} provisoire : la loi peut encore le changer. Orbit le vérifie en ligne.", year)}</p>}
        {cheaper && ready && <p className="tax-when">{tr("Au barème, tu paierais {0} (tranche à {1} %) : coche la case 3CN.", money(bareme, currency), tmi)}</p>}
        {ready && <div className="btn-row no-print">{ph.step > 0 && <button className="btn btn-primary" onClick={() => { setGuide(true); setTimeout(() => document.getElementById("tax-guide")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }}>{tr("Déclarer maintenant")}</button>}<PrintSummary year={year} main={ph.step === 0} /></div>}
      </section>

      {questions > 0 ? <section className="panel tax-ask" aria-label={tr("À régler")}>
        <h2 className="panel-title">{tr("À régler")} <small>{questions}</small></h2>
        {d.firstMissingYear !== null && d.firstMissingYear !== year && <p style={{ margin: 0 }}>{tr("Il manque des informations dès {0}.", d.firstMissingYear)} <button type="button" className="btn btn-sm" onClick={() => setYear(d.firstMissingYear!)}>{tr("Corriger l’année {0}", d.firstMissingYear)}</button></p>}
        {d.inputIssues.slice(0, more ? 200 : 3).map((i, n) => <div className="tax-q" key={i.txId + n}>
          <strong>{i.asset.toUpperCase()} · {fiscalDate(i.date)}</strong><span className="muted">{tr(i.reason)}</span>
          <div className="btn-row"><button className="btn btn-sm" onClick={() => navigate("transactions/edit/" + encodeURIComponent(i.txId))}>{tr("Compléter")}</button>
            {d.issueChoices.get(i.txId) && <button className="btn btn-sm" onClick={() => void app.setTaxEstimate(i.txId, d.issueChoices.get(i.txId)!.value)}>{d.issueChoices.get(i.txId)!.value === "zero" ? tr("Je ne sais pas : compter 0 €") : tr("Je ne sais pas : estimer à {0}", money(d.issueChoices.get(i.txId)!.amount, "EUR"))}</button>}</div>
        </div>)}
        {d.inputIssues.length > 3 && !more && <button type="button" className="btn btn-sm" onClick={() => setMore(true)}>{tr("Voir les {0} autres", d.inputIssues.length - 3)}</button>}
        {d.missingValuations.map((v) => v.contradictory || !v.prices.length
          ? <div className="tax-q" key={v.txId}><strong>{nb(tr("Combien valait tout ton portefeuille le {0} ?", fiscalDate(v.date)))}</strong><span className="muted">{v.contradictory ? tr("La valeur connue est plus petite que ta vente de ce jour-là.") : tr("L'historique de ce jour-là est incomplet.")}</span><VgpInput txId={v.txId} /></div>
          : v.prices.map((p) => <MissingPrice key={v.txId + p.asset} sale={v.txId} day={v.date} p={p} />))}
        {ask && <RewardsChoice d={d} other={other.data} tmi={tmi} setTmi={setTmi} />}
        {d.unclassifiedAccounts.map((a) => <TaxAccountRow key={a.id} a={a} year={year} />)}
        {review > 0 && <div><p style={{ margin: "0 0 8px" }}>{tr("{0} opération(s) qu'Orbit n'a pas pu reconnaître.", review)}</p><ReviewWizard year={year} /></div>}
      </section> : <p className="tax-ok"><span className="gain">✓</span> {minor ? tr("Calcul complet. {0} détail(s) à vérifier plus bas.", minor) : tr("Calcul complet, rien à régler.")}</p>}

      </div>
      <div className="tax-rows">
        {ready && <Row title={tr("Déclarer pas à pas")} value={ph.step === 0 ? tr("au printemps {0}", year + 1) : tr("chaque case à recopier")} open={guide} id="tax-guide"><DeclarationGuide g={{
          year, totalCessions: d.totalCessions, lines: d.lines, exempt: d.exempt, net: d.net, pfu: d.pfu, bareme, tmi,
          incomeMode: d.income.mode === "income" ? "income" : "zero", incomeValue: d.income.value, incomeCount: d.income.count,
          exchanges: d.exchanges, checked: d.platformsChecked,
        }} /></Row>}
        {d.lines.length > 0 && !(ask && d.complete) && <Row title={tr("Mes ventes")} value={`${d.lines.length}${d.complete ? " · " + money(d.net, currency, { sign: true }) : ""}`}>
          {ready && year >= 2023 && gainTax.isPos() && <div className="tax-block"><strong>{tr("Flat tax ou barème ?")}</strong>
          <div className="btn-row" style={{ marginBottom: 10 }}>
            <span className="muted">{tr("Ta tranche marginale d'imposition :")}</span>
            <select className="input" style={{ width: "auto" }} value={tmi} onChange={(e) => setTmi(Number(e.target.value))}>
              {[0, 11, 30, 41, 45].map((x) => <option key={x} value={x}>{x} %</option>)}
            </select>
          </div>
          <dl className="kv">
            <dt>{tr("Flat tax (")}{ratePct(d.rates.total)})</dt><dd style={{ fontWeight: best === "pfu" ? 700 : 400 }}>{money(d.pfu, currency)}{best === "pfu" ? " " : ""}</dd>
            <dt>{tr("Barème (")}{tmi} % + {ratePct(d.rates.ps)}{tr(" de prélèvements sociaux)")}</dt><dd style={{ fontWeight: best === "bareme" ? 700 : 400 }}>{money(bareme, currency)}{best === "bareme" ? " " : ""}</dd>
          </dl>
          <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{tr("Estimation simplifiée (sans la part de CSG déductible ni tes autres revenus du capital).")}</p>
          </div>}
          <ul className="tax-sales">{d.lines.map((l) => <li key={l.txId}><span>{fiscalDate(l.l211)}<span className="muted"> · {money(l.l213, currency)}</span></span><strong className={l.l224?.isNeg() ? "loss" : "gain"}>{l.l224 && !d.exempt ? money(l.l224, currency, { sign: true }) : ""}</strong></li>)}</ul>
          <details className="tax-2086"><summary className="muted">{tr("Toutes les cases de l'annexe 2086")}</summary>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>{tr("Case")}</th>{d.lines.map((l, i) => <th key={i} className="right">{tr("Cession ")}{i + 1}{l.kind === "payment" && <div className="asset-sub">{tr("Paiement en crypto")}</div>}</th>)}</tr>
              </thead>
              <tbody>
                {([
                  ["211 · Date", (l) => fiscalDate(l.l211)],
                  [tr("212 · Valeur globale du portefeuille"), (l) => l.l212 ? <>{money(l.l212, currency)}<div className="asset-sub">{l.portfolioValueSource}</div></> : <VgpInput txId={l.txId} />],
                  [tr("213 · Prix de cession"), (l) => money(l.l213, currency)],
                  [tr("214 · Frais de cession"), (l) => money(l.l214, currency)],
                  [tr("215 · Prix net de frais"), (l) => money(l.l215, currency)],
                  [tr("216 · Soulte (échange avec complément en euros)"), (l) => money(l.l216, currency)], [tr("217 · Prix net de soulte"), (l) => money(l.l217, currency)], [tr("218 · Prix net de frais et de soulte"), (l) => money(l.l218, currency)],
                  [tr("220 · Prix total d'acquisition"), (l) => l.l224 === null ? "—" : money(l.l220, currency)],
                  [tr("221 · Fractions déjà imputées"), (l) => l.l224 === null ? "—" : money(l.l221, currency)],
                  [tr("223 · Prix total d'acquisition net"), (l) => l.l224 === null ? "—" : money(l.l223, currency)],
                  [tr("224 · Plus ou moins-value"), (l) => l.l224 ? <strong className={l.l224.isNeg() ? "loss" : "gain"}>{money(l.l224, currency, { sign: true })}</strong> : "—"],
                ] as [string, (l: (typeof d.lines)[number]) => React.ReactNode][]).filter(([label]) => !d.exempt || !d.complete || /^(213|214|215|216|217|218)/.test(label)).map(([label, f]) => (
                  <tr key={label}><td className="muted">{tr(label)}</td>{d.lines.map((l, i) => <td key={i} className="right">{f(l)}</td>)}</tr>
                ))}
              <tr><td>{tr("51 · Total des cessions nettes")}</td><td colSpan={d.lines.length} className="right">{d.complete ? money(d.totalCessions, currency) : "—"}</td></tr>
              </tbody>
            </table>
          </div>
          {(!d.exempt || !d.complete) && <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{tr("Soultes (cases 216, 217, 222) : non suivies, laissées à 0. La valeur globale du portefeuille (212) est calculée avec les prix du marché juste avant chaque vente ; tu peux la corriger.")}</p>}

          </details>
          {!d.complete && <button className="btn btn-sm" onClick={() => void save(tr("annexe-2086-travail-incomplet-{0}.csv", year), () => app.exportForm2086Csv(year, { draft: true, lang: lang(), translate: tr }))}>{tr("Télécharger le CSV 2086 de travail (incomplet)")}</button>}
          {ready && !d.exempt && <button className="btn btn-sm" onClick={() => void save(tr("annexe-2086-{0}.csv", year), () => app.exportForm2086Csv(year, { lang: lang() }))}>{tr("Télécharger les lignes 2086 (CSV)")}</button>}
        </Row>}
        {d.accountCandidates.length > 0 && <Row title={tr("Comptes étrangers")} value={d.exchanges.length ? tr("{0} à déclarer", d.exchanges.length) : tr("rien à déclarer")}>
          <p className="muted">{tr("Un compte à l'étranger se déclare même sans vente (formulaire 3916-bis) ; l'oubli coûte une amende. Liste des sociétés vérifiée le {0}, mise à jour automatiquement.", fiscalDate(d.platformsChecked))}</p>
          {Date.now() - Date.parse(d.platformsChecked) > 400 * 86_400_000 && <p className="notice compact">{tr("Cette liste a plus d'un an : vérifie la société dans tes conditions générales.")}</p>}
          {d.accountCandidates.filter((a) => a.status !== "unknown").map((a) => <TaxAccountRow key={a.id} a={a} year={year} />)}
          <button type="button" className="btn btn-sm no-print" onClick={() => navigate("wallets")}>{tr("Ajouter un compte absent")}</button>
        </Row>}
        {d.income.count > 0 && !ask && <Row title={tr("Rewards de staking")} value={`${money(d.income.value, currency)} · ${d.income.mode === "income" ? tr("en revenus") : tr("à 0 €")}`}>
          <RewardsChoice d={d} other={other.data} tmi={tmi} setTmi={setTmi} />
          <button className="btn btn-sm" onClick={() => void save(tr("revenus-staking-{0}.csv", year), () => app.exportRewardsCsv(year, lang()))}>{tr("Télécharger le détail des rewards (CSV)")}</button>
        </Row>}
        {d.derivatives.events > 0 && <Row title={tr("Futures et perpétuels")} value={`${d.derivatives.eur.isNeg() ? "−" : "+"}${money(d.derivatives.eur.abs(), currency)} · ${tr("à déclarer à part")}`}>
          <p>{d.derivatives.byPlatform.map((p) => `${p.platform} ${p.net.isNeg() ? "−" : "+"}${qty(p.net.abs())} ${p.asset}`).join(" · ")}</p>
          <p className="muted">{tr("Non compté dans l'impôt ci-dessus : ces produits ont leur propre régime, qui dépend de ta situation. Demande à un professionnel ou à ton centre des impôts.")}</p>
        </Row>}
        {(d.giftsOut.length > 0 || d.giftsReceived.length > 0) && <Row title={tr("Dons")} value={String(d.giftsOut.length + d.giftsReceived.length)}>
        <p className="muted">{tr("Les droits de donation éventuels sont à vérifier séparément.")}</p>
        {d.giftsReceived.map(g => <div key={g.txId} className="row"><span>{fiscalDate(g.date)} · {g.asset} · {tr("Don reçu")}</span><span>{g.value ? money(Dec.from(g.value), currency) : "—"}</span><button className="btn btn-sm" onClick={() => navigate("transactions/edit/" + encodeURIComponent(g.txId))}>{tr("Modifier")}</button></div>)}
        {d.giftsOut.map(g => <div key={g.txId} className="row"><span>{fiscalDate(g.date)} · {g.asset} · {tr("Don fait")} : {money(g.price, currency)} · {tr("Fraction de capital retirée")} : {g.fraction ? money(g.fraction, currency) : "—"}</span><label className="field"><span>{tr("Valeur globale du portefeuille")}</span><VgpInput txId={g.txId} /></label></div>)}
        </Row>}
        <TipsPanel year={year} />
        {ready && year === yearOf(new Date()) && <Row title={tr("Et si je vendais ?")} value={tr("simuler")}><SaleSimulator tmi={tmi} /></Row>}
        {d.estimates.length > 0 && <Row title={tr("Prix estimés par toi")} value={String(d.estimates.length)}>
          <ul>{d.estimates.map((e) => <li key={e.key + e.date}>{fiscalDate(e.date)} — {e.symbol} : {tr(TAX_ESTIMATE_LABELS[e.how])} <button className="linklike" onClick={() => void app.setSetting(e.key, "")}>{tr("Annuler ce choix")}</button></li>)}</ul>
        </Row>}
        {minor + nCopies > 0 && <Row title={tr("Précision du calcul")} value={minor ? tr("{0} point(s) à vérifier", minor) : tr("rien à vérifier")}>
          <ul>
            {d.inputWarnings.slice(0, 8).map((i, n) => <li key={i.txId + n}>{fiscalDate(i.date)} — {i.asset.toUpperCase()} : {tr(i.reason)} <button className="linklike" onClick={() => navigate("transactions/edit/" + encodeURIComponent(i.txId))}>{tr("Corriger cette transaction")}</button></li>)}
            {d.inputWarnings.length > 8 && <li>{tr("… et {0} autres opérations", d.inputWarnings.length - 8)}</li>}
            {d.nearbyPrices.length > 0 && <li>{tr("{0} cours pris au dernier jour connu (3 jours avant au plus) : {1}", d.nearbyPrices.length, [...new Set(d.nearbyPrices.map((n) => n.asset))].slice(0, 6).join(", "))}</li>}
            {noCost.length > 0 && <li>{tr("Prix d'achat inconnu : ")}{names(noCost.slice(0, 6).map((x) => x.asset))}{noCost.length > 6 ? tr(" et {0} autres", noCost.length - 6) : ""}. {tr("Si tu les vends, ton gain, donc l'impôt, peut être compté trop haut.")} <button className="linklike" onClick={() => navigate("import")}>{tr("Importer un relevé")}</button></li>}
            {nWaiting > 0 && <li>{tr("{0} reward(s) de {1} sans cours trouvé : ", nWaiting, year)}{names(waiting.slice(0, 6).map((x) => x.key))}. {tr("Leur valeur n'est pas comptée. Orbit réessaie tout seul.")}</li>}
            {nCopies > 0 && <li className="faint">{tr("À savoir : {0} reward(s) en ", nCopies)}{names(copies.slice(0, 6).map((x) => x.key))}. {tr("Orbit ne peut pas prouver l'origine de ce token : il est compté à zéro. Tu n'as rien à faire.")}</li>}
          </ul>
        </Row>}
        {ready && <Row title={tr("Documents")} value={tr("PDF, dossier complet")}><DossierPanel year={year} />
          <button className="btn btn-sm" onClick={() => void save(tr("orbit-transactions-{0}.csv", new Date().toISOString().slice(0, 10)), () => app.exportCsv(undefined, lang(), true))}>{tr("Exporter mes transactions (CSV)")}</button></Row>}
      </div></div>

      <p className="faint tax-foot">{tr("Règles françaises. Estimation, pas un conseil fiscal.")} <HowLink to="fiscalite" /> · <HowLink to="attention" label="Les points à surveiller" /> · <a href={LINKS.faq} onClick={(e) => { e.preventDefault(); void openExternal(LINKS.faq); }}>{tr("page officielle")}</a></p>
    </div>
  );
}

/** Une ligne de la page : titre, valeur, et le détail seulement si on l'ouvre. */
function Row({ title, value, open = false, id, children }: { title: string; value: string; open?: boolean; id?: string; children: React.ReactNode }) {
  const [on, setOn] = useState(open);
  useEffect(() => { if (open) setOn(true); }, [open]);
  return (
    <details className="tax-row" id={id} open={on} onToggle={(e) => setOn((e.currentTarget as HTMLDetailsElement).open)}>
      <summary><span>{title}</span><span className="tax-row-value">{value}</span></summary>
      {on && <div className="tax-row-body">{children}</div>}
    </details>
  );
}

type Report = Awaited<ReturnType<ReturnType<typeof useApp>["app"]["taxReport"]>>;

/** Rewards de staking : les deux méthodes, l'impôt de chacune ; un appui choisit. Les explications sont repliées. */
function RewardsChoice({ d, other, tmi, setTmi }: { d: Report; other: Report | null; tmi: number; setTmi: (n: number) => void }) {
  const { app } = useApp();
  const by = { zero: d.income.mode === "zero" ? d : other, income: d.income.mode === "income" ? d : other };
  const card = (mode: "zero" | "income") => {
    const r = by[mode], on = !d.income.choiceNeeded && d.income.mode === mode;
    const tax = r && (r.exempt || !r.net.isPos() ? Dec.ZERO : r.pfu).add(mode === "income" ? r.income.estimate(tmi) : Dec.ZERO);
    return <button type="button" className={"tax-choice" + (on ? " on" : "")} aria-pressed={on} onClick={() => { if (!on) void app.setSetting("tax_rewards_mode", mode); }}>
      <span className="tax-choice-head"><span className="radio" aria-hidden="true" />{mode === "income" ? tr("Chaque année, à la réception") : tr("Seulement à la vente")}</span>
      <span className="muted">{mode === "income" ? tr("La règle de l'administration") : tr("S'écarte de la règle : risque en cas de contrôle")}</span>
      <span>{!r ? tr("Calcul…") : !r.complete ? tr("Calcul fiscal incomplet") : <>{tr("Impôt estimé : ")}<strong>{money(tax!, "EUR")}</strong></>}</span>
    </button>;
  };
  return (
    <div className="tax-block">
      <strong>{nb(tr("Quand payer l'impôt sur tes rewards ({0}) ?", money(d.income.value, "EUR")))}</strong>
      <div className="tax-choices">{card("income")}{card("zero")}</div>
      <label className="btn-row muted" style={{ fontSize: 13 }}>{tr("Ta tranche d'impôt :")}<select className="input" style={{ width: "auto" }} value={tmi} onChange={(e) => setTmi(Number(e.target.value))}>{[0, 11, 30, 41, 45].map((x) => <option key={x} value={x}>{x} %</option>)}</select></label>
      <details className="muted" style={{ fontSize: 13 }}><summary>{tr("Quelle différence ?")}</summary>
        <p>{tr("À la réception : revenus non commerciaux (BNC, case 5KU), avec 34 % d'abattement (305 € au moins). Leur valeur s'ajoute ensuite à ton prix d'achat : tes ventes futures sont moins taxées.")}</p>
        <p>{tr("À la vente : les rewards comptent pour 0 € d'achat. L'administration classe le staking en BNC dès sa mise à disposition ; ce choix s'en écarte et ne garantit pas une absence d'impôt à la réception.")}</p>
        <p>{tr("Le choix s'applique à tout l'historique. Tu peux en changer à tout moment.")}</p>
      </details>
    </div>
  );
}

function TaxAccountRow({ a, year }: { year: number; a: TaxAccount & { id: string; name: string; auto: boolean; platform: Platform3916 | null; selfCustody: boolean; firstOperation: string | null } }) {
  const { app, toast } = useApp();
  const now = { status: a.status, opened: a.opened, closed: a.closed, ...(a.ref ? { ref: a.ref } : {}) };
  const [draft, setDraft] = useState<TaxAccount>(now);
  const [edit, setEdit] = useState(false);
  const save = async (x: TaxAccount) => { try { await app.setTaxAccount(a.id, x); setEdit(false); toast(tr("Enregistré")); } catch (e) { toast(tr((e as Error).message), true); } };
  const who = a.platform?.entity ? `${a.platform.entity}${a.platform.country ? `, ${tr(a.platform.country)}` : ""}` : null;
  const binance = a.platform?.brand === "Binance";
  const text = a.status === "foreign" ? (who && a.auto ? tr("À déclarer : compte étranger ({0}).", who) : tr("À déclarer : compte étranger."))
    : a.status === "other" ? (a.selfCustody ? tr("Rien à déclarer : c'est un wallet que tu contrôles.") : who && a.auto ? tr("Rien à déclarer : société française ({0}).", who) : tr("Rien à déclarer."))
    : binance ? tr("Quelle société est nommée dans tes conditions générales Binance ?") : tr("Où est la société qui tient ce compte ? C'est écrit dans ses conditions générales.");
  // compte fermé dans l'année : il faut encore le déclarer une dernière fois s'il est étranger
  const last = a.closed.slice(0, 4) === String(year) && a.status !== "other"
    ? (a.status === "foreign" ? tr("Clôturé le {0} : {1} est la dernière année où le déclarer.", fiscalDate(a.closed), year) : tr("Clôturé le {0} : s'il est étranger, déclare-le encore pour {1}, puis plus jamais.", fiscalDate(a.closed), year)) : null;
  return <div className="tax-account">
    <div className="tax-account-head">
      <span className="grow"><strong>{a.name}</strong><span className="muted">{text}</span>{last && <span className="tax-last">{last}</span>}</span>
      {a.status !== "unknown" && !edit && <button className="btn btn-sm no-print" aria-label={tr("Modifier {0}", a.name)} onClick={() => { setDraft(now); setEdit(true); }}>{tr("Modifier")}</button>}
    </div>
    {a.status === "unknown" && <div className="btn-row no-print" style={{ marginTop: 8 }}>
      <button className="btn btn-sm" onClick={() => void save({ ...draft, status: "other" })}>{binance ? tr("Binance France SAS") : tr("En France")}</button>
      <button className="btn btn-sm" onClick={() => void save({ ...draft, status: "foreign" })}>{binance ? tr("Une autre société") : tr("À l'étranger")}</button>
      <button className="btn btn-sm" onClick={() => void save({ ...draft, status: "foreign" })}>{tr("Je ne sais pas : le déclarer")}</button>
    </div>}
    {a.status === "foreign" && !edit && <details><summary>{a.ref && a.opened ? tr("Fiche à copier") : tr("Fiche à copier (à compléter)")}</summary><AccountSheet a={a} year={year} /></details>}
    {edit && <div className="form-grid" style={{ marginTop: 10 }}>
      <label className="field full"><span>{tr("Statut du compte")}</span><select className="input" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as TaxAccount["status"] })}>
        <option value="foreign">{tr("Compte étranger")}</option><option value="other">{tr("Non concerné")}</option><option value="unknown">{tr("Laisser Orbit décider")}</option>
      </select></label>
      {draft.status === "foreign" && <><label className="field"><span>{tr("Date d’ouverture")}</span><input type="date" className="input" value={draft.opened} onChange={e => setDraft({ ...draft, opened: e.target.value })} /></label>
      <label className="field"><span>{tr("Date de clôture")}</span><input type="date" className="input" value={draft.closed} onChange={e => setDraft({ ...draft, closed: e.target.value })} /></label></>}
      <div className="btn-row full"><button className="btn btn-sm btn-primary" onClick={() => void save(draft)}>{tr("Enregistrer")}</button><button className="btn btn-sm" onClick={() => setEdit(false)}>{tr("Annuler")}</button></div>
    </div>}
  </div>;
}

/** Saisie de la valeur globale du portefeuille quand elle ne peut pas être calculée. */
/** Token dont le cours est introuvable le jour d'une vente : il y a toujours une réponse possible, en un appui. */
function MissingPrice({ sale, day, p }: { sale: string; day: string; p: { asset: string; symbol: string; last: { price: Dec; date: string } | null } }) {
  const { app } = useApp();
  const [v, setV] = useState("");
  const amount = parseTaxPortfolioValue(v);
  return (
    <div className="tax-q missing-price">
      <strong>{nb(tr("Combien valait 1 {0} le {1} ?", p.symbol.toUpperCase(), fiscalDate(day)))}</strong>
      <span className="muted">{tr("Aucun cours trouvé. Il compte dans la valeur de ton portefeuille, donc dans l'impôt de ta vente.")}</span>
      <div className="btn-row">
        {p.last && <button className="btn btn-sm" onClick={() => void app.setTaxPrice(p.asset, { kind: "last" })}>{tr("Dernier cours connu : {0} ({1})", formatUnit(p.last.price.toNumber(), "EUR", { precise: true }), fiscalDate(p.last.date))}</button>}
        <button className="btn btn-sm" onClick={() => void app.setTaxPrice(p.asset, { kind: "zero" })}>{tr("Il ne valait plus rien")}</button>
      </div>
      <details><summary className="muted">{tr("Je connais le prix")}</summary>
        <div className="btn-row"><input className="input" inputMode="decimal" aria-label={tr("Prix d'un token en euros")} placeholder={tr("prix de 1 token, €")} value={v} onChange={(e) => setV(e.target.value)} />
          <button className="btn btn-sm" disabled={!amount} onClick={() => amount && void app.setTaxPrice(p.asset, { kind: "value", price: amount.toString() }, sale)}>{tr("OK")}</button></div>
        <span className="muted">{tr("Ou la valeur totale de ton portefeuille ce jour-là :")}</span><VgpInput txId={sale} />
      </details>
    </div>
  );
}

function VgpInput({ txId }: { txId: string }) {
  const { app } = useApp();
  const [v, setV] = useState("");
  const amount = parseTaxPortfolioValue(v);
  return (
    <span className="btn-row no-print" style={{ justifyContent: "flex-end", gap: 6 }}>
      <input className="input" style={{ width: 110, padding: "4px 6px" }} inputMode="decimal" placeholder={tr("valeur €")} value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn btn-sm" disabled={!amount} onClick={() => amount && app.setTaxPortfolioValue(txId, amount.toString())}>{tr("OK")}</button>
      {v.trim() && !amount && <small role="alert">{tr("Indique une valeur du portefeuille strictement positive.")}</small>}
    </span>
  );
}

function download(name: string, content: string, type: string) {
  void saveFile(new Blob([content.startsWith("\ufeff") ? content : "\ufeff" + content], { type: `${type};charset=utf-8` }), name);
}

/**
 * « Mon rapport (PDF) » : le RAPPORT FISCAL de l'année (PDF, adresses masquées) — déclaration,
 * annexe 2086, comptes à déclarer, rewards, futures, soldes au 31/12, méthode — et non une copie de
 * l'écran. Navigateur : ouvert dans un onglet (impression depuis le lecteur PDF) ; application :
 * enregistré puis ouvert dans le lecteur PDF de l'ordinateur.
 */
function PrintSummary({ year, main = true }: { year: number; main?: boolean }) {
  const { app, toast } = useApp();
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const { buildTaxDossier } = await import("../../services/tax-dossier");
      const r = await buildTaxDossier(app, year, { anonymize: true, lang: lang(), translate: tr });
      const blob = new Blob([r.pdf.slice()], { type: "application/pdf" });
      const name = tr("Orbit-recapitulatif-fiscal-{0}.pdf", year);
      if (!IN_APP) {
        const url = URL.createObjectURL(blob);
        const w = window.open(url, "_blank");
        if (!w) await saveFile(blob, name); // fenêtre bloquée : téléchargé
        setTimeout(() => URL.revokeObjectURL(url), 120_000);
        return;
      }
      if (!(await saveFile(blob, name))) return;
      try {
        const { openPath } = await import("@tauri-apps/plugin-opener");
        if (lastSavedPath && !/^content:/.test(lastSavedPath)) { await openPath(lastSavedPath); return; }
      } catch { /* pas de lecteur PDF : message ci-dessous */ }
      toast(tr("Récapitulatif {0} enregistré : ouvre-le pour l'imprimer", year));
    } catch (e) {
      toast(tr("Impossible de préparer le document : {0}", tr((e as Error).message)), true);
    } finally {
      setBusy(false);
    }
  }
  return <button className={main ? "btn btn-primary" : "btn"} disabled={busy} onClick={() => void run()} title={tr("Le rapport fiscal de l'année (PDF) : ce qu'il faut déclarer, ventes, comptes, futures, soldes au 31/12 et méthode de calcul")}>{busy ? <Spinner /> : tr("Mon rapport (PDF)")}</button>;
}

/** Le dossier de justificatifs de l'année : tout ce qu'un contrôle peut demander, en un ZIP. */
function DossierPanel({ year }: { year: number }) {
  const { app, toast } = useApp();
  const [busy, setBusy] = useState<"pdf" | "zip" | null>(null);
  // adresses masquées par défaut : une adresse publique dévoile tout ton historique
  const [masked, setMasked] = useState(true);
  async function run(kind: "pdf" | "zip") {
    setBusy(kind);
    try {
      const { buildTaxDossier } = await import("../../services/tax-dossier");
      const r = await buildTaxDossier(app, year, { anonymize: masked, lang: lang(), translate: tr });
      const saved = await saveFile(kind === "pdf" ? new Blob([r.pdf.slice()], { type: "application/pdf" }) : new Blob([r.zip.slice()], { type: "application/zip" }), kind === "pdf" ? r.files[0]! : r.name);
      if (!saved) return;
      toast(kind === "pdf" ? tr("Rapport {0} téléchargé", year) : tr("Dossier {0} téléchargé ({1} fichiers)", year, r.files.length));
    } catch (e) {
      toast(tr("Impossible de préparer le document : {0}", tr((e as Error).message)), true);
    } finally {
      setBusy(null);
    }
  }
  const items = [
    [tr("Récapitulatif imprimable"), tr("totaux, cessions 2086, comptes à déclarer, méthode")],
    ["Annexe 2086", tr("ligne par ligne (cases 211 à 224)")],
    [tr("Cessions et échanges"), tr("ventes en euros et swaps (y compris vers des stablecoins), marqués imposables ou non")],
    [tr("Journal des transactions"), tr("tous tes wallets, avec adresse, hash et lien explorateur")],
    [tr("Euros versés"), tr("achats payés en euros et ventes encaissées (suivi de trésorerie)")],
    [tr("Détail des dons"), tr("dons reçus et faits, fractions de capital")],
    [tr("Comptes 3916-bis"), tr("comptes étrangers confirmés, dates saisies et comptes à vérifier")],
    [tr("Wallets et adresses"), tr("auto-garde et plateformes, période d'activité")],
    [tr("Soldes au 31/12/{0}", year), tr("token par token, au prix de ce jour-là")],
    [tr("Produits dérivés"), tr("futures et perpétuels, jour par jour, en euros au cours du jour")],
    [tr("Relevés d'origine"), tr("tes fichiers Binance, SwissBorg, Ledger… tels qu'importés")],
  ];
  return (
    <div className="tax-block">
      <span className="seg" role="group" aria-label={tr("Mes adresses publiques")}>
        <button className={masked ? "on" : ""} onClick={() => setMasked(true)}>{tr("Adresses masquées")}</button>
        <button className={masked ? "" : "on"} onClick={() => setMasked(false)}>{tr("Adresses visibles")}</button>
      </span>
      <span className="muted" style={{ fontSize: 13 }}>{masked ? tr("Pour partager : ni adresse, ni hash, ni relevé d'origine.") : tr("Ta preuve complète en cas de contrôle : garde-la pour toi.")}</span>
      <div className="btn-row">
        <button className="btn btn-primary" disabled={!!busy} onClick={() => run("pdf")}>{busy === "pdf" ? <Spinner /> : tr("Rapport PDF {0}", year)}</button>
        <button className="btn" disabled={!!busy} onClick={() => run("zip")}>{busy === "zip" ? <Spinner /> : tr("Dossier complet (.zip)")}</button>
      </div>
      <details className="muted" style={{ fontSize: 13 }}><summary>{tr("Ce qu'il y a dans le dossier")}</summary>
        <div className="dossier-grid">{items.map(([k, v]) => <div key={k}><strong>{tr(k)}</strong><span className="muted"> · {v}</span></div>)}</div>
        <p>{tr("Garde ces documents au moins 3 ans. Pour y joindre tes relevés : Transactions → Importer un relevé → Tes imports → « Joindre le fichier d'origine ».")} <HowLink to="dossier" /></p>
      </details>
    </div>
  );
}

/** Tips reçus sur un wallet de tips (dons) : total de l'année et détail, pour la déclaration. */
function TipsPanel({ year }: { year: number }) {
  const { app, currency } = useApp();
  const t = useData(() => app.tipsReceived());
  const dash = useData(() => app.dashboard());
  const y = t.data?.find((x) => x.year === String(year));
  if (!y) return null;
  const S = (a: string) => dash.data?.symbols.get(a) ?? a.toUpperCase();
  return (
    <Row title={tr("Tips reçus")} value={money(y.total, currency)}>
      <p style={{ margin: "0 0 8px" }}><strong>{money(y.total, currency)}</strong> <span className="muted">· {y.rows.length}{tr(" tip")}{y.rows.length > 1 ? "s" : ""}{tr(", valeur le jour de la réception")}{y.unpriced ? tr(" · {0} encore sans cours (en cours)", y.unpriced) : ""}</span></p>
      <details>
        <summary className="muted" style={{ cursor: "pointer" }}>{tr("Détail")}</summary>
        <div className="table-wrap" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>{tr("Date")}</th><th>{tr("Token")}</th><th className="right">{tr("Quantité")}</th><th className="right">{tr("Valeur à réception")}</th></tr></thead>
            <tbody>{y.rows.map((r) => <tr key={r.id}><td>{date(r.timestamp)}</td><td>{S(r.asset)}</td><td className="right">{qty(Dec.from(r.quantity))}</td><td className="right">{r.value ? money(r.value, currency) : "—"}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
      <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{tr("À déclarer selon leur nature — revenus non commerciaux (BNC) ou dons manuels — pour leur valeur à réception ; leur valeur à réception entre dans ton prix total d'acquisition (annexe 2086, case 220) pour tes ventes suivantes. Vérifie ton cas auprès de ton centre des impôts.")}</p>
    </Row>
  );
}
