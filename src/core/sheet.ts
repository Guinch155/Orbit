import { Dec } from "./decimal/decimal";
import type { Position } from "./portfolio-engine/valuation";

/** Ce qu'un feuillet (ensemble de wallets) contient d'un token. */
export interface SheetPosition { asset: string; quantity: Dec; price: Dec | null; value: Dec | null; /** coût et gain : tes wallets seulement, part à prix d'achat connu */ cost: Dec | null; gain: Dec | null; /** part de `quantity` sans prix d'achat connu, hors du gain */ missing: Dec; /** ce que détiennent, dans ce feuillet, des wallets qui ne sont pas à toi */ others: Dec; allocation: Dec | null }

/**
 * Part d'un ensemble de wallets dans le portefeuille. Le prix de revient d'un token est unique dans Orbit (coût moyen sur tous tes
 * wallets) : chaque feuillet en reçoit sa part au prorata de la quantité — la somme des feuillets redonne donc exactement le total.
 * `others` : contenu lu des wallets suivis qui ne sont pas à toi (valeur seulement, aucun coût connu).
 */
export function sheetPositions(positions: readonly Position[], inSheet: (walletId: string) => boolean, others: readonly { asset: string; quantity: Dec; price: Dec | null }[] = []): { rows: SheetPosition[]; value: Dec; cost: Dec; gain: Dec; othersValue: Dec; unknown: boolean } {
  const rows = new Map<string, SheetPosition>();
  let unknown = false, othersValue = Dec.ZERO;
  for (const p of positions) {
    const q = Dec.sum(p.byWallet.filter((b) => inSheet(b.walletId)).map((b) => b.quantity));
    if (!q.isPos() || !p.quantity.isPos()) continue;
    const cost = p.costBasis.mul(q).div(p.quantity), miss = p.unknownQuantity.mul(q).div(p.quantity), value = p.price ? q.mul(p.price) : null;
    if (miss.isPos()) unknown = true;
    rows.set(p.asset, { asset: p.asset, quantity: q, price: p.price, value, cost, gain: p.price ? q.sub(miss).mul(p.price).sub(cost) : null, missing: miss, others: Dec.ZERO, allocation: null });
  }
  for (const o of others) {
    if (!o.quantity.isPos()) continue;
    const v = o.price ? o.quantity.mul(o.price) : null, r = rows.get(o.asset);
    if (v) othersValue = othersValue.add(v);
    if (r) { r.quantity = r.quantity.add(o.quantity); r.others = r.others.add(o.quantity); if (v) r.value = (r.value ?? Dec.ZERO).add(v); }
    else rows.set(o.asset, { asset: o.asset, quantity: o.quantity, price: o.price, value: v, cost: null, gain: null, missing: Dec.ZERO, others: o.quantity, allocation: null });
  }
  const list = [...rows.values()].sort((a, b) => (b.value ?? Dec.ZERO).cmp(a.value ?? Dec.ZERO)), value = Dec.sum(list.map((r) => r.value ?? Dec.ZERO));
  if (value.isPos()) for (const r of list) r.allocation = r.value ? r.value.div(value) : null;
  return { rows: list, value, cost: Dec.sum(list.map((r) => r.cost ?? Dec.ZERO)), gain: Dec.sum(list.map((r) => r.gain ?? Dec.ZERO)), othersValue, unknown };
}

/** Un feuillet : le tri choisi par l'utilisateur. */
export interface WalletSheet { id: string; name: string; groups: string[]; wallets: string[]; except: string[] }
export const NO_GROUP = "__none__";
export function readSheets(raw: string | undefined): WalletSheet[] {
  const strings = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : []);
  try {
    const list = JSON.parse(raw || "[]") as Partial<WalletSheet>[];
    return Array.isArray(list) ? list.filter((x) => typeof x?.id === "string" && typeof x.name === "string").map((x) => ({ id: x.id!, name: x.name!, groups: strings(x.groups), wallets: strings(x.wallets), except: strings(x.except) })) : [];
  } catch { return []; }
}
/** Le wallet est-il dans ce feuillet ? `of` : groupe de chaque wallet ; `known` : groupes existants. */
export const inSheet = (s: WalletSheet, walletId: string, of: Readonly<Record<string, string>>, known: ReadonlySet<string>): boolean => {
  const g = of[walletId], group = g && known.has(g) ? g : NO_GROUP;
  return s.wallets.includes(walletId) || (s.groups.includes(group) && !s.except.includes(walletId));
};
