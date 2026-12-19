/**
 * « Mes versements » : les euros mis de ta poche (liquide, virements…), à la date où tu les as mis.
 * Ils n'ajoutent RIEN au portefeuille : seulement une référence pour voir ton résultat réel au fil des années.
 */
import { useState } from "react";
import { Dec } from "../core/decimal/decimal";
import { useApp, useData } from "./context";
import { Modal } from "./components";
import { money, pct, tone, date } from "./format";
import { tr } from "./i18n";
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
  const [d, setD] = useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const save = async (next: { id?: string; date: string; amount: Dec | string; note?: string }[]) => {
    await app.setContributions(next);
    list.reload();
  };
  const add = async () => {
    const n = Dec.tryFrom(amount.replace(/\s/g, "").replace(",", "."));
    if (!n || !n.isPos() || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return toast(tr("Indique une date et un montant en euros"), true);
    await save([...(list.data ?? []), { date: d, amount: n, note }]);
    setAmount(""); setNote("");
  };
  const r = rep.data;
  return (
    <Modal title={tr("Mes versements")} onClose={onClose}>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{tr("Les euros que tu as mis de ta poche (liquide, virements…), à la date où tu les as mis. Ils n'ajoutent rien à ton portefeuille : ils servent seulement à voir ton résultat réel, au total et année par année.")}</p>
      {r && (
        <div className="contrib-sum">
          <div><span className="muted">{tr("Mis de ta poche")}</span><strong>{money(r.total, "EUR")}</strong></div>
          <div><span className="muted">{tr("Valeur aujourd'hui")}</span><strong>{money(r.value, "EUR")}</strong>{r.cash.length > 0 && <span className="faint" style={{ fontSize: 12 }}>{tr("dont {0} en euros sur {1}", money(Dec.sum(r.cash.map((c) => c.amount)), "EUR"), r.cash.map((c) => c.name).join(", "))}</span>}</div>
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
        <input className="input" type="date" value={d} onChange={(e) => setD(e.target.value)} aria-label={tr("Date du versement")} style={{ maxWidth: 160 }} />
        <input className="input" inputMode="decimal" placeholder={tr("Montant en €")} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={tr("Montant en euros")} style={{ maxWidth: 130 }} />
        <input className="input" placeholder={tr("Note (facultatif)")} value={note} onChange={(e) => setNote(e.target.value)} aria-label={tr("Note")} style={{ maxWidth: 200 }} />
        <button className="btn btn-primary" onClick={() => void add()}>{tr("Ajouter")}</button>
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
                <td className="right"><button className="btn-icon" aria-label={tr("Supprimer ce versement")} onClick={() => void save((list.data ?? []).filter((x) => x.id !== c.id))}>✕</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

/** Lien « Mes versements » (tuile « Tu as versé ») et résultat d'après les versements (tuile « Ton résultat »). */
export function ContributionsLink() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="tile-help faint"><button className="link-btn" onClick={() => setOpen(true)}>{tr("Mes versements (liquide, virements) →")}</button></div>
      {open && <ContributionsModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function ContributionsResult() {
  const { app } = useApp();
  const r = useData(() => app.contributionReport());
  if (!r.data) return null;
  const x = r.data;
  return <div className="tile-help faint">{tr("D'après tes versements : ")}<span className={tone(x.result)}>{x.result.isPos() ? "+" : ""}{money(x.result, "EUR")}{x.pct ? ` (${pct(x.pct, { sign: true })})` : ""}</span></div>;
}
