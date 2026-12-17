import { useState } from "react";
import { Dec } from "../core/decimal/decimal";
import { useApp } from "./context";
import { money } from "./format";
import { Spinner } from "./components";
import { tr } from "./i18n";

/**
 * Fiscalité → « Et si je vendais ? » : la plus-value et l'impôt d'une vente contre des euros faite
 * aujourd'hui, avec la méthode du portefeuille global (rien n'est enregistré).
 */
type Sim = Awaited<ReturnType<import("../services/app").PortfolioApp["simulateSale"]>>;

export function SaleSimulator({ tmi }: { tmi: number }) {
  const { app, toast } = useApp();
  const [amount, setAmount] = useState("");
  const [fees, setFees] = useState("");
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Sim | null>(null);
  const num = (v: string) => { const x = v.replace(/\s/g, "").replace(",", "."); return /^\d+(\.\d+)?$/.test(x) ? Dec.from(x) : null; };
  const run = async () => {
    const a = num(amount);
    if (!a || !a.isPos()) { toast(tr("Indique un montant de vente en euros.")); return; }
    setBusy(true);
    try { setR(await app.simulateSale(a, num(fees) ?? Dec.ZERO)); }
    catch (e) { toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  const cur = "EUR";
  const l = r?.line;
  const extra = r ? r.after.pfu.sub(r.base.pfu) : null;
  const extraBareme = r ? r.after.bareme(tmi).sub(r.base.bareme(tmi)) : null;
  return (
    <section className="panel" style={{ marginBottom: 16 }} aria-label={tr("Et si je vendais ?")}>
      <h2 className="panel-title">{tr("Et si je vendais ? ")}<small>{tr("simulation, rien n'est enregistré")}</small></h2>
      <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>{tr("Une vente contre des euros (ou le paiement d'un achat en crypto) est imposable ; un échange crypto → crypto, stablecoins compris, ne l'est pas.")}</p>
      <form className="btn-row" style={{ gap: 8, flexWrap: "wrap" }} onSubmit={(e) => { e.preventDefault(); void run(); }}>
        <label className="sim-field"><span>{tr("Je vends pour")}</span><input className="input" inputMode="decimal" placeholder="1000" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={tr("Montant de la vente en euros")} /><span>€</span></label>
        <label className="sim-field"><span>{tr("frais")}</span><input className="input" inputMode="decimal" placeholder="0" value={fees} onChange={(e) => setFees(e.target.value)} aria-label={tr("Frais de la vente en euros")} /><span>€</span></label>
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? <Spinner /> : tr("Calculer")}</button>
      </form>
      {r && l && (
        <div className="sim-result">
          <dl className="kv">
            <dt>{tr("Valeur de tout ton portefeuille aujourd'hui")}</dt><dd>{money(r.vgp, cur)}</dd>
            <dt>{tr("Part de ton prix d'achat qui part avec cette vente")}</dt><dd>{money(l.l215.sub(l.l224 ?? Dec.ZERO), cur)}</dd>
            <dt><strong>{tr("Plus-value de cette vente")}</strong></dt><dd><strong className={l.l224?.isNeg() ? "loss" : "gain"}>{l.l224 ? money(l.l224, cur, { sign: true }) : "—"}</strong></dd>
          </dl>
          {r.after.exempt
            ? <p className="gain" style={{ margin: "8px 0 0" }}>{tr("Tes ventes de {0} resteraient sous 305 € au total : pas d'impôt.", r.year)}</p>
            : <dl className="kv" style={{ marginTop: 8 }}>
                <dt>{tr("Impôt en plus sur {0}, flat tax", r.year)}</dt><dd><strong>{money(Dec.max(extra!, Dec.ZERO), cur)}</strong></dd>
                <dt>{tr("… ou au barème (tranche à {0} %)", tmi)}</dt><dd>{money(Dec.max(extraBareme!, Dec.ZERO), cur)}</dd>
                <dt>{tr("Résultat net de l'année après cette vente")}</dt><dd>{money(r.after.net, cur, { sign: true })}</dd>
              </dl>}
          <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{tr("Calcul : prix de vente − prix d'achat de tout ton portefeuille × (prix de vente ÷ valeur du portefeuille), comme l'annexe 2086. Le token vendu ne change rien : seule compte la valeur totale. Estimation sans tes autres revenus du capital.")}</p>
        </div>
      )}
    </section>
  );
}
