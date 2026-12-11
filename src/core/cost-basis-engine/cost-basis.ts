import { Dec } from "../decimal/decimal";

/**
 * Cost Basis Engine.
 *
 * Un "pool" représente le stock d'un actif (tous wallets confondus) et son
 * coût d'acquisition. Le moteur de portefeuille ne connaît que cette
 * interface : changer de méthode (Average / FIFO / LIFO) ne touche à rien
 * d'autre.
 *
 * V1 : AVERAGE_COST est la méthode principale (prix moyen pondéré, PMP).
 */
export type CostBasisMethod = "AVERAGE_COST" | "FIFO" | "LIFO";

export interface Disposal {
  /** Cost basis retiré du pool pour la quantité cédée. */
  basis: Dec;
  /** Quantité cédée au-delà du stock détenu (historique incomplet). */
  shortfall: Dec;
}

export interface CostBasisPool {
  readonly method: CostBasisMethod;
  quantity(): Dec;
  costBasis(): Dec;
  averageCost(): Dec | null;
  /**
   * Ajoute au stock. Si le stock était négatif (cession à découvert, marge),
   * la partie qui comble ce déficit ferme la position courte : son coût est
   * renvoyé pour être comptabilisé en P&L réalisé — jamais perdu.
   */
  acquire(quantity: Dec, cost: Dec, timestamp: string): Dec;
  dispose(quantity: Dec): Disposal;
  /**
   * Cède d'abord des tokens reçus gratuitement (rewards, airdrops : coût 0).
   * Renvoie la quantité réellement cédée ainsi, à coût nul.
   */
  disposeFree(quantity: Dec): Dec;
  /** Ajoute un coût au stock existant, sans quantité (ex. remboursement d'un emprunt qui l'a financé). */
  addCost(amount: Dec): void;
}

export class AverageCostPool implements CostBasisPool {
  readonly method = "AVERAGE_COST" as const;
  private qty = Dec.ZERO;
  private basis = Dec.ZERO;

  addCost(amount: Dec): void {
    this.basis = this.basis.add(amount);
  }

  quantity() {
    return this.qty;
  }
  costBasis() {
    return this.basis;
  }
  averageCost() {
    return this.qty.isPos() ? this.basis.div(this.qty) : null;
  }

  acquire(quantity: Dec, cost: Dec): Dec {
    let closed = Dec.ZERO;
    if (this.qty.isNeg()) {
      // Stock négatif : une sortie a précédé l'entrée (vente à découvert,
      // marge, ou historique incomplet). La partie qui comble le déficit
      // ferme cette position : son coût part en P&L réalisé.
      const fill = Dec.min(quantity, this.qty.neg());
      closed = quantity.isZero() ? Dec.ZERO : cost.mul(fill).div(quantity);
      this.qty = this.qty.add(fill);
      quantity = quantity.sub(fill);
      cost = cost.sub(closed);
      if (quantity.isZero()) return closed;
    }
    this.qty = this.qty.add(quantity);
    this.basis = this.basis.add(cost);
    return closed;
  }

  dispose(quantity: Dec): Disposal {
    const held = Dec.max(this.qty, Dec.ZERO);
    const covered = Dec.min(quantity, held);
    const shortfall = quantity.sub(covered);
    let basis: Dec;
    if (covered.eq(held)) {
      basis = this.basis; // tout le stock part : on solde exactement le basis
    } else {
      basis = this.basis.mul(covered).div(held);
    }
    this.qty = this.qty.sub(quantity);
    this.basis = this.basis.sub(basis);
    if (!this.qty.isPos()) this.basis = Dec.ZERO;
    return { basis, shortfall };
  }

  /** Tokens gratuits cédés : la quantité baisse, le coût total reste (porté par les tokens achetés). */
  disposeFree(quantity: Dec): Dec {
    const q = Dec.min(quantity, Dec.max(this.qty, Dec.ZERO));
    this.qty = this.qty.sub(q);
    return q;
  }
}

interface Lot {
  qty: Dec;
  cost: Dec;
  timestamp: string;
}

/** FIFO / LIFO : suivi lot par lot. Prévu pour la fiscalité future. */
export class LotPool implements CostBasisPool {
  private lots: Lot[] = [];

  /** Coût ajouté au prorata des quantités de chaque lot. */
  addCost(amount: Dec): void {
    const total = Dec.sum(this.lots.map((l) => l.qty));
    if (!total.isPos()) return;
    for (const l of this.lots) l.cost = l.cost.add(amount.mul(l.qty).div(total));
  }
  private deficit = Dec.ZERO;
  constructor(readonly method: "FIFO" | "LIFO") {}

  quantity() {
    return Dec.sum(this.lots.map((l) => l.qty)).sub(this.deficit);
  }
  costBasis() {
    return Dec.sum(this.lots.map((l) => l.cost));
  }
  averageCost() {
    const q = this.quantity();
    return q.isPos() ? this.costBasis().div(q) : null;
  }

  acquire(quantity: Dec, cost: Dec, timestamp: string): Dec {
    let closed = Dec.ZERO;
    if (this.deficit.isPos()) {
      const fill = Dec.min(quantity, this.deficit);
      closed = quantity.isZero() ? Dec.ZERO : cost.mul(fill).div(quantity);
      this.deficit = this.deficit.sub(fill);
      quantity = quantity.sub(fill);
      cost = cost.sub(closed);
      if (quantity.isZero()) return closed;
    }
    this.lots.push({ qty: quantity, cost, timestamp });
    return closed;
  }

  dispose(quantity: Dec): Disposal {
    let remaining = quantity;
    let basis = Dec.ZERO;
    while (remaining.isPos() && this.lots.length > 0) {
      const idx = this.method === "FIFO" ? 0 : this.lots.length - 1;
      const lot = this.lots[idx]!;
      if (lot.qty.lte(remaining)) {
        basis = basis.add(lot.cost);
        remaining = remaining.sub(lot.qty);
        this.lots.splice(idx, 1);
      } else {
        const part = lot.cost.mul(remaining).div(lot.qty);
        basis = basis.add(part);
        lot.cost = lot.cost.sub(part);
        lot.qty = lot.qty.sub(remaining);
        remaining = Dec.ZERO;
      }
    }
    this.deficit = this.deficit.add(remaining);
    return { basis, shortfall: remaining };
  }

  /** Lots gratuits (coût 0) cédés en premier, les plus récents d'abord. */
  disposeFree(quantity: Dec): Dec {
    let remaining = quantity;
    for (let i = this.lots.length - 1; i >= 0 && remaining.isPos(); i--) {
      const lot = this.lots[i]!;
      if (!lot.cost.isZero()) continue;
      const take = Dec.min(lot.qty, remaining);
      lot.qty = lot.qty.sub(take);
      remaining = remaining.sub(take);
      if (lot.qty.isZero()) this.lots.splice(i, 1);
    }
    return quantity.sub(remaining);
  }
}

export function createPool(method: CostBasisMethod): CostBasisPool {
  return method === "AVERAGE_COST" ? new AverageCostPool() : new LotPool(method);
}
