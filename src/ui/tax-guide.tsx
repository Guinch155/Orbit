import { useEffect, useState } from "react";
import type { Dec } from "../core/decimal/decimal";
import type { Form2086Line } from "../core/tax/france";
import { type Platform3916, PLATFORMS_3916_CHECKED } from "../core/tax/platforms";
import { useApp } from "./context";
import { openExternal } from "./open-external";
import { tr } from "./i18n";

/**
 * Fiscalité → « Déclarer pas à pas » : les écrans de impots.gouv.fr dans l'ordre, et à chaque
 * case la valeur à recopier avec un bouton « Copier ». Les montants sont en euros entiers (sans
 * centimes), comme le demande la déclaration. Chaque étape se coche (réglage tax_guide:<année>:<étape>).
 */
export interface GuideData {
  year: number;
  lines: Form2086Line[];
  exempt: boolean;
  totalCessions: Dec;
  net: Dec;
  pfu: Dec;
  bareme: Dec;
  tmi: number;
  incomeMode: "zero" | "income";
  incomeValue: Dec;
  incomeCount: number;
  exchanges: { id: string; name: string; opened: string; closed: string; platform: Platform3916 | null; firstOperation: string | null }[];
}

const euros = (x: Dec | null) => (x === null ? "" : String(Math.round(x.toNumber())));
const shown = (s: string) => (s ? Number(s).toLocaleString("fr-FR") + " €" : "—");
const frDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }) : "");

function Field({ label, value, display }: { label: string; value: string; display?: string }) {
  const { toast } = useApp();
  const [ok, setOk] = useState(false);
  return (
    <div className="tg-field">
      <span className="tg-label">{label}</span>
      <span className="tg-value">{display ?? (value || "—")}</span>
      {value ? (
        <button type="button" className="btn btn-sm tg-copy" onClick={async () => {
          try { await navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1500); }
          catch { toast(tr("Copie impossible : sélectionne la valeur à la main.")); }
        }}>{ok ? tr("Copié ✓") : tr("Copier")}</button>
      ) : <span />}
    </div>
  );
}

export function DeclarationGuide({ g }: { g: GuideData }) {
  const { app } = useApp();
  const [st, setSt] = useState<Record<string, boolean>>({});
  const [at, setAt] = useState<number | null>(null);
  const key = (id: string) => `tax_guide:${g.year}:${id}`;
  useEffect(() => {
    let alive = true;
    void app.settings().then((s) => { if (alive) setSt(Object.fromEntries(Object.entries(s).filter(([k]) => k.startsWith(`tax_guide:${g.year}:`)).map(([k, v]) => [k, v === "1"]))); });
    return () => { alive = false; };
  }, [app, g.year]);
  const done = (id: string) => !!st[key(id)];
  const toggle = (id: string) => { const v = !done(id); setSt((s) => ({ ...s, [key(id)]: v })); void app.setSetting(key(id), v ? "1" : "0"); };

  const taxable = g.lines.length > 0 && !g.exempt;
  const accounts = g.exchanges;
  const steps: { id: string; title: string; path: string; body: React.ReactNode }[] = [];

  steps.push({
    id: "open", title: tr("Ouvrir ta déclaration en ligne"),
    path: tr("impots.gouv.fr → Espace particulier → « Déclarer mes revenus »"),
    body: <>
      <p>{tr("Connecte-toi, vérifie tes informations personnelles, puis « Suivant ». Tes revenus habituels (salaires…) sont déjà pré-remplis : Orbit ne s'occupe que de la partie crypto.")}</p>
      <button className="btn btn-sm" onClick={() => openExternal("https://www.impots.gouv.fr/")}>{tr("Ouvrir impots.gouv.fr ↗")}</button>
    </>,
  });

  const boxes = [
    g.lines.length > 0 && tr("« Plus-values et gains divers » et « Le formulaire 2086 »"),
    accounts.length > 0 && tr("« Comptes, contrats ou placements à l'étranger »"),
    g.incomeMode === "income" && g.incomeCount > 0 && tr("« Revenus non commerciaux non professionnels »"),
  ].filter(Boolean) as string[];
  if (boxes.length) steps.push({
    id: "annexes", title: tr("Cocher les rubriques à remplir"),
    path: tr("Étape 3 « Revenus et charges » → « Déclarations annexes » / rubriques"),
    body: <><p>{tr("Coche :")}</p><ul>{boxes.map((b) => <li key={b}>{b}</li>)}</ul><p className="muted">{tr("Puis « Suivant » : le site ajoute les écrans correspondants.")}</p></>,
  });

  if (accounts.length) steps.push({
    id: "3916", title: tr("Déclarer tes comptes de plateformes (3916-bis) : {0}", accounts.map((a) => a.name).join(", ")),
    path: tr("« Comptes, contrats ou placements à l'étranger » → « Compte d'actifs numériques » → « Titulaire du compte » → « Ajouter »"),
    body: <>
      <p>{tr("Un formulaire par compte, même sans aucune vente, même clos dans l'année. Choisis la plateforme dans la liste du site si elle y est ; sinon « Autre organisme » et recopie les champs ci-dessous. Coche aussi la case 8UU (comptes à l'étranger) quand le site te la présente.")}</p>
      {accounts.map((a) => (
        <div key={a.id} className="tg-card">
          <strong>{a.name}</strong>
          {a.platform?.note && <p className={a.platform.declare === "yes" ? "muted" : "tg-warn"} style={{ fontSize: 13 }}>{tr(a.platform.note)}</p>}
          <Field label={tr("Organisme gestionnaire")} value={a.platform?.entity ?? ""} display={a.platform?.entity ?? tr("selon tes conditions générales")} />
          <Field label={tr("Adresse")} value={a.platform?.address ?? ""} display={a.platform?.address ?? tr("voir les mentions légales du site")} />
          <Field label={tr("Pays")} value={a.platform?.country ?? ""} />
          <Field label={tr("Site internet")} value={a.platform?.url ?? ""} />
          <Field label={tr("Numéro de compte")} value="" display={tr("ton identifiant ou l'e-mail du compte (dans l'application de la plateforme)")} />
          <Field label={tr("Date d’ouverture")} value={a.opened ? frDate(a.opened) : ""} display={a.opened ? frDate(a.opened) : a.firstOperation ? tr("à compléter (au plus tard le {0})", frDate(a.firstOperation)) : tr("à compléter")} />
          {a.closed && <Field label={tr("Date de clôture")} value={frDate(a.closed)} />}
          <Field label={tr("Usage")} value="" display={tr("privé")} />
        </div>
      ))}
      <p className="faint">{tr("Proposition d’après le nom du compte ({0}). Vérifie la société et le pays dans tes conditions générales.", PLATFORMS_3916_CHECKED)}</p>
    </>,
  });

  if (g.lines.length) steps.push({
    id: "2086", title: tr("Remplir l'annexe 2086 : {0} cession{1}", g.lines.length, g.lines.length > 1 ? "s" : ""),
    path: tr("Menu de gauche → « Annexe 2086 »"),
    body: <>
      <Field label={tr("51 · Total des cessions nettes")} value={euros(g.totalCessions)} display={shown(euros(g.totalCessions))} />
      <p className="muted" style={{ fontSize: 13 }}>{tr("Une colonne par cession, dans l’ordre ; vérifie les montants calculés par le site.")}</p>
      <SaleCards lines={g.lines} exempt={g.exempt} />
    </>,
  });

  if (taxable) {
    const best = g.pfu.lte(g.bareme) ? "pfu" : "bareme";
    steps.push({
      id: "3an", title: g.net.isPos() ? tr("Vérifier la case 3AN (plus-value)") : tr("Vérifier la case 3BN (moins-value)"),
      path: tr("« Suivant » jusqu'aux cases 3AN / 3BN (déclaration 2042-C)"),
      body: <>
        <Field label={g.net.isPos() ? "3AN" : "3BN"} value={euros(g.net.abs())} display={shown(euros(g.net.abs()))} />
        <p className="muted" style={{ fontSize: 13 }}>{tr("En ligne, le montant est reporté tout seul depuis l'annexe 2086 : vérifie qu'il correspond. Une moins-value s'écrit en 3BN, sans signe moins.")}</p>
        {g.year >= 2023 && g.net.isPos() && <p className={best === "bareme" ? "tg-warn" : "muted"} style={{ fontSize: 13 }}>{best === "bareme"
          ? tr("Avec ta tranche à {0} %, le barème coûterait moins cher que la flat tax : coche la case 3CN. Attention, cette option vaut pour TOUS tes revenus du capital de l'année (intérêts, dividendes…).", g.tmi)
          : tr("La flat tax est la plus avantageuse avec ta tranche à {0} % : ne coche pas la case 3CN.", g.tmi)}</p>}
      </>,
    });
  }

  if (g.incomeMode === "income" && g.incomeCount > 0) steps.push({
    id: "5ku", title: tr("Déclarer tes revenus de staking (case 5KU)"),
    path: tr("« Revenus non commerciaux non professionnels » → « Régime déclaratif spécial ou micro-BNC » → case 5KU"),
    body: <>
      <Field label="5KU" value={euros(g.incomeValue)} display={shown(euros(g.incomeValue))} />
      <p className="muted" style={{ fontSize: 13 }}>{tr("Montant brut : l'administration applique elle-même l'abattement de 34 %.")}</p>
    </>,
  });

  steps.push({
    id: "sign", title: tr("Vérifier le récapitulatif et signer"),
    path: tr("Dernière étape « Récapitulatif » → « Signer ma déclaration »"),
    body: <p>{tr("Relis les cases applicables, signe, puis télécharge l’accusé de réception. Garde-le avec ton rapport fiscal Orbit.")}</p>,
  });

  const n = steps.filter((x) => done(x.id)).length;
  const next = steps.findIndex((x) => !done(x.id));
  const cur = Math.min(at ?? (next < 0 ? steps.length - 1 : next), steps.length - 1), step = steps[cur]!;
  const finish = () => { if (!done(step.id)) toggle(step.id); setAt(Math.min(cur + 1, steps.length - 1)); };
  return (
    <section className="tax-guide" aria-label={tr("Déclarer pas à pas")}>
      <div className="tg-dots" role="list" aria-label={tr("Étapes")}>{steps.map((x, i) => <button key={x.id} type="button" role="listitem" className={"tg-dot" + (i === cur ? " on" : "") + (done(x.id) ? " done" : "")} aria-label={`${i + 1}. ${x.title}`} aria-current={i === cur ? "step" : undefined} onClick={() => setAt(i)}><span>{done(x.id) ? "✓" : i + 1}</span></button>)}</div>
      {n === steps.length && cur === steps.length - 1 && <p className="gain" style={{ margin: 0 }}>{tr("C'est terminé, ta déclaration est faite.")}</p>}
      <h3 className="tg-title">{step.title}</h3>
      <p className="tg-path">{step.path}</p>
      <div className="tg-body">{step.body}</div>
      <div className="btn-row tg-nav">
        {cur > 0 && <button type="button" className="btn" onClick={() => setAt(cur - 1)}>{tr("Retour")}</button>}
        <button type="button" className="btn btn-primary" onClick={finish}>{cur === steps.length - 1 ? tr("C'est signé") : tr("C'est fait, suivant")}</button>
      </div>
      <p className="faint" style={{ fontSize: 12, margin: 0 }}>{tr("Noms des écrans : déclaration en ligne de 2026, ils peuvent changer un peu d'une année à l'autre.")}</p>
    </section>
  );
}

/** Une vente à la fois : avec 40 ventes, on recopie la bonne colonne sans se perdre. */
function SaleCards({ lines, exempt }: { lines: Form2086Line[]; exempt: boolean }) {
  const [k, setK] = useState(0);
  const i = Math.min(k, lines.length - 1), l = lines[i]!;
  return <div className="tg-card">
    <div className="tg-pager"><strong>{lines.length > 1 ? tr("Cession {0} sur {1}", i + 1, lines.length) : tr("Cession {0}", 1)}</strong>
      {lines.length > 1 && <span className="btn-row"><button type="button" className="btn btn-sm" disabled={!i} aria-label={tr("Cession précédente")} onClick={() => setK(i - 1)}>‹</button><button type="button" className="btn btn-sm" disabled={i === lines.length - 1} aria-label={tr("Cession suivante")} onClick={() => setK(i + 1)}>›</button></span>}</div>
          {!exempt && <><Field label="211 · Date" value={frDate(l.l211)} />
          <Field label={tr("212 · Valeur globale du portefeuille")} value={euros(l.l212)} display={l.l212 ? shown(euros(l.l212)) : tr("à compléter plus bas")} /></>}
          <Field label={tr("213 · Prix de cession")} value={euros(l.l213)} display={shown(euros(l.l213))} />
          <Field label={tr("214 · Frais de cession")} value={euros(l.l214)} display={shown(euros(l.l214))} />
          <Field label={tr("215 · Prix net de frais")} value={euros(l.l215)} display={shown(euros(l.l215))} />
          <Field label={tr("216 · Soulte (échange avec complément en euros)")} value={euros(l.l216)} display={shown(euros(l.l216))} />
          <Field label={tr("217 · Prix net de soulte")} value={euros(l.l217)} display={shown(euros(l.l217))} />
          <Field label={tr("218 · Prix net de frais et de soulte")} value={euros(l.l218)} display={shown(euros(l.l218))} />
          {!exempt && <><Field label={tr("220 · Prix total d'acquisition")} value={euros(l.l220)} display={shown(euros(l.l220))} />
          <Field label={tr("221 · Fractions déjà imputées")} value={euros(l.l221)} display={shown(euros(l.l221))} />
          <Field label={tr("223 · Prix total d'acquisition net")} value={euros(l.l223)} display={shown(euros(l.l223))} />
          <Field label={tr("224 · Plus ou moins-value")} value={euros(l.l224)} display={l.l224 ? shown(euros(l.l224)) : "—"} /></>}
  </div>;
}
