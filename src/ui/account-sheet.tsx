import { useState } from "react";
import type { Platform3916 } from "../core/tax/platforms";
import type { TaxAccount } from "../core/tax/operations";
import { useApp } from "./context";
import { tr, lang } from "./i18n";

export type SheetAccount = TaxAccount & { id: string; name: string; platform: Platform3916 | null; firstOperation: string | null };
const frDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });

/** Une case du formulaire : libellé, valeur, bouton « Copier ». */
export function Field({ label, value, display }: { label: string; value: string; display?: string }) {
  const { toast } = useApp();
  const [ok, setOk] = useState(false);
  return (
    <div className="tg-field">
      <span className="tg-label">{label}</span>
      <span className="tg-value">{display ?? (value || "—")}</span>
      {value ? (
        <button type="button" className="btn btn-sm tg-copy" aria-label={tr("Copier : {0}", label)} onClick={async () => {
          try { await navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1500); }
          catch { toast(tr("Copie impossible : sélectionne la valeur à la main.")); }
        }}>{ok ? tr("Copié ✓") : tr("Copier")}</button>
      ) : <span />}
    </div>
  );
}

/** Case que seul l'utilisateur connaît : saisie une fois, retenue, puis copiable comme les autres. */
function Ask({ label, type, hint, onSave }: { label: string; type: "text" | "date"; hint?: string; onSave: (v: string) => Promise<void> }) {
  const [v, setV] = useState("");
  return (
    <div className="tg-field tg-ask">
      <label className="tg-label">{label}{hint && <span className="faint">{hint}</span>}
        <input className="input" type={type} value={v} autoComplete="off" spellCheck={false} onChange={(e) => setV(e.target.value)} /></label>
      <button type="button" className="btn btn-sm tg-copy" disabled={!v.trim()} onClick={() => void onSave(v.trim())}>{tr("Garder")}</button>
    </div>
  );
}

/**
 * Fiche 3916-bis d'un compte, dans l'ordre du formulaire (cadres 4.1, 4.2, 4.3 et 5). Une plateforme de la liste officielle
 * se choisit par son nom ; pour les autres, société, adresse et site se copient.
 */
export function AccountSheet({ a, year }: { a: SheetAccount; year: number }) {
  const { app, toast } = useApp();
  const p = a.platform, listed = p?.listed;
  const keep = async (x: Partial<TaxAccount>) => { try { await app.setTaxAccount(a.id, { status: "foreign", opened: a.opened, closed: a.closed, ...(a.ref ? { ref: a.ref } : {}), ...x }); } catch (e) { toast(tr((e as Error).message), true); } };
  const company = <>
    <Field label={tr("Nom de la société")} value={p?.entity ?? ""} display={p?.entity ?? tr("dans tes conditions générales")} />
    <Field label={tr("Adresse")} value={p?.address ?? ""} display={p?.address ?? tr("dans tes conditions générales")} />
    <Field label={tr("Pays")} value={p?.country ?? ""} display={p?.country ? tr(p.country) : tr("dans tes conditions générales")} />
    <Field label={tr("Site internet")} value={p?.url ?? ""} display={p?.url ?? "—"} />
  </>;
  return (
    <div className="tg-sheet">
      {a.ref ? <Field label={tr("Numéro de compte ou e-mail")} value={a.ref} /> : <Ask label={tr("Numéro de compte ou e-mail")} type="text" onSave={(ref) => keep({ ref })} />}
      {a.opened ? <Field label={tr("Date d’ouverture")} value={frDate(a.opened)} /> : <Ask label={tr("Date d’ouverture")} type="date" hint={a.firstOperation ? tr("au plus tard le {0}", frDate(a.firstOperation)) : undefined} onSave={(opened) => keep({ opened })} />}
      {a.closed && a.closed <= `${year}-12-31` && <Field label={tr("Date de clôture")} value={frDate(a.closed)} />}
      {listed ? <>
        <Field label={tr("Plateforme : choisis-la dans la liste du site")} value={listed.name} display={`${listed.name} (${listed.code})`} />
        {p?.entity && <details><summary className="muted">{tr("Le site demande la société ?")}</summary>{company}</details>}
      </> : company}
      <Field label={tr("Tu es")} value="" display={tr("titulaire en propre du compte")} />
      <Field label={tr("Usage")} value="" display={tr("personnel")} />
      {p?.note && <p className="muted" style={{ fontSize: 13, margin: "6px 0 0" }}>{lang() === "en" && p.noteEn ? p.noteEn : tr(p.note)}</p>}
      {!listed && p?.entity && year < 2026 && <p className="muted" style={{ fontSize: 13, margin: "6px 0 0" }}>{tr("Société de 2026 : pour {0}, vérifie celle de tes conditions générales de l'époque.", year)}</p>}
    </div>
  );
}

/** Une fiche à la fois quand il y a plusieurs éléments à recopier. */
export function Pager({ n, i, title, onMove, prev, next }: { n: number; i: number; title: string; onMove: (i: number) => void; prev: string; next: string }) {
  return <div className="tg-pager"><strong>{title}</strong>
    {n > 1 && <span className="btn-row"><button type="button" className="btn btn-sm" disabled={!i} aria-label={prev} onClick={() => onMove(i - 1)}>‹</button><button type="button" className="btn btn-sm" disabled={i === n - 1} aria-label={next} onClick={() => onMove(i + 1)}>›</button></span>}</div>;
}
