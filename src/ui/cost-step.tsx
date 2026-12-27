import { createContext, startTransition, useContext, useEffect, useState, type ReactNode } from "react";
import { visibleCostSteps, type CostStep, type CostSteps } from "../core/cost-steps";
import type { Dec } from "../core/decimal/decimal";
import type { Dashboard } from "../services/app";
import type { Transaction, TxType } from "../domain/types";
import { orRecord } from "../services/errors";
import { useApp } from "./context";
import { money, isPrivate, displayRate } from "./format";
import { locale, tr } from "./i18n";

const formats = new Map<string, Intl.NumberFormat>();
function percent(r: Dec | null, detailed: boolean): string {
  if (r === null) return "";
  const small = detailed && r.abs().lt("0.01"); // détail : 3 chiffres utiles pour une très petite variation
  const key = locale() + (small ? ":small" : ":list");
  let f = formats.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale(), small ? { style: "percent", maximumSignificantDigits: 3 } : { style: "percent", maximumFractionDigits: 2 });
    formats.set(key, f);
  }
  // Pour une variation non nulle trop petite pour deux décimales, éviter « 0 % ».
  if (!detailed && !r.isZero() && r.abs().lt("0.00005")) return tr("< 0,01 %");
  return f.format(r.abs().toNumber());
}

function pair(s: CostStep, currency: string, detailed: boolean): [string, string] | null {
  for (const digits of detailed ? [2, 4, 6, 8, 12, 18] : currency === "BTC" ? [2, 4, 6, 8] : [2, 4, 6]) {
    const before = money(s.before.pru, currency, { digits }), after = money(s.after.pru, currency, { digits });
    if (isPrivate() || before !== after) return [before, after];
  }
  return null;
}

function preciseMoney(value: Dec | null, currency: string, detailed = false) {
  if (!value || value.isZero() || isPrivate()) return money(value, currency, { precise: true });
  const absolute = Math.abs(value.toNumber() * (displayRate(currency) ?? 1));
  const digits = absolute < 0.0000005 ? Math.min(20, Math.max(8, Math.ceil(-Math.log10(absolute)) + (detailed ? 3 : 1))) : undefined;
  return money(value, currency, { precise: true, ...(digits !== undefined ? { digits } : {}) });
}

export function CostMention({ step: s, symbol, currency, swap, detailed = false }: { step: CostStep; symbol: string; currency: string; swap: boolean; detailed?: boolean }) {
  const name = swap || detailed ? <span className="tx-cost-symbol">{symbol} </span> : null;
  const afterText = preciseMoney(s.after.pru, currency, detailed);
  const after = !detailed && afterText.length > 19 ? money(s.after.pru, currency, { compact: true, precise: true }) : afterText;
  if (s.incomplete) return <span>{name}{tr("coût en partie inconnu")}</span>;
  if (!s.after.quantity.isPos()) return <span><span className="tx-cost-symbol">{symbol}</span> : {tr("plus rien")}</span>;
  if (!s.changed) return <span>{name}{tr("revient")} {after} {tr("inchangé")}</span>;
  if (s.before.pru === null) return <span>{name}{tr("revient")} {after}</span>;
  if (s.after.pru === null || s.delta === null) return null;
  const prices = pair(s, currency, detailed);
  const p = percent(s.ratio, detailed);
  const arrow = <span className={s.delta.isNeg() ? "gain" : "loss"}>{s.delta.isNeg() ? "↓" : "↑"}</span>;
  // Les très grands montants restent disponibles en entier dans le détail ; sur une
  // ligne compacte, préférer le pourcentage à des chiffres coupés ou identiques.
  const compact = isPrivate() || (!detailed && prices && prices.join("").length > 26); // mode discret : la flèche et le pourcentage suffisent
  return <span>{name}{tr("revient")} {prices && !compact ? <>{prices[0]} → {prices[1]} </> : !p ? <>{preciseMoney(s.delta.abs(), currency, true)} </> : null}<span className="tx-cost-move">{arrow}{p && <> {p}</>}</span></span>;
}

export function CostDetailView({ steps, sym, currency }: { steps: readonly CostStep[]; sym: (a: string) => string; currency: string }) {
  if (!steps.length) return null;
  return <div className="muted tx-cost-detail">
    <strong>{tr("Prix de revient — tous wallets réunis")}</strong>
    {steps.map(s => <div key={s.asset}>
      <CostMention step={s} symbol={sym(s.asset)} currency={currency} swap detailed />
      {!s.incomplete && s.delta !== null && s.changed && <> · {tr("écart : {0}", `${s.delta.isPos() ? "+" : "−"}${preciseMoney(s.delta.abs(), currency, true)}`)}</>}
      {!s.incomplete && s.partial && <> {tr("(lots connus)")}</>}
      {s.incomplete && (s.before.pru !== null || s.after.pru !== null) && <> · {tr("Lots connus : {0} / {1}", preciseMoney(s.before.pru, currency, true), preciseMoney(s.after.pru, currency, true))}</>}
    </div>)}
  </div>;
}

/** Relevé du rejeu, partagé avec les seules lignes « revient » : le reste de la page ne se redessine pas. */
const Steps = createContext<CostSteps["byTx"] | undefined>(undefined);
export function CostProvider({ dash, ready, children }: { dash: Dashboard | null | undefined; ready: boolean; children: ReactNode }) {
  const { app } = useApp();
  // un nouveau cours garde la même clé : rien n'est recalculé
  const key = dash && app.costStepsKey(dash);
  const [found, setFound] = useState<{ key: typeof key; steps: CostSteps }>();
  useEffect(() => {
    if (!key || !dash || !ready) return;
    let active = true;
    // après l'affichage de la page, et par petits morceaux (startTransition) : l'écran répond toujours
    const timer = setTimeout(() => void app.transactionCostSteps(dash).then((steps) => { if (active) startTransition(() => setFound({ key, steps })); }).catch(orRecord("cost-step.tsx:provider", undefined)), 0);
    return () => { active = false; clearTimeout(timer); };
  }, [app, key, ready]);
  return <Steps.Provider value={found && found.key === key ? found.steps.byTx : undefined}>{children}</Steps.Provider>;
}

/** Opérations qui changent d'ordinaire le prix de revient : leur place est gardée pendant le calcul. */
const USUAL = new Set<TxType>(["BUY", "SWAP", "STAKING_REWARD", "AIRDROP", "TRANSFER_IN", "DEPOSIT"]);
const symOf = (symbols: ReadonlyMap<string, string> | undefined) => (a: string) => symbols?.get(a) ?? a.toUpperCase();
/** Sous le montant d'une opération : prix de revient avant → après, un par token d'un échange. */
export function CostLines({ t, symbols, currency }: { t: Transaction; symbols: ReadonlyMap<string, string> | undefined; currency: string }) {
  const byTx = useContext(Steps), sym = symOf(symbols);
  if (t.excluded) return null;
  if (!byTx) return USUAL.has(t.type) ? <div className="tx-cost">{"\u00a0"}{t.type === "SWAP" && <><br />{"\u00a0"}</>}</div> : null;
  return visibleCostSteps(byTx.get(t.id) ?? [], t).map((s) => <div className="tx-cost" key={s.asset}><CostMention step={s} symbol={sym(s.asset)} currency={currency} swap={t.type === "SWAP" || s.asset !== t.asset} /></div>);
}
export function CostDetail({ t, symbols, currency }: { t: Transaction; symbols: ReadonlyMap<string, string> | undefined; currency: string }) {
  const byTx = useContext(Steps);
  if (t.excluded) return null;
  return <CostDetailView steps={(byTx?.get(t.id) ?? []).filter((s) => s.changed || s.incomplete || t.type === "SWAP")} sym={symOf(symbols)} currency={currency} />;
}
