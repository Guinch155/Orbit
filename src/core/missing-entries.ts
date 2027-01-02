import { Dec } from "./decimal/decimal";
import { PortfolioLedger } from "./portfolio-engine/ledger";
import type { Transaction } from "../domain/types";

/**
 * ENTRÉES JAMAIS VUES : un compte qui n'est pas lu sur la blockchain (plateforme, saisie) a envoyé ou vendu plus de tokens
 * qu'il n'en a reçu, parce qu'un achat ou un dépôt manque dans ses relevés. Son stock devient négatif, ce qui est impossible,
 * et ce négatif était retiré des tokens bien présents ailleurs (2 ETH sur un coffre affichés 0,1).
 * Date retenue : la sortie qui a mis le compte à ce niveau, une seconde plus tôt.
 */
/** Début de l'identifiant de ces ajustements. */
export const NEVER_ENTERED = "adj:never:";
export interface Shortfall { walletId: string; asset: string; quantity: Dec }

export function shortfallDate(x: Shortfall, txs: readonly Transaction[], unassigned: string): string | null {
  const ledger = new PortfolioLedger(), id = (w?: string | null) => w ?? unassigned;
  let level = Dec.ZERO, at: string | null = null;
  const floor = x.quantity.mul("0.999999").neg();
  ledger.walletTrace = (t, w, asset, delta) => {
    if (w !== x.walletId || asset !== x.asset) return;
    level = level.add(delta);
    if (!at && level.lte(floor)) at = t.timestamp;
  };
  ledger.applyAll(txs.filter((t) => (id(t.walletId) === x.walletId || id(t.counterWalletId) === x.walletId) && (t.asset === x.asset || t.counterAsset === x.asset || t.feeAsset === x.asset)));
  return at && new Date(Date.parse(at) - 1000).toISOString();
}
