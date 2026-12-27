import { useState, type ReactNode } from "react";
import { readTaxOperation, taxKinds, TAX_LABELS, type TaxKind } from "../core/tax/operations";
import { parseTaxPortfolioValue } from "../core/tax/france";
import { Dec } from "../core/decimal/decimal";
import { TX_TYPES, FIAT_CURRENCIES, isFiat, type FiatCurrency, type Transaction, type TxType, type Wallet } from "../domain/types";
import type { TxEffect } from "../core/portfolio-engine/ledger";
import { useApp, useData } from "./context";
import { Modal } from "./components";
import { TokenPicker } from "./token-picker";
import { TYPE_LABELS, money, qty, date } from "./format";
import { tr, lang } from "./i18n";
import { translateGenerated } from "./i18n-dynamic";

const INFLOW: TxType[] = ["BUY", "TRANSFER_IN", "DEPOSIT", "STAKING_REWARD", "AIRDROP"];

export function signedQty(t: Transaction, sym: (a: string) => string) {
  if (t.type === "SWAP") return `${qty(Dec.from(t.quantity))} ${sym(t.asset)} → ${t.counterQuantity ? qty(Dec.from(t.counterQuantity)) : "?"} ${sym(t.counterAsset ?? "?")}`;
  const sign = INFLOW.includes(t.type) ? "+" : ["SELL", "TRANSFER_OUT", "WITHDRAWAL", "FEE"].includes(t.type) ? "−" : "";
  return `${sign}${qty(Dec.from(t.quantity))} ${sym(t.asset)}`;
}

/** Ligne compacte : montant, type et effet comptable. */
export function TxLine({ t, effect, sym, currency, onClick }: { t: Transaction; effect?: TxEffect; sym: (a: string) => string; currency: string; onClick?: () => void }) {
  const income = t.type === "STAKING_REWARD" || t.type === "AIRDROP";
  return (
    <div className="row" onClick={onClick} style={{ cursor: onClick ? "pointer" : undefined }}>
      <div className="grow">
        <div style={{ fontWeight: 600 }} className={income ? "staking" : undefined}>{signedQty(t, sym)}</div>
        <div className="muted" style={{ fontSize: 13 }}>{TYPE_LABELS[t.type]}{t.status === "NEEDS_REVIEW" ? tr(" · à vérifier") : ""}</div>
      </div>
      <div className="right" style={{ fontSize: 13 }}>
        {income ? (
          <>
            <div>{effect?.valueAtReceipt ? money(effect.valueAtReceipt, currency) : tr("prix inconnu")}</div>
            <div className="muted">{tr("gratuit (0 € de prix d'achat)")}</div>
          </>
        ) : (
          <>
            <div>{t.fiatValue ? money(Dec.from(t.fiatValue), currency) : ""}</div>
            <div className="muted">{date(t.timestamp)}</div>
          </>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────── Formulaire ────────────────────────────────────

type Draft = {
  type: TxType;
  asset: string;
  quantity: string;
  price: string;
  total: string;
  date: string;
  fee: string;
  feeValue: string;
  feeAsset: string;
  walletId: string;
  counterWalletId: string;
  counterAsset: string;
  counterQuantity: string;
  costBasis: string;
  notes: string;
};

/** ISO UTC → valeur d'un <input type="datetime-local"> (heure locale). */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const toNum = (s: string) => {
  const t = s.replace(/\s/g, "").replace(",", ".");
  return t === "" ? null : Dec.tryFrom(t);
};

/** destination « un wallet à moi, non suivi » (choix du formulaire) */
const MINE = "__mine__";

/** `draft` : nouvelle opération déjà remplie en partie (rien n'est modifié tant que tu n'as pas validé). */
export function TxForm({ initial, draft, wallets, onClose, costDetail }: { initial?: Transaction; draft?: Pick<Transaction, "type" | "asset" | "quantity" | "walletId">; wallets: Wallet[]; onClose: () => void; costDetail?: ReactNode }) {
  const { app, toast } = useApp();
  // Saisie toujours en euros (monnaie de tes achats et de ta fiscalité), quelle que soit l'unité d'affichage
  const [currency, setCurrency] = useState<FiatCurrency>(initial?.currency ?? "EUR");
  const [d, setD] = useState<Draft>(() => ({
    type: initial?.type ?? draft?.type ?? "BUY",
    asset: initial?.asset ?? draft?.asset ?? "",
    quantity: initial?.quantity ?? draft?.quantity ?? "",
    price: initial?.priceAtTransaction ?? "",
    total: initial?.fiatValue ?? "",
    date: toLocalInput(initial?.timestamp ?? new Date().toISOString()),
    fee: initial?.feeAmount ?? "",
    feeValue: initial?.feeValue ?? "",
    feeAsset: initial?.feeAsset ?? currency,
    walletId: initial?.walletId ?? draft?.walletId ?? wallets[0]?.id ?? "",
    counterWalletId: initial?.counterWalletId ?? "",
    counterAsset: initial?.counterAsset ?? "",
    counterQuantity: initial?.counterQuantity ?? "",
    costBasis: initial?.costBasisOverride ?? "",
    notes: initial?.notes ?? "",
  }));
  const settings = useData(() => app.settings());
  const stored = readTaxOperation(initial ? settings.data?.[`tax_operation:${initial.id}`] : undefined);
  const [kindEdit, setKindEdit] = useState<TaxKind | "" | null>(null);
  const [valueEdit, setValueEdit] = useState<string | null>(null);
  const kinds = taxKinds({ type: d.type, asset: d.asset, counterWalletId: d.counterWalletId || null, source: initial?.source ?? "manual" });
  const selectedKind = kindEdit ?? stored?.kind ?? "";
  const kind = selectedKind && kinds.includes(selectedKind) ? selectedKind : "";
  const taxValue = valueEdit ?? stored?.valueEur ?? "";
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value, ...(k === "fee" ? { feeValue: "" } : {}) });

  const q = toNum(d.quantity);
  const p = toNum(d.price);
  const tot = toNum(d.total);
  const implied = q && p ? q.mul(p) : null;
  const income = d.type === "STAKING_REWARD" || d.type === "AIRDROP";

  async function save() {
    setErr(null);
    if (initial && !settings.data) return;
    if (kind && taxValue.trim() && !parseTaxPortfolioValue(taxValue)) return setErr(tr("Valeur fiscale en euros manquante"));
    if (!d.asset.trim()) return setErr(tr("Indique l'actif (ex. ATOM)."));
    if (!q || !q.isPos()) return setErr(tr("La quantité doit être un nombre positif."));
    if (d.type === "SWAP" && (!d.counterAsset || !toNum(d.counterQuantity))) return setErr(tr("Un swap nécessite l'actif et la quantité reçus."));
    if (d.type === "INTERNAL_TRANSFER" && (!d.counterWalletId || d.counterWalletId === d.walletId)) return setErr(tr("Choisis un wallet de destination différent."));
    // « un wallet à moi, non suivi » : transfert entre tes wallets (ni vente ni gain), vers ton
    // wallet « non suivis » (créé au besoin) — ces tokens sortent du suivi à leur prix d'achat
    const toMine = d.counterWalletId === MINE && (d.type === "INTERNAL_TRANSFER" || d.type === "TRANSFER_OUT" || d.type === "WITHDRAWAL");
    const mineId = toMine ? await app.untrackedOwnWallet() : null;
    const type = toMine ? "INTERNAL_TRANSFER" : d.type;
    const fee = toNum(d.fee);
    const base = {
      walletId: d.walletId || null,
      timestamp: initial && d.date === toLocalInput(initial.timestamp) ? initial.timestamp : new Date(d.date).toISOString(),
      type,
      asset: d.asset.trim().toLowerCase(),
      quantity: q.toString(),
      priceAtTransaction: p?.toString() ?? null,
      fiatValue: (tot ?? implied)?.toString() ?? null,
      currency: currency as Transaction["currency"],
      counterAsset: d.type === "SWAP" ? d.counterAsset.trim().toLowerCase() : null,
      counterQuantity: d.type === "SWAP" ? toNum(d.counterQuantity)!.toString() : null,
      counterWalletId: mineId ?? (d.type === "INTERNAL_TRANSFER" || d.type === "SWAP" ? d.counterWalletId || null : null),
      feeAsset: fee ? (d.feeAsset.length === 3 && d.feeAsset === d.feeAsset.toUpperCase() ? d.feeAsset : d.feeAsset.toLowerCase()) : null,
      feeAmount: fee?.toString() ?? null,
      feeValue: fee && !isFiat(d.feeAsset) ? toNum(d.feeValue)?.toString() ?? null : null,
      costBasisOverride: toNum(d.costBasis)?.toString() ?? null,
      notes: d.notes || null,
    };
    try {
      if (initial) {
        await app.updateTransaction({ ...initial, ...base, status: "OK", reviewReason: null });
        if (kind || stored) await app.setTaxOperation(initial.id, kind ? { kind, valueEur: parseTaxPortfolioValue(taxValue)?.toString() ?? null } : null);
        toast(tr("Transaction mise à jour"));
      } else {
        const tx = await app.addTransaction(base);
        if (kind) await app.setTaxOperation(tx.id, { kind, valueEur: parseTaxPortfolioValue(taxValue)?.toString() ?? null });
        toast(tr("Transaction ajoutée"));
      }
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <Modal
      title={initial ? tr("Modifier la transaction") : tr("Ajouter une transaction")}
      onClose={onClose}
      foot={
        <>
          {initial && (
            <button className="btn btn-ghost btn-danger" style={{ marginRight: "auto" }} onClick={async () => { if (!confirm(tr("Supprimer cette transaction ?\n\nElle sort de tes calculs."))) return; await app.deleteTransaction(initial.id); toast(tr("Transaction supprimée")); onClose(); }}>{tr("Supprimer")}</button>
          )}
          <button className="btn" onClick={onClose}>{tr("Annuler")}</button>
          <button className="btn btn-primary" disabled={!!initial && !settings.data} onClick={save}>{initial ? (initial.status === "NEEDS_REVIEW" ? tr("Valider la correction") : tr("Enregistrer")) : tr("Ajouter")}</button>
        </>
      }
    >
      {costDetail}
      {initial?.status === "NEEDS_REVIEW" && <div className="notice">{tr(initial.reviewReason ?? "Cette transaction doit être vérifiée.")}</div>}
      <div className="form-grid">
        <label className="field">
          <span>{tr("Type")}</span>
          <select className="input" value={d.type} onChange={set("type")}>
            {TX_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{tr("Date")}</span>
          <input className="input" type="datetime-local" value={d.date} onChange={set("date")} />
        </label>
        <div className="field">
          <span>{tr("Actif ")}{d.type === "SWAP" ? tr("cédé") : ""}</span>
          <TokenPicker value={d.asset} onChange={(v) => setD({ ...d, asset: v })} placeholder={tr("Choisir…")} label={tr("Actif")} />
        </div>
        <label className="field">
          <span>{tr("Quantité")}</span>
          <input className="input" inputMode="decimal" value={d.quantity} onChange={set("quantity")} placeholder="100" />
        </label>
        {d.type === "SWAP" && (
          <>
            <div className="field"><span>{tr("Actif reçu")}</span><TokenPicker value={d.counterAsset} onChange={(v) => setD({ ...d, counterAsset: v })} placeholder={tr("Choisir…")} label={tr("Actif reçu")} /></div>
            <label className="field"><span>{tr("Quantité reçue")}</span><input className="input" inputMode="decimal" value={d.counterQuantity} onChange={set("counterQuantity")} /></label>
          </>
        )}
        {initial && initial.currency !== "EUR" && <label className="field full">
          <span>{tr("Devise du prix et du montant")}</span>
          <select className="input" value={currency} onChange={e => {
            setCurrency(e.target.value as FiatCurrency);
            setD({ ...d, price: "", total: "", costBasis: "", feeValue: "" });
          }}>{FIAT_CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select>
          <small>{tr("Changer de devise efface les montants à ressaisir au cours du jour.")}</small>
        </label>}
        <label className="field">
          <span>{income ? tr("Prix à la réception") : tr("Prix unitaire")} ({currency})</span>
          <input className="input" inputMode="decimal" value={d.price} onChange={set("price")} placeholder={income ? tr("vide = recherché automatiquement") : ""} />
        </label>
        <label className="field">
          <span>{d.type === "BUY" ? tr("Montant payé (hors frais)") : d.type === "SELL" ? tr("Produit de la vente") : income ? tr("Valeur à la réception") : tr("Valeur totale")} ({currency})</span>
          <input className="input" inputMode="decimal" value={d.total} onChange={set("total")} placeholder={implied ? implied.toFixed(2) : ""} />
        </label>
        {(d.type === "TRANSFER_IN" || d.type === "DEPOSIT") && (
          <label className="field full">
            <span>{tr("Coût d'acquisition réel (")}{currency})</span>
            <input className="input" inputMode="decimal" value={d.costBasis} onChange={set("costBasis")} />
            <small>{tr("Ce que ces tokens t'ont réellement coûté. Laissé vide, la valeur de marché à l'entrée est utilisée.")}</small>
          </label>
        )}
        <label className="field">
          <span>{tr("Wallet ")}{d.type === "INTERNAL_TRANSFER" ? "source" : ""}</span>
          <select className="input" value={d.walletId} onChange={set("walletId")}>
            <option value="">{tr("Aucun")}</option>
            {wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
        {d.type === "INTERNAL_TRANSFER" || d.type === "SWAP" || d.type === "TRANSFER_OUT" || d.type === "WITHDRAWAL" ? (
          <label className="field">
            <span>{d.type === "SWAP" ? tr("Reçu sur") : d.type === "INTERNAL_TRANSFER" ? tr("Wallet destination") : tr("Envoyé vers")}</span>
            <select className="input" value={d.counterWalletId} onChange={set("counterWalletId")}>
              <option value="">{d.type === "SWAP" ? tr("Même wallet / adresse non suivie") : d.type === "INTERNAL_TRANSFER" ? "—" : tr("Quelqu'un d'autre (paiement, vente…)")}</option>
              {d.type !== "SWAP" && <option value={MINE}>{tr("★ Un wallet à moi, non suivi dans Orbit")}</option>}
              {(d.type === "SWAP" || d.type === "INTERNAL_TRANSFER") && wallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            {d.counterWalletId === MINE && <small>{tr("Transfert entre tes wallets : ni vente ni gain. Les tokens sortent du suivi à leur prix d'achat (wallet « Mes wallets non suivis »).")}</small>}
          </label>
        ) : <span />}
        <label className="field">
          <span>{tr("Frais")}</span>
          <input className="input" inputMode="decimal" value={d.fee} onChange={set("fee")} placeholder="0" />
        </label>
        <div className="field">
          <span>{tr("Devise des frais")}</span>
          <TokenPicker value={d.feeAsset} onChange={(v) => setD({ ...d, feeAsset: v, feeValue: "" })} fiat placeholder={tr("{0} ou token", currency)} label={tr("Devise des frais")} />
        </div>
        {d.fee && !isFiat(d.feeAsset) && <label className="field full">
          <span>{tr("Valeur des frais au cours du jour")} ({currency})</span>
          <input className="input" inputMode="decimal" value={d.feeValue} onChange={set("feeValue")} placeholder={tr("vide = cours à rechercher")} />
        </label>}
        <label className="field full">
          <span>{tr("Notes")}</span>
          <input className="input" value={d.notes} onChange={set("notes")} />
          {lang() === "en" && initial && initial.source !== "manual" && d.notes === initial.notes && translateGenerated(d.notes) && (
            <small className="muted">{tr("Traduction de la note automatique")} : {translateGenerated(d.notes)}</small>
          )}
        </label>
      </div>
      {(kinds.length > 0 || stored) && <details className="notice compact" style={{ marginTop: 14 }} open={!!stored || undefined}>
        <summary>{tr("Paiement ou don ? (fiscalité France)")}{kind ? ` : ${tr(TAX_LABELS[kind])}` : ""}</summary>
        <label className="field"><span>{tr("Nature fiscale (France)")}</span>
          <select className="input" value={kind} onChange={e => { setKindEdit(e.target.value as TaxKind | ""); setValueEdit(""); }}>
            <option value="">{tr("Transfert non qualifié")}</option>
            {kinds.map(k => <option key={k} value={k}>{tr(TAX_LABELS[k])}</option>)}
          </select>
        </label>
        {!kind && <p className="muted">{tr("Sans choix de ta part, c'est un simple transfert : aucun impôt calculé. Indique ici un vrai paiement ou un vrai don.")}</p>}
        {kind && <label className="field"><span>{tr(kind === "payment" ? "Prix du bien ou service en euros" : kind === "gift_received" ? "Valeur d’acquisition du don en euros" : "Valeur du don au jour du transfert en euros")}</span>
          <input className="input" inputMode="decimal" value={taxValue} onChange={e => setValueEdit(e.target.value)} />
        </label>}
        {kind === "gift_received" && <p className="muted">{tr("Indique la valeur retenue pour les droits de donation ou, à défaut, la valeur réelle à l’entrée du don.")}</p>}
        <p className="muted">{tr("Qualification volontaire, sans modifier le mouvement ni les euros versés. Valeur inconnue : laisse vide, le calcul fiscal sera signalé incomplet.")}</p>
        {stored && !kinds.includes(stored.kind) && <p>{tr("Cette qualification sera retirée si tu enregistres ce changement de type.")}</p>}
      </details>}
      {income && <p className="muted" style={{ marginBottom: 0 }}>{tr("Un ")}{TYPE_LABELS[d.type].toLowerCase()}{tr(" augmente ta quantité sans rien te coûter (0 € de prix d'achat) : l'argent que tu as versé ne change pas. Sa valeur au moment de la réception est gardée à part.")}</p>}
      {err && <div className="notice error" style={{ marginTop: 14, marginBottom: 0 }}>{err}</div>}
    </Modal>
  );
}
