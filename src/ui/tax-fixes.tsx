import { yearOf } from "../core/dates";
import { useState } from "react";
import type { Transaction, TxType } from "../domain/types";
import { Dec } from "../core/decimal/decimal";
import { useApp, useData } from "./context";
import { TYPE_LABELS, date, qty } from "./format";
import { TxForm } from "./tx-ui";
import { tr } from "./i18n";

/**
 * Fiscalité → « Avant de déclarer » : les transactions « à vérifier », une par une, avec des réponses
 * en un appui (comme un assistant), au lieu d'un simple renvoi vers la liste. Chaque réponse est une
 * correction manuelle ordinaire (gardée après les synchros) ; « Autre… » ouvre la fiche complète.
 */
const IN: TxType[] = ["TRANSFER_IN", "DEPOSIT", "AIRDROP", "STAKING_REWARD", "BUY", "OTHER"];

type Answer = { label: string; hint: string; patch: Partial<Transaction> } | { label: string; hint: string; edit: true };

function answers(t: Transaction): Answer[] {
  const incoming = IN.includes(t.type) && !String(t.quantity).startsWith("-");
  if (incoming) return [
    { label: tr("Retour de mes propres fonds"), hint: tr("passés par une autre appli ou chaîne et revenus : réception à 0 € de coût (comme tes rewards)"), patch: { type: "TRANSFER_IN", costBasisOverride: "0" } },
    { label: tr("Reward de staking"), hint: tr("gagné en stakant, à sa date"), patch: { type: "STAKING_REWARD", costBasisOverride: null } },
    { label: tr("Cadeau ou airdrop"), hint: tr("reçu gratuitement"), patch: { type: "AIRDROP", costBasisOverride: null } },
    { label: tr("Achat ou autre…"), hint: tr("j'indique le prix payé dans la fiche"), edit: true },
  ];
  return [
    { label: tr("Vers un de mes wallets ou exchanges"), hint: tr("simple déplacement, rien à déclarer"), patch: { type: "TRANSFER_OUT" } },
    { label: tr("Don, perte ou envoi à quelqu'un"), hint: tr("sortie non imposable (pas une vente contre des euros)"), patch: { type: "TRANSFER_OUT" } },
    { label: tr("Vente ou paiement…"), hint: tr("j'indique le prix obtenu dans la fiche (imposable)"), edit: true },
  ];
}

export function ReviewWizard({ year }: { year: number }) {
  const { app, toast } = useApp();
  const txs = useData(() => app.transactions());
  const wallets = useData(() => app.repos.wallets.all());
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [busy, setBusy] = useState(false);
  const list = (txs.data ?? []).filter((t) => t.status === "NEEDS_REVIEW" && yearOf(t.timestamp) <= year).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const todo = list.filter((t) => !skipped.has(t.id));
  const t = todo[0];
  if (!list.length) return null;
  const s = (a: string) => a.toUpperCase();
  const wname = (id: string | null) => (wallets.data ?? []).find((w) => w.id === id)?.name ?? "";
  if (!t) return (
    <div className="fix-card">
      <p style={{ margin: 0 }}>{tr("Tu as passé les {0} transaction(s) restantes.", list.length)} <button type="button" className="linklike" onClick={() => setSkipped(new Set())}>{tr("Reprendre")}</button></p>
    </div>
  );
  const apply = async (a: Answer) => {
    if ("edit" in a) { setEditing(t); return; }
    setBusy(true);
    try {
      await app.updateTransaction({ ...t, ...a.patch, status: "OK", reviewReason: null });
      toast(tr("Corrigé : {0}", a.label));
    } catch (e) { toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  return (
    <div className="fix-card" aria-live="polite">
      <div className="fix-head">
        <strong>{tr("Corriger en un appui")}</strong>
        <span className="faint">{tr("{0} sur {1}", list.length - todo.length + 1, list.length)}</span>
      </div>
      <div className="fix-tx">
        <div><span className="fix-qty">{qty(Dec.from(t.quantity))} {s(t.asset)}</span> · {date(t.timestamp)}</div>
        <div className="muted" style={{ fontSize: 13 }}>{TYPE_LABELS[t.type]}{wname(t.walletId) ? ` · ${wname(t.walletId)}` : ""}</div>
        {t.reviewReason && <div className="muted" style={{ fontSize: 13 }}>{tr(t.reviewReason)}</div>}
      </div>
      <p style={{ margin: "8px 0 6px", fontWeight: 600 }}>{tr("C'était quoi ?")}</p>
      <div className="fix-answers">
        {answers(t).map((a) => (
          <button key={a.label} type="button" className="btn fix-answer" disabled={busy} onClick={() => void apply(a)}>
            <span>{a.label}</span><small className="faint">{a.hint}</small>
          </button>
        ))}
      </div>
      <button type="button" className="linklike" style={{ marginTop: 6 }} onClick={() => setSkipped((x) => new Set([...x, t.id]))}>{tr("Je ne sais pas, passer")}</button>
      {editing && <TxForm initial={editing} wallets={wallets.data ?? []} onClose={() => setEditing(null)} />}
    </div>
  );
}
