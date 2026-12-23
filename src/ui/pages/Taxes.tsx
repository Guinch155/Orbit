import { yearOf, monthKey } from "../../core/dates";
import { useState } from "react";
import { IN_APP, lastSavedPath, saveFile } from "../save-file";
import { Dec } from "../../core/decimal/decimal";
import { type Platform3916 } from "../../core/tax/platforms";
import { PLATFORMS_3916_CHECKED } from "../../core/tax/platforms";
import { TAX_ESTIMATE_LABELS, type TaxAccount } from "../../core/tax/operations";
import { parseTaxPortfolioValue } from "../../core/tax/france";
import { useApp, useData } from "../context";
import { PageSkeleton, Spinner } from "../components";
import { HowLink } from "./Methode";
import { money, date, qty, formatUnit } from "../format";
import { openExternal } from "../open-external";
import { tr, lang, displayNumber, locale } from "../i18n";
import { DeclarationGuide } from "../tax-guide";
import { ReviewWizard } from "../tax-fixes";
import { SaleSimulator } from "../tax-sim";

/** Pages officielles (vérifiées) */
const fiscalDate = (iso: string) => new Date(iso).toLocaleDateString(locale(), { timeZone: "Europe/Paris" });
const LINKS = {
  faq: "https://www.impots.gouv.fr/particulier/questions/comment-declarer-les-plus-ou-moins-values-sur-cessions-dactifs-numeriques",
  form2086: "https://www.service-public.gouv.fr/particuliers/vosdroits/R70452",
  espace: "https://www.impots.gouv.fr/",
};

/** Année fiscale proposée par défaut selon la date du jour. */
function defaultYear(now = new Date()) {
  // janvier → juin : saison de déclaration des revenus de l'année précédente
  return Number(monthKey(now).slice(5)) <= 6 ? yearOf(now) - 1 : yearOf(now);
}

/** Étape du calendrier fiscal pour les revenus de `year`. */
function phase(year: number, now = new Date()): { step: 0 | 1 | 2 | 3; label: string } {
  const y = yearOf(now);
  const m = Number(monthKey(now).slice(5)) - 1; // 0 = janvier
  if (y <= year) return { step: 0, label: tr("Année {0} en cours : les opérations s'accumulent, rien à déclarer pour l'instant.", year) };
  if (y === year + 1 && m < 3) return { step: 1, label: tr("Préparation : la déclaration des revenus {0} ouvre généralement en avril {1}.", year, year + 1) };
  if (y === year + 1 && m < 6) return { step: 2, label: tr("C'est le moment : déclaration des revenus {0} en ligne (dates limites selon ton département, entre fin mai et début juin).", year) };
  return { step: 3, label: tr("Déclaration des revenus {0} passée. Un oubli ? Le service de correction en ligne ouvre généralement d'août à décembre {1}.", year, year + 1) };
}

export function Taxes() {
  const { app, toast, navigate } = useApp();
  // La fiscalité française se déclare en euros, quelle que soit l'unité d'affichage
  const currency = "EUR";
  const [year, setYear] = useState(defaultYear());
  const [tmi, setTmi] = useState(30);
  const [busy, setBusy] = useState(false);
  const r = useData(() => app.taxReport(year, { fetchMissing: true }), [year]);
  const s = useData(() => app.settings());
  const txs = useData(() => app.transactions());
  // l'autre traitement des rewards, calculé à côté pour comparer (sans changer le réglage)
  const curMode = s.data?.tax_rewards_mode === "income" ? "income" : "zero";
  const other = useData(() => app.taxReport(year, { rewardsMode: curMode === "income" ? "zero" : "income" }), [year, curMode]);
  const missingCost = useData(() => app.missingCost());

  if (!r.data) return r.error ? <div className="page"><div className="notice error">{tr(r.error.message)}</div></div> : <PageSkeleton label={tr("Calcul de ta situation fiscale…")} />;
  const d = r.data;
  const ph = phase(year);
  // récompenses reçues sans traitement choisi : la question passe avant tout document ou montant à recopier
  const ask = d.income.choiceNeeded, ready = d.complete && !ask;
  const firstYear = Math.min(yearOf(new Date()), ...(txs.data ?? []).map((t) => yearOf(t.timestamp)), ...d.accountCandidates.filter(a => a.opened).map(a => Number(a.opened.slice(0,4))), year);
  const years = Array.from({ length: yearOf(new Date()) - firstYear + 1 }, (_, i) => yearOf(new Date()) - i);
  const ratePct = (x: Dec) => `${displayNumber(Number(x.mul(100).toFixed(1)))} %`;
  const isDone = (id: string) => s.data?.[`tax_todo:${year}:${id}`] === "1";
  const toggle = (id: string) => app.setSetting(`tax_todo:${year}:${id}`, isDone(id) ? "0" : "1");
  const bareme = d.bareme(tmi);
  const best = d.pfu.lte(bareme) ? "pfu" : "bareme";

  // ── Verdict ─────────────────────────────────────────────────────────
  const verdict = !d.complete
    ? { tone: "loss", title: tr("Calcul fiscal incomplet"), text: tr("Corrige les opérations et les valeurs manquantes à partir de {0}. Les exports définitifs restent bloqués.", d.firstMissingYear) }
    : ask
      ? { tone: "", title: tr("Une question avant de continuer"), text: tr("Tu as reçu des récompenses de staking ou des airdrops. Choisis ci-dessous comment les déclarer : le calcul, le guide et les documents suivent ton choix.") }
    : d.lines.length === 0
      ? { tone: "gain", title: tr("Aucune cession imposable en {0}", year), text: tr("Aucune plus-value à déclarer au titre des cessions suivies. Vérifie les dons et revenus séparément.") }
      : d.exempt
        ? { tone: "gain", title: tr("Exonéré : cessions sous le seuil de 305 €"), text: tr("Tu as cédé {0} au total en {1} : sous le seuil de 305 €, pas d'impôt sur ces plus-values.", money(d.totalCessions, currency), year) }
        : d.net.isPos()
          ? { tone: "loss", title: tr("Plus-value nette : {0}", money(d.net, currency)), text: tr("Impôt estimé : {0} au prélèvement forfaitaire unique ({1} : {2} d'impôt + {3} de prélèvements sociaux).", money(d.pfu, currency), ratePct(d.rates.total), ratePct(d.rates.ir), ratePct(d.rates.ps)) }
          : { tone: "gain", title: tr("Moins-value nette : {0}", money(d.net.neg(), currency)), text: tr("Rien à payer. Attention : une moins-value ne s'impute que sur les plus-values de la même année et ne se reporte pas sur les années suivantes.") };

  // ── To-do intelligente, construite selon ta situation ────────────────
  type Todo = { id: string; title: string; why: string; when: "now" | "declaration" | "always"; actions?: { label: string; run: () => void | Promise<void> }[] };
  const todos: Todo[] = [];
  if (d.unclassifiedAccounts.length) {
    todos.push({
      id: "3916-check",
      title: tr("Dire quels comptes sont à l'étranger : {0} à vérifier", d.unclassifiedAccounts.length),
      why: tr("Un compte ouvert chez une plateforme étrangère se déclare chaque année, même sans vente ni mouvement. Réponds dans « Comptes étrangers — 3916-bis » : {0}.", d.unclassifiedAccounts.map((a) => a.name).slice(0, 6).join(", ")),
      when: "declaration",
    });
  }
  if (d.exchanges.length) {
    todos.push({
      id: "3916",
      title: tr("Déclarer {0} {1} (formulaire 3916-bis)", d.exchanges.length > 1 ? tr("tes comptes") : tr("ton compte"), d.exchanges.map((e) => e.name).join(", ")),
      why: tr("Tout compte d'actifs numériques ouvert, détenu, utilisé ou clos auprès d'une plateforme étrangère pendant l'année doit être déclaré, même sans vente ni plus-value. L'oubli est sanctionné par une amende par compte. En cas de doute sur le pays de la plateforme, déclare-le : c'est gratuit. Tes wallets Keplr (que tu contrôles toi-même) ne sont pas concernés."),
      when: "declaration",
      actions: [{ label: tr("Comment déclarer (impots.gouv) ↗"), run: () => openExternal(LINKS.faq) }],
    });
  }
  if (ready && d.lines.length && !d.exempt) {
    todos.push({
      id: "2086",
      title: tr("Remplir l'annexe 2086 : {0} cession{1} à reporter", d.lines.length, d.lines.length > 1 ? "s" : ""),
      why: tr("Chaque cession imposable (vente ou paiement en crypto) se déclare sur une colonne de l'annexe 2086. Vérifie les montants calculés ci-dessous."),
      when: "declaration",
      actions: [
        { label: tr("Télécharger les lignes 2086 (CSV)"), run: async () => download(tr("annexe-2086-{0}.csv", year), await app.exportForm2086Csv(year, { lang: lang() }), "text/csv") },
        { label: tr("Fiche officielle 2086 ↗"), run: () => openExternal(LINKS.form2086) },
      ],
    });
    todos.push({
      id: "3an",
      title: d.net.isPos() ? tr("Vérifier {0} en case 3AN", money(d.net, currency)) : tr("Vérifier {0} en case 3BN", money(d.net.neg(), currency)),
      why: tr("En ligne, l'annexe 2086 remplit automatiquement la case 3AN (plus-value) ou 3BN (moins-value) de la déclaration 2042-C. Vérifie simplement le montant reporté."),
      when: "declaration",
    });
    if (year >= 2023 && d.net.isPos()) {
      todos.push({
        id: "3cn",
        title: tr("Choisir : flat tax ({0}) ou barème ({1} avec ta tranche à {2} %)", money(d.pfu, currency), money(bareme, currency), tmi),
        why: tr("Par défaut, la plus-value est taxée à {0}. Si ta tranche d'imposition est basse, le barème progressif peut coûter moins cher : cocher la case 3CN. Attention, cette option vaut pour tous tes revenus du capital de l'année. Ici, {1}.", ratePct(d.rates.total), best === "pfu" ? "la flat tax est la plus avantageuse" : tr("le barème semble plus avantageux")),
        when: "declaration",
      });
    }
  }
  if (ready && d.lines.length && d.exempt) {
    todos.push({ id: "305", title: tr("Rien à payer : cessions sous 305 €"), why: tr("Renseigne uniquement les lignes 213 à 218 et 51 de l'annexe 2086 ; aucun report sur la 2042-C."), when: "declaration" });
  }
  if (d.derivatives.events) {
    todos.push({
      id: "derivatives",
      title: tr("Futures et perpétuels en {0} : {1} (≈ {2})", year, d.derivatives.byPlatform.map((p) => `${p.platform} ${p.net.isNeg() ? "−" : "+"}${qty(p.net.abs())} ${p.asset}`).join(" · "), (d.derivatives.eur.isNeg() ? "−" : "+") + money(d.derivatives.eur.abs())),
      why: tr("Positions, frais et financement compris. Ces produits dérivés ne relèvent pas des ventes de cryptos (annexe 2086) : ils ne sont pas inclus ci-dessus. Leur régime fiscal est différent et dépend de ta situation (activité occasionnelle ou habituelle) : vérifie-le avec un professionnel ou sur impots.gouv.fr avant de les déclarer."),
      when: "declaration",
      actions: [{ label: tr("Page officielle (impots.gouv) ↗"), run: () => openExternal(LINKS.faq) }],
    });
  }
  if (d.complete && d.income.count && d.income.mode === "income") {
    todos.push({
      id: "5ku",
      title: tr("Déclarer {0} de revenus de staking en case 5KU (déclaration 2042-C-PRO)", money(d.income.value, currency)),
      why: tr("Tu as choisi de déclarer tes rewards comme revenus à la réception. En ligne : étape « Revenus et charges » → cocher « Revenus non commerciaux non professionnels » → case 5KU (régime micro-BNC) : indique {0}, l'administration applique elle-même l'abattement de 34 % (base imposable : {1}). Ces rewards ont déjà été ajoutés à ton prix d'acquisition : ils ne sont pas taxés une deuxième fois à la vente.", money(d.income.value, currency), money(d.income.taxableBase, currency)) + (d.income.unpriced ? tr(" Attention : {0} reward(s) sans cours connu ne sont pas comptés.", d.income.unpriced) : ""),
      when: "declaration",
      actions: [{ label: tr("Télécharger le détail des rewards (CSV)"), run: async () => download(tr("revenus-staking-{0}.csv", year), await app.exportRewardsCsv(year, lang()), "text/csv") }],
    });
  } else if (!ask && d.income.count && d.income.mode === "zero") {
    todos.push({
      id: "staking",
      title: tr("{0} rewards de staking/airdrops reçus en {1} : mode 0 € choisi", d.income.count, year),
      why: tr("Mode 0 € choisi. L’administration classe le staking en BNC à sa mise à disposition ; ce choix s’en écarte. Valeur connue à réception : {0}.", money(d.income.value, currency)),
      when: "always",
      actions: [{ label: tr("Télécharger le détail des rewards (CSV)"), run: async () => download(tr("rewards-staking-{0}.csv", year), await app.exportRewardsCsv(year, lang()), "text/csv") }],
    });
  }
  todos.push({
    id: "proofs",
    title: tr("Garder tes justificatifs"),
    why: tr("Conserve tes relevés d'exchange (ex. CSV Binance), et un export de Orbit, au moins jusqu'à la fin de la période où l'administration peut contrôler (en général 3 ans, davantage en cas de compte étranger non déclaré). Depuis 2026, les plateformes européennes transmettent tes opérations au fisc (directive DAC8) : tes chiffres doivent concorder."),
    when: "always",
    actions: [{ label: tr("Exporter mes transactions (CSV)"), run: async () => download(tr("portfoliox-transactions-{0}.csv", new Date().toISOString().slice(0, 10)), await app.exportCsv(undefined, lang()), "text/csv") }],
  });

  const missing = d.lines.filter((l) => l.l212 === null);
  const done = todos.filter((t) => isDone(t.id)).length;

  return (
    <div className="page tax-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{tr("Fiscalité")}</h1>
          <p className="page-sub">{tr("Revenus ")}{year}{tr(" · à déclarer au printemps ")}{year + 1}{tr(" · règles françaises (art. 150 VH bis du CGI) · ")}<HowLink to="fiscalite" /> · <HowLink to="attention" label="Les points à surveiller" /></p>
        </div>
        <div className="btn-row no-print">
          <select className="input" style={{ width: "auto" }} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label={tr("Année fiscale")}>
            {years.map((y) => <option key={y} value={y}>{tr("Revenus ")}{y}</option>)}
          </select>
          {ready && <PrintSummary year={year} />}
          <button className="btn btn-primary" onClick={() => openExternal(LINKS.espace)}>{tr("impots.gouv.fr ↗")}</button>
        </div>
      </div>

      {/* Verdict */}
      <section className="panel hero" style={{ marginBottom: 16 }}>
        <div className={"big-number " + verdict.tone} style={{ fontSize: 24 }}>{tr(verdict.title)}</div>
        <p style={{ margin: "8px 0 0" }}>{tr(verdict.text)}</p>
        <div className="tax-steps compact" role="list" aria-label={tr("Calendrier fiscal")} style={{ marginTop: 14 }}>
          {[tr("Année en cours"), tr("Préparation"), tr("Déclaration"), tr("Correction")].map((l, i) => (
            <div key={l} role="listitem" className={"tax-step" + (i === ph.step ? " current" : i < ph.step ? " past" : "")}><span className="dot" />{l}</div>
          ))}
        </div>
        <p className="muted" style={{ margin: "8px 0 0", fontSize: 13 }}>{tr(ph.label)}</p>
        {d.firstMissingYear !== null && d.firstMissingYear !== year && (
          <button type="button" className="btn btn-sm" onClick={() => setYear(d.firstMissingYear!)}>
            {tr("Corriger l’année {0}", d.firstMissingYear)}
          </button>
        )}
        {!d.complete && (
          <div className="notice compact" style={{ marginTop: 12 }}>
            <ul>{d.inputIssues.slice(0, 8).map((i, n) => <li key={i.txId + n}>{fiscalDate(i.date)} — {i.asset.toUpperCase()} : {tr(i.reason)} <button className="linklike" onClick={() => navigate("transactions/edit/" + encodeURIComponent(i.txId))}>{tr("Corriger cette transaction")}</button>{d.issueChoices.get(i.txId) && <> <button className="btn btn-sm" onClick={() => void app.setTaxEstimate(i.txId, d.issueChoices.get(i.txId)!.value)}>{d.issueChoices.get(i.txId)!.value === "zero" ? tr("Je ne sais pas : compter 0 €") : tr("Je ne sais pas : estimer à {0}", money(d.issueChoices.get(i.txId)!.amount, "EUR"))}</button></>}</li>)}{d.inputIssues.length > 8 && <li>{tr("… et {0} autres opérations", d.inputIssues.length - 8)}</li>}{d.missingValuations.map(v => <li key={v.txId}>
              {v.contradictory ? tr("Valeur du portefeuille inférieure à la valeur cédée : à vérifier") : v.assets.length ? tr("{0} — cours manquants : {1}", fiscalDate(v.date), v.assets.join(", ")) : tr("{0} — valeur inconnue, historique à vérifier.", fiscalDate(v.date))}
              {!v.contradictory && v.prices.map((p) => <MissingPrice key={p.asset} sale={v.txId} p={p} />)}
              <div className="missing-price"><span className="muted">{v.prices.length ? tr("Ou la valeur totale de ton portefeuille ce jour-là :") : tr("Valeur totale de ton portefeuille ce jour-là :")}</span><VgpInput txId={v.txId} /></div>
            </li>)}</ul>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={async () => {
              setBusy(true);
              try { download(tr("annexe-2086-travail-incomplet-{0}.csv", year), await app.exportForm2086Csv(year, { draft: true, lang: lang(), translate: tr }), "text/csv"); }
              catch { toast(tr("Impossible de préparer le CSV de travail."), true); }
              finally { setBusy(false); }
            }}>{tr("Télécharger le CSV 2086 de travail (incomplet)")}</button>
          </div>
        )}
        {d.estimates.length > 0 && (
          <details className="notice compact" style={{ marginTop: 12 }}>
            <summary>{tr("{0} prix estimé(s) par toi, notés dans le dossier", d.estimates.length)}</summary>
            <ul>{d.estimates.map((e) => <li key={e.key + e.date}>{fiscalDate(e.date)} — {e.symbol} : {tr(TAX_ESTIMATE_LABELS[e.how])} <button className="linklike" onClick={() => void app.setSetting(e.key, "")}>{tr("Annuler ce choix")}</button></li>)}</ul>
          </details>
        )}
        {d.complete && (d.inputWarnings.length > 0 || d.nearbyPrices.length > 0) && (
          <details className="notice compact" style={{ marginTop: 12 }}>
            <summary>{tr("{0} point(s) à vérifier, sans bloquer le calcul", d.inputWarnings.length + d.nearbyPrices.length)}</summary>
            <ul>
              {d.inputWarnings.slice(0, 8).map((i, n) => <li key={i.txId + n}>{fiscalDate(i.date)} — {i.asset.toUpperCase()} : {tr(i.reason)} <button className="linklike" onClick={() => navigate("transactions/edit/" + encodeURIComponent(i.txId))}>{tr("Corriger cette transaction")}</button></li>)}
              {d.inputWarnings.length > 8 && <li>{tr("… et {0} autres opérations", d.inputWarnings.length - 8)}</li>}
              {d.nearbyPrices.length > 0 && <li>{tr("{0} cours pris au dernier jour connu (3 jours avant au plus) : {1}", d.nearbyPrices.length, [...new Set(d.nearbyPrices.map((n) => n.asset))].slice(0, 6).join(", "))}</li>}
            </ul>
          </details>
        )}
      </section>

      <ChecksPanel year={year} missingVgp={missing.length} unpricedRewards={d.income.unpriced} review={(txs.data ?? []).filter((t) => t.status === "NEEDS_REVIEW" && yearOf(t.timestamp) <= year).length} missingCost={missingCost.data?.size ?? 0} blocked={d.inputIssues.length > 0} />

      {(d.income.count > 0 || ask) && <RewardsChoice year={year} d={d} other={other.data} tmi={tmi} setTmi={setTmi} />}

      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 className="panel-title">{tr("Comptes étrangers — 3916-bis")}</h2>
        <p className="muted">{tr("Orbit classe les plateformes connues d'après la société qui tient les comptes cette année-là ({0}). Vérifie-la dans tes conditions générales : c'est elle qui compte.", tr(PLATFORMS_3916_CHECKED))}</p>
        <button type="button" className="btn btn-sm no-print" style={{ marginBottom: 12 }} onClick={() => navigate("wallets")}>{tr("Ajouter un compte absent dans Wallets")}</button>
        {!d.accountCandidates.length && <p className="faint">{tr("Aucun compte de plateforme dans Orbit.")}</p>}
        {d.accountCandidates.map(a => <TaxAccountRow key={a.id + JSON.stringify(a)} a={a} />)}
        {d.unclassifiedAccounts.length > 0 && <p className="notice">{tr("{0} compte(s) à vérifier avant de déclarer.", d.unclassifiedAccounts.length)}</p>}
      </section>
      {(d.giftsOut.length > 0 || d.giftsReceived.length > 0) && <section className="panel" style={{ marginBottom: 16 }}>
        <h2 className="panel-title">{tr("Dons — hors plus-values")}</h2>
        <p className="muted">{tr("Les droits de donation éventuels sont à vérifier séparément.")}</p>
        {d.giftsReceived.map(g => <div key={g.txId} className="row"><span>{fiscalDate(g.date)} · {g.asset} · {tr("Don reçu")}</span><span>{g.value ? money(Dec.from(g.value), currency) : "—"}</span><button className="btn btn-sm" onClick={() => navigate("transactions/edit/" + encodeURIComponent(g.txId))}>{tr("Modifier")}</button></div>)}
        {d.giftsOut.map(g => <div key={g.txId} className="row"><span>{fiscalDate(g.date)} · {g.asset} · {tr("Don fait")} : {money(g.price, currency)} · {tr("Fraction de capital retirée")} : {g.fraction ? money(g.fraction, currency) : "—"}</span><label className="field"><span>{tr("Valeur globale du portefeuille")}</span><VgpInput txId={g.txId} /></label></div>)}
      </section>}

      {/* To-do */}
      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 className="panel-title">{tr("Ta liste à faire ")}<small>{done}/{todos.length}{tr(" fait")}{done > 1 ? "s" : ""}</small></h2>
        <div className="rows">
          {todos.map((t) => (
            <div className="row tax-todo" key={t.id} style={{ alignItems: "flex-start", opacity: isDone(t.id) ? 0.6 : 1 }}>
              <input type="checkbox" checked={isDone(t.id)} onChange={() => toggle(t.id)} aria-label={tr("Marquer « {0} » comme fait", t.title)} style={{ marginTop: 4 }} />
              <div className="grow" style={{ whiteSpace: "normal" }}>
                <strong style={{ textDecoration: isDone(t.id) ? "line-through" : undefined }}>{tr(t.title)}</strong>
                {t.when === "declaration" && ph.step === 2 && !isDone(t.id) && <span className="chip review" style={{ marginLeft: 8 }}>{tr("à faire maintenant")}</span>}
                <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>{t.why}</p>
                {t.actions && (
                  <div className="btn-row no-print" style={{ marginTop: 8 }}>
                    {t.actions.map((a) => (
                      <button key={a.label} className="btn btn-sm" disabled={busy} onClick={async () => { setBusy(true); try { await a.run(); } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); } }}>
                        {busy ? <Spinner /> : a.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Déclarer pas à pas (impots.gouv.fr), valeurs à copier */}
      {ready && <DeclarationGuide g={{
        year, totalCessions: d.totalCessions, lines: d.lines, exempt: d.exempt, net: d.net, pfu: d.pfu, bareme, tmi,
        incomeMode: d.income.mode === "income" ? "income" : "zero", incomeValue: d.income.value, incomeCount: d.income.count,
        exchanges: d.exchanges,
      }} />}

      {/* Flat tax ou barème */}
      {ready && year >= 2023 && d.lines.length > 0 && !d.exempt && d.net.isPos() && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <h2 className="panel-title">{tr("Flat tax ou barème ?")}</h2>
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
        </section>
      )}

      {/* Simulateur : « et si je vendais ? » (année en cours) */}
      {ready && year === yearOf(new Date()) && <SaleSimulator tmi={tmi} />}

      {/* Détail 2086 */}
      {d.lines.length > 0 && !(ask && d.complete) && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <h2 className="panel-title">{tr("Annexe 2086 — tes cessions de ")}{year}</h2>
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
                  ["216", (l) => money(l.l216, currency)], ["217", (l) => money(l.l217, currency)], ["218", (l) => money(l.l218, currency)],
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
        </section>
      )}

      {ready && <DossierPanel year={year} />}

      <TipsPanel year={year} />

      <p className="faint" style={{ fontSize: 12 }}>{tr("Estimation indicative, pas un conseil fiscal. Les règles évoluent : vérifie sur")}{" "}
        <a href={LINKS.faq} onClick={(e) => { e.preventDefault(); void openExternal(LINKS.faq); }}>{tr("la page officielle d'impots.gouv.fr")}</a>{tr(". Pour une activité de trading habituelle ou des montants importants, consulte un professionnel.")}</p>
    </div>
  );
}

type Report = Awaited<ReturnType<ReturnType<typeof useApp>["app"]["taxReport"]>>;

/**
 * Rewards de staking : à 0 € ou en revenus ? Les deux méthodes, calculées sur tes vrais chiffres
 * de l'année, côte à côte ; un clic choisit (et tout le reste de la page suit).
 */
function RewardsChoice({ year, d, other, tmi, setTmi }: { year: number; d: Report; other: Report | null; tmi: number; setTmi: (n: number) => void }) {
  const { app } = useApp();
  const currency = "EUR";
  const zero = d.income.mode === "zero" ? d : other;
  const inc = d.income.mode === "income" ? d : other;
  const pvTax = (r: Report) => (r.exempt || !r.net.isPos() ? Dec.ZERO : r.pfu);
  const card = (mode: "zero" | "income", r: Report | null) => {
    const on = !d.income.choiceNeeded && d.income.mode === mode;
    const total = r ? pvTax(r).add(mode === "income" ? r.income.estimate(tmi) : Dec.ZERO) : null;
    return (
      <button type="button" className={"tax-choice" + (on ? " on" : "")} aria-pressed={on} onClick={() => { if (!on) void app.setSetting("tax_rewards_mode", mode); }}>
        <span className="tax-choice-head"><span className="radio" aria-hidden="true" />{mode === "zero" ? tr("À 0 € — imposés seulement quand tu vends") : tr("En revenus — imposés à la réception")}</span>
        <span className="muted tax-choice-why">{mode === "zero"
          ? tr("L’administration classe le staking en BNC à sa mise à disposition ; ce choix s’en écarte. Le mode 0 € ne garantit pas une absence d’impôt à réception.")
          : tr("Revenus non commerciaux (BNC), case 5KU : déclarés chaque année pour leur valeur le jour de la réception, avec 34 % d'abattement. En échange, cette valeur s'ajoute à ton prix d'acquisition : tes ventes futures sont moins taxées.")}</span>
        {r && !r.complete ? <span className="muted">{tr("Calcul fiscal incomplet")}</span> : r ? (
          <span className="tax-choice-nums">
            <span>{tr("Plus-value {0} : ", year)}<strong>{r.lines.length ? money(r.net, currency, { sign: true }) : tr("aucune vente")}</strong></span>
            {mode === "income" && <span>{tr("Revenus de staking (5KU) : ")}<strong>{money(r.income.value, currency)}</strong></span>}
            <span>{tr("Impôt estimé {0} : ", year)}<strong>{money(total!, currency)}</strong></span>
          </span>
        ) : <span className="faint">{tr("Calcul…")}</span>}
      </button>
    );
  };
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <h2 className="panel-title">{tr("Tes rewards de staking : comment les déclarer ?")} <small>{tr("{0} reçus en {1}, valeur à la réception {2}", d.income.count, year, money(d.income.value, currency))}</small></h2>
      {d.income.choiceNeeded && <p style={{ margin: "0 0 10px" }}>{tr("À toi de choisir : Orbit ne décide pas à ta place. Tu pourras changer d'avis à tout moment.")}</p>}
      <div className="tax-choices">{card("income", inc)}{card("zero", zero)}</div>
      <div className="btn-row" style={{ marginTop: 10, flexWrap: "wrap" }}>
        <span className="muted" style={{ fontSize: 13 }}>{tr("Ta tranche marginale d'imposition (pour l'estimation des revenus) :")}</span>
        <select className="input" style={{ width: "auto" }} value={tmi} onChange={(e) => setTmi(Number(e.target.value))}>{[0, 11, 30, 41, 45].map((x) => <option key={x} value={x}>{x} %</option>)}</select>
      </div>
      <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{tr("Le réglage s’applique à tout l’historique. Le staking relève des BNC selon l’administration. Estimation micro-BNC : base après abattement de 34 % (minimum 305 €) × (tranche + prélèvements sociaux).")}</p>
    </section>
  );
}

/** Ce qui peut fausser le calcul, avec où le corriger : à vérifier avant de déclarer. */
function ChecksPanel({ year, missingVgp, unpricedRewards, review, missingCost, blocked }: { blocked: boolean; year: number; missingVgp: number; unpricedRewards: number; review: number; missingCost: number }) {
  const { navigate, app, toast } = useApp();
  const fetchRewardPrices = async () => {
    const need = (await app.activeTransactions()).filter((t) => (t.type === "STAKING_REWARD" || t.type === "AIRDROP") && !t.fiatValue && yearOf(t.timestamp) === year);
    toast(tr("Recherche des cours de {0} reward(s)… le calcul se met à jour tout seul.", need.length));
    await app.valueInBackground(need);
  };
  const items = [
    review > 0 && { text: tr("{0} transaction(s) « à vérifier » jusqu'à fin {1} : Orbit n'a pas pu deviner seul ce qu'elles sont (achat, transfert, swap…).", review, year), go: () => navigate("transactions"), label: tr("Les voir") },
    missingCost > 0 && { text: tr("{0} token(s) dont le prix d'achat est inconnu (reçus d'un exchange sans relevé, par exemple) : ton prix d'acquisition est peut-être trop bas.", missingCost), go: () => navigate("transactions"), label: tr("Importer un relevé") },
    missingVgp > 0 && { text: tr("{0} vente(s) sans valeur de portefeuille calculée : indique-la dans le tableau 2086 plus bas.", missingVgp), go: null, label: "" },
    unpricedRewards > 0 && { text: tr("{0} reward(s) de {1} sans cours connu : leur valeur n'est pas comptée (Orbit réessaie tout seul régulièrement).", unpricedRewards, year), go: () => void fetchRewardPrices(), label: tr("Chercher les cours maintenant") },
  ].filter(Boolean) as { text: string; go: (() => void) | null; label: string }[];
  // déjà listé juste au-dessus : pas de « rien à corriger » à côté
  if (!items.length && blocked) return null;
  if (!items.length) return (
    <section className="panel tax-checks ok" style={{ marginBottom: 16 }}><span className="gain">✓</span> {tr("Rien à corriger : toutes les opérations jusqu'à fin {0} sont identifiées et valorisées.", year)}</section>
  );
  return (
    <section className="panel tax-checks" style={{ marginBottom: 16 }}>
      <h2 className="panel-title">{tr("Avant de déclarer, à vérifier")} <small>{tr("ce qui peut fausser le calcul")}</small></h2>
      <ul>{items.map((it) => <li key={it.text}>{it.text}{it.go && <> <button type="button" className="linklike" onClick={it.go}>{it.label}</button></>}</li>)}</ul>
      {review > 0 && <ReviewWizard year={year} />}
    </section>
  );
}

function TaxAccountRow({ a }: { a: TaxAccount & { id: string; name: string; auto: boolean; platform: Platform3916 | null; selfCustody: boolean; firstOperation: string | null } }) {
  const { app, toast } = useApp();
  const [draft, setDraft] = useState<TaxAccount>({ status: a.status, opened: a.opened, closed: a.closed });
  const [edit, setEdit] = useState(false);
  const save = async (x: TaxAccount) => { try { await app.setTaxAccount(a.id, x); setEdit(false); toast(tr("Enregistré")); } catch (e) { toast(tr((e as Error).message), true); } };
  const who = a.platform?.entity ? `${a.platform.entity}${a.platform.country ? `, ${tr(a.platform.country)}` : ""}` : null;
  const binance = a.platform?.brand === "Binance";
  const text = a.status === "foreign" ? (who && a.auto ? tr("À déclarer : compte étranger ({0}).", who) : tr("À déclarer : compte étranger."))
    : a.status === "other" ? (a.selfCustody ? tr("Rien à déclarer : c'est un wallet que tu contrôles.") : who && a.auto ? tr("Rien à déclarer : société française ({0}).", who) : tr("Rien à déclarer."))
    : binance ? tr("Quelle société est nommée dans tes conditions générales Binance ?") : tr("Où est la société qui tient ce compte ? C'est écrit dans ses conditions générales.");
  return <div className="tax-account">
    <div className="tax-account-head">
      <span className="grow"><strong>{a.name}</strong><span className="muted">{text}</span>
        {a.status === "foreign" && !edit && !a.opened && <span className="faint">{a.firstOperation ? tr("Date d'ouverture à compléter (première opération : {0}).", fiscalDate(a.firstOperation)) : tr("Date d'ouverture à compléter.")}</span>}</span>
      {a.status !== "unknown" && !edit && <button className="btn btn-sm no-print" aria-label={tr("Modifier {0}", a.name)} onClick={() => { setDraft({ status: a.status, opened: a.opened, closed: a.closed }); setEdit(true); }}>{tr("Modifier")}</button>}
    </div>
    {a.status === "unknown" && <div className="btn-row no-print" style={{ marginTop: 8 }}>
      <button className="btn btn-sm" onClick={() => void save({ ...draft, status: "other" })}>{binance ? tr("Binance France SAS") : tr("En France")}</button>
      <button className="btn btn-sm" onClick={() => void save({ ...draft, status: "foreign" })}>{binance ? tr("Une autre société") : tr("À l'étranger")}</button>
      <button className="btn btn-sm" onClick={() => void save({ ...draft, status: "foreign" })}>{tr("Je ne sais pas : le déclarer")}</button>
    </div>}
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
/** Token dont le cours est introuvable le jour d'une vente : il y a toujours une réponse possible. */
function MissingPrice({ sale, p }: { sale: string; p: { asset: string; symbol: string; last: { price: Dec; date: string } | null } }) {
  const { app } = useApp();
  const [v, setV] = useState("");
  const amount = parseTaxPortfolioValue(v);
  return (
    <div className="missing-price">
      <span>{tr("{0} : quel prix ce jour-là ?", p.symbol.toUpperCase())}</span>
      <span className="btn-row">
        {p.last && <button className="btn btn-sm" onClick={() => void app.setTaxPrice(p.asset, { kind: "last" })}>{tr("Dernier cours connu : {0} ({1})", formatUnit(p.last.price.toNumber(), "EUR", { precise: true }), fiscalDate(p.last.date))}</button>}
        <button className="btn btn-sm" onClick={() => void app.setTaxPrice(p.asset, { kind: "zero" })}>{tr("Il ne valait plus rien")}</button>
        <input className="input" style={{ width: 130, padding: "4px 6px" }} inputMode="decimal" aria-label={tr("Prix d'un token en euros")} placeholder={tr("prix de 1 token, €")} value={v} onChange={(e) => setV(e.target.value)} />
        <button className="btn btn-sm" disabled={!amount} onClick={() => amount && void app.setTaxPrice(p.asset, { kind: "value", price: amount.toString() }, sale)}>{tr("OK")}</button>
      </span>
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
 * « Imprimer le récapitulatif » : le RAPPORT FISCAL de l'année (PDF, adresses masquées) — déclaration,
 * annexe 2086, comptes à déclarer, rewards, futures, soldes au 31/12, méthode — et non une copie de
 * l'écran. Navigateur : ouvert dans un onglet (impression depuis le lecteur PDF) ; application :
 * enregistré puis ouvert dans le lecteur PDF de l'ordinateur.
 */
function PrintSummary({ year }: { year: number }) {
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
  return <button className="btn" disabled={busy} onClick={() => void run()} title={tr("Le rapport fiscal de l'année (PDF) : ce qu'il faut déclarer, ventes, comptes, futures, soldes au 31/12 et méthode de calcul")}>{busy ? <Spinner /> : tr("Imprimer le récapitulatif")}</button>;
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
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-title">
        <span>{tr("Ton rapport fiscal ")}{year} <small>{tr("ce qu'il faut déclarer, et ce que l'administration peut demander lors d'un contrôle · ")}<HowLink to="dossier" /></small></span>
        <span className="btn-row">
          <span className="seg" role="group" aria-label={tr("Mes adresses publiques")} title={tr("Une adresse publique permet à n'importe qui de voir tout ton historique sur la blockchain")}>
            <button className={masked ? "on" : ""} onClick={() => setMasked(true)}>{tr("Adresses masquées")}</button>
            <button className={masked ? "" : "on"} onClick={() => setMasked(false)}>{tr("Adresses visibles")}</button>
          </span>
          <button className="btn btn-primary" disabled={!!busy} onClick={() => run("pdf")}>{busy === "pdf" ? <Spinner /> : tr("Rapport PDF {0}", year)}</button>
          <button className="btn" disabled={!!busy} onClick={() => run("zip")} title={tr("Le rapport PDF + les tableaux détaillés (pour un comptable) + tes relevés d'origine")}>{busy === "zip" ? <Spinner /> : tr("Dossier complet (.zip)")}</button>
        </span>
      </div>
      <div className="dossier-grid">
        {items.map(([k, v]) => <div key={k}><strong>{tr(k)}</strong><span className="muted"> · {v}</span></div>)}
      </div>
      <p className="faint" style={{ fontSize: 12, marginBottom: 0 }}>
        <strong>{tr("Rapport PDF")}</strong>{tr(" : ce que tu dois déclarer et les justificatifs, expliqués simplement — à lire, imprimer ou montrer.")}<strong>{tr(" Dossier complet")}</strong>{tr(" : le même PDF, plus les tableaux détaillés (pour un comptable ou si l'administration demande les données) et tes relevés d'origine.")}{masked
          ? <> <strong>{tr("Adresses masquées")}</strong>{tr(" : tes adresses deviennent « Adresse n°… », sans hash ni lien d'explorateur, et tes relevés d'origine ne sont pas joints. Idéal pour partager un document.")}</>
          : <> <strong>{tr("Adresses visibles")}</strong>{tr(" : version complète, avec tes adresses, les hashes et tes relevés d'origine. Ta meilleure preuve en cas de contrôle : garde-la pour toi.")}</>}
        {" "}{tr("Tes wallets personnels (Keplr, Ledger, MetaMask…) n'ont pas à être déclarés : les comptes étrangers concernés se déclarent (3916-bis). Conserve ces documents au moins 3 ans. Pour que tes relevés y soient joints : Transactions → Importer un relevé → Tes imports → « Joindre le fichier d'origine ».")}</p>
    </section>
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
    <section className="panel" style={{ marginBottom: 16 }} aria-label={tr("Tips reçus")}>
      <h2 className="panel-title">{tr("Tips reçus en ")}{year} <small>{tr("dons reçus sur ton wallet de tips")}</small></h2>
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
    </section>
  );
}
