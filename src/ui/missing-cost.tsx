import { useState } from "react";
import { useApp, useData } from "./context";
import { TxForm } from "./tx-ui";
import { Dec } from "../core/decimal/decimal";
import { useSyncing } from "./sync-state";
import { qty, date } from "./format";
import { tr } from "./i18n";

/** Page d'un token : pourquoi une partie n'a pas de prix d'achat, sur quel compte, et le bon bouton pour chaque cas. */
export function MissingCostPanel({ id, symbol, quantity, sym }: { id: string; symbol: string; quantity: Dec; sym: (id: string) => string }) {
  const { app, navigate, toast, demo } = useApp();
  const syncing = useSyncing();
  const where = useData(() => app.missingCostWhere(id), [id]);
  const from = useData(() => app.missingCostFrom(id), [id]);
  const wallets = useData(() => app.repos.wallets.all());
  const [buy, setBuy] = useState<{ walletId: string | null; quantity: string } | null>(null);
  const rows = where.data ?? [];
  if (!rows.length) {
    // rien reçu sans origine : le coût inconnu vient du token donné en échange
    if (!from.data?.length) return null;
    return (
      <section className="panel missing-cost" style={{ marginBottom: 16 }}>
        <h2 className="panel-title">{tr("{0} {1} sans prix d'achat connu", qty(quantity), symbol)}</h2>
        <p className="muted" style={{ margin: "0 0 10px" }}>{tr("Obtenus en échange de {0}, dont une partie n'a pas de prix d'achat. Indique ce prix sur sa page : celui de {1} suivra.", from.data.map(sym).join(", "), symbol)}</p>
        <div className="btn-row">{from.data.slice(0, 4).map((a) => <button key={a} className="btn" onClick={() => navigate("asset/" + encodeURIComponent(a))}>{tr("Voir {0}", sym(a))}</button>)}</div>
      </section>
    );
  }
  const history = [...new Set(rows.filter((r) => r.kind === "history").map((r) => r.walletId!))];
  const why = (r: (typeof rows)[number]) => r.kind === "received" ? tr("Reçus le {0}, sans achat retrouvé.", date(r.date))
    : r.kind === "other" ? tr("Origine inconnue : ancienne réception, ou adresse que tu n'as pas ajoutée.")
    : r.pending || !r.reread ? tr("Historique incomplet : une relecture peut retrouver les transactions.")
    : tr("Relu le {0} sans tout retrouver.", date(r.reread));
  return (
    <section className="panel missing-cost" style={{ marginBottom: 16 }}>
      <h2 className="panel-title">{tr("{0} {1} sans origine connue", qty(Dec.sum(rows.map((r) => r.quantity))), symbol)}</h2>
      <p className="muted" style={{ margin: "0 0 10px" }}>{tr("Ces tokens sont bien à toi : ton solde est juste. Il manque seulement la transaction qui les a fait arriver, donc leur prix d'achat.")}</p>
      <div className="rows">
        {rows.slice(0, 6).map((r, i) => (
          <div className="row" key={(r.txId ?? r.walletId ?? "") + i}>
            <div className="grow"><div style={{ fontWeight: 600 }}>{r.wallet || tr("Sans wallet")}</div><div className="muted" style={{ fontSize: 13 }}>{why(r)}</div></div>
            <span>{qty(r.quantity)}</span>
            {r.txId && <button className="btn btn-sm" onClick={() => navigate("transactions/edit/" + encodeURIComponent(r.txId!))}>{tr("Indiquer le prix d'achat")}</button>}
            {/* saisie à la main : seulement quand la relecture n'a plus rien à trouver, sinon l'opération serait comptée deux fois */}
            {!r.txId && r.walletId && (r.kind === "other" || !!r.reread) && <button className="btn btn-sm" onClick={() => setBuy({ walletId: r.walletId, quantity: r.quantity.toString() })}>{tr("Saisir l'achat")}</button>}
          </div>
        ))}
        {rows.length > 6 && <div className="row faint">{tr("et {0} autres", rows.length - 6)}</div>}
      </div>
      <div className="btn-row" style={{ marginTop: 12 }}>
        {history.length > 0 && <button className="btn btn-primary" disabled={syncing || demo} onClick={() => { toast(tr("Relecture lancée")); void app.rereadWallets(history).catch((e: Error) => toast(e.message, true)); }}>{syncing ? tr("Synchronisation en cours…") : tr("Relire l'ancien historique")}</button>}
        <button className="btn" onClick={() => navigate("import")}>{tr("Importer un relevé")}</button>
        <button className="btn" onClick={() => navigate("wallets")}>{tr("Ajouter une adresse")}</button>
      </div>
      {history.length > 0 && <p className="faint" style={{ margin: "10px 0 0", fontSize: 12 }}>{tr("La relecture peut être longue. Garde Orbit ouvert : rien n'est effacé avant que la nouvelle lecture ait réussi.")}</p>}
      {buy && <TxForm draft={{ type: "BUY", asset: id, quantity: buy.quantity, walletId: buy.walletId }} wallets={wallets.data ?? []} onClose={() => { setBuy(null); where.reload(); }} />}
    </section>
  );
}
