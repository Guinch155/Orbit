/**
 * « Mes versements » : les euros mis de ta poche (liquide, virements…), à la date où tu les as mis.
 * Ils n'ajoutent RIEN au portefeuille : ils s'ajoutent à « Tu as versé » (ou remplacent les achats nets si la liste est complète).
 */
import { useRef, useState } from "react";
import { Dec } from "../core/decimal/decimal";
import { useApp, useData } from "./context";
import { Modal } from "./components";
import { money, pct, tone, date } from "./format";
import { tr, decimalInput } from "./i18n";
import { detectDecimalSeparator, detectUsDates, parseDate, parseNumber, type Cell, type ColumnMapping } from "../services/import/importer";

/** Tableau (CSV, Excel…) de versements → liste { date, montant } ; colonnes devinées si besoin. */
export function gridToContributions(grid: Cell[][], mapping: ColumnMapping = {}): { date: string; amount: string; note: string }[] {
  if (grid.length < 2) return [];
  // ligne d'en-tête : la première qui contient « date »
  const hi = Math.max(0, grid.findIndex((r) => r.some((c) => /date/i.test(String(c ?? "")))));
  const head = (grid[hi] ?? []).map((c) => String(c ?? "").toLowerCase());
  const rows = grid.slice(hi + 1).filter((r) => r.some((c) => String(c ?? "").trim()));
  const col = (re: RegExp) => head.findIndex((h) => re.test(h));
  const dc = mapping.date ?? col(/date/);
  let ac = mapping.total ?? col(/montant|amount|somme|total|valeur|value|€|eur\b/);
  if (ac < 0) ac = mapping.quantity ?? head.findIndex((_, i) => i !== dc && rows.some((r) => /\d/.test(String(r[i] ?? ""))));
  const nc = col(/note|libell|commentaire|description|exchange|plateforme|banque/);
  if (dc < 0 || ac < 0) return [];
  const sep = detectDecimalSeparator(rows.map((r) => r[ac]));
  const us = detectUsDates(rows.map((r) => r[dc]));
  const out: { date: string; amount: string; note: string }[] = [];
  for (const r of rows) {
    const d = parseDate(r[dc], us);
    const n = parseNumber(String(r[ac] ?? "").replace(/[€\s]/g, ""), sep);
    if (!d || !n || n.isZero()) continue;
    out.push({ date: d.slice(0, 10), amount: n.abs().toString(), note: nc >= 0 ? String(r[nc] ?? "").slice(0, 120) : "" });
  }
  return out;
}

export function ContributionsModal({ onClose }: { onClose: () => void }) {
  const { app, toast, navigate } = useApp();
  const list = useData(() => app.contributions());
  const rep = useData(() => app.contributionReport(), [list.data]);
  const settings = useData(() => app.settings());
  const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
  const [d, setD] = useState(today);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const reset = () => { setD(today()); setAmount(""); setNote(""); setEditing(null); };
  const save = async (remove = false, id = editing) => {
    if (busy || !list.data) return;
    const n = Dec.tryFrom(amount.replace(/\s/g, "").replace(",", "."));
    if (!remove && (!n?.isPos() || !d || d > today())) return toast(tr("Indique une date passée ou du jour et un montant positif."), true);
    if (remove && !confirm(tr("Supprimer ce versement ? Les achats et les soldes resteront inchangés."))) return;
    setBusy(true);
    try {
      const current = await app.contributions();
      if (id && !current.some(c => c.id === id)) { list.reload(); reset(); return; }
      const updated = { date: d, amount: n!, note };
      await app.setContributions(remove ? current.filter(c => c.id !== id)
        : id ? current.map(c => c.id === id ? { ...updated, id } : c)
        : [...current, updated]);
      if (!remove || editing === id) reset();
      list.reload();
      toast(remove ? tr("Versement supprimé") : tr("Versement enregistré"));
    } catch (e) { toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  const r = rep.data;
  return (
    <Modal title={tr("Mes versements")} onClose={onClose}>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{tr("Un versement s'ajoute à « Tu as versé ». N'indique que l'argent absent de tes achats : un virement qui a payé un achat déjà suivi serait compté deux fois. Tes tokens et ta fiscalité ne changent pas.")}</p>
      <label className="field" style={{ marginBottom: 14 }}>
        <span>{tr("Comment compter cette liste")}</span>
        <select className="input" disabled={!settings.data} value={settings.data?.contribution_base === "replace" ? "replace" : "add"}
          onChange={e => void app.setSetting("contribution_base", e.target.value)}>
          <option value="add">{tr("L'ajouter à mes achats (conseillé)")}</option>
          <option value="replace">{tr("Liste complète : elle remplace mes achats")}</option>
        </select>
      </label>
      {r && !r.replace && r.net.isPos() && r.added.mul("2").gt(r.net) && (
        <p className="gap-dup-note" style={{ fontSize: 13 }}>{tr("Tes versements ({0}) sont élevés par rapport à tes achats ({1}). S'ils les ont payés, choisis « Liste complète » pour ne pas les compter deux fois.", money(r.added, "EUR"), money(r.net, "EUR"))}</p>
      )}
      {r && (
        <div className="contrib-sum">
          <div><span className="muted">{tr("Mis de ta poche")}</span><strong>{money(r.total, "EUR")}</strong>{!r.replace && <span className="faint" style={{ fontSize: 12 }}>{tr("{0} d'achats + {1} de versements", money(r.net, "EUR"), money(r.added, "EUR"))}</span>}</div>
          <div><span className="muted">{tr("Valeur aujourd'hui")}</span><strong>{money(r.value, "EUR")}</strong>{r.cash.length > 0 && <span className="faint" style={{ fontSize: 12 }}>{tr("dont {0} en euros sur {1}", money(r.cashTotal, "EUR"), r.cash.map((c) => c.name).join(", "))}</span>}</div>
          <div><span className="muted">{tr("Résultat")}</span><strong className={tone(r.result)}>{r.result.isPos() ? "+" : ""}{money(r.result, "EUR")}{r.pct ? ` (${pct(r.pct, { sign: true })})` : ""}</strong></div>
        </div>
      )}
      {r && r.years.length > 0 && (
        <div className="table-wrap" style={{ marginBottom: 12 }}>
          <table>
            <thead><tr><th>{tr("Fin d'année")}</th><th className="right">{tr("Versé (cumulé)")}</th><th className="right">{tr("Valeur")}</th><th className="right">{tr("Résultat")}</th></tr></thead>
            <tbody>{r.years.map((y) => (
              <tr key={y.year}>
                <td>{y.year === new Date().getFullYear() ? tr("{0} (aujourd'hui)", y.year) : y.year}</td>
                <td className="right">{money(y.versed, "EUR")}</td>
                <td className="right">{y.value ? money(y.value, "EUR") : "—"}</td>
                <td className={"right " + (y.result ? tone(y.result) : "")}>{y.result ? `${y.result.isPos() ? "+" : ""}${money(y.result, "EUR")}` : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="btn-row" style={{ flexWrap: "wrap", gap: 8 }}>
        <input className="input" type="date" max={today()} value={d} onChange={(e) => setD(e.target.value)} aria-label={tr("Date du versement")} style={{ maxWidth: 160 }} />
        <input ref={field} className="input" inputMode="decimal" placeholder={tr("Montant en €")} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={tr("Montant en euros")} style={{ maxWidth: 130 }} />
        <input className="input" placeholder={tr("Note (facultatif)")} value={note} onChange={(e) => setNote(e.target.value)} aria-label={tr("Note")} style={{ maxWidth: 200 }} />
        <button className="btn btn-primary" disabled={busy || !list.data} onClick={() => void save()}>{editing ? tr("Enregistrer") : tr("Ajouter")}</button>
        {editing && <button className="btn" onClick={reset}>{tr("Annuler")}</button>}
      </div>
      <p className="faint" style={{ fontSize: 12 }}>{tr("Tu as un tableau (Excel, CSV) de tes virements ?")} <button className="link-btn" onClick={() => { onClose(); navigate("import"); }}>{tr("Importe-le")}</button> {tr("puis choisis « Enregistrer comme mes versements ».")}</p>
      {(list.data ?? []).length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{tr("Date")}</th><th className="right">{tr("Montant")}</th><th>{tr("Note")}</th><th /></tr></thead>
            <tbody>{[...(list.data ?? [])].reverse().map((c) => (
              <tr key={c.id}>
                <td>{date(c.date + "T12:00:00.000Z")}</td>
                <td className="right">{money(c.amount, "EUR")}</td>
                <td className="muted">{c.note}</td>
                <td className="right"><div className="btn-row" style={{ flexWrap: "wrap" }}>
                  <button className="btn btn-sm" disabled={busy} onClick={() => {
                    setEditing(c.id); setD(c.date); setAmount(decimalInput(c.amount.toString())); setNote(c.note);
                    field.current?.focus(); field.current?.select();
                  }}>{tr("Modifier")}</button>
                  <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => void save(true, c.id)}>{tr("Supprimer")}</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

/** Lien « Mes versements » (tuile « Tu as versé »). */
export function ContributionsLink() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="tile-help faint"><button className="link-btn" onClick={() => setOpen(true)}>{tr("Mes versements (liquide, virements) →")}</button></div>
      {open && <ContributionsModal onClose={() => setOpen(false)} />}
    </>
  );
}
