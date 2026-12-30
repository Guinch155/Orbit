/**
 * Modèle de domaine de PortfolioX.
 *
 * Principe : les TRANSACTIONS sont la seule source de vérité. Les positions,
 * le cost basis, le P&L et la performance sont toujours RECALCULÉS en
 * rejouant les transactions dans l'ordre chronologique (event sourcing).
 * Aucun solde « calculé » n'est stocké comme vérité : on ne peut donc pas
 * se retrouver avec un solde incohérent avec l'historique.
 *
 * Tous les montants sont des chaînes décimales exactes (voir Dec).
 */

export const TX_TYPES = [
  "BUY",
  "SELL",
  "SWAP",
  "TRANSFER_IN",
  "TRANSFER_OUT",
  "INTERNAL_TRANSFER",
  "STAKING_REWARD",
  "AIRDROP",
  "FEE",
  "DEPOSIT",
  "WITHDRAWAL",
  "DELEGATE",
  "UNDELEGATE",
  "REDELEGATE",
  "OTHER",
] as const;
export type TxType = (typeof TX_TYPES)[number];

export type TxStatus = "OK" | "NEEDS_REVIEW";

export type FiatCurrency = "EUR" | "USD" | "GBP";
export const FIAT_CURRENCIES: readonly FiatCurrency[] = ["EUR", "USD", "GBP"];
export const isFiat = (assetId: string | null | undefined): assetId is FiatCurrency =>
  !!assetId && (FIAT_CURRENCIES as readonly string[]).includes(assetId.toUpperCase());

export type FeeKind = "TRADING" | "NETWORK" | "IBC" | "GAS" | "OTHER";

/**
 * Transaction normalisée.
 *
 * Conventions par type (le moteur s'appuie dessus) :
 *  - BUY            asset/quantity achetés ; fiatValue = montant payé hors frais.
 *  - SELL           asset/quantity vendus ; fiatValue = produit brut de la vente.
 *  - SWAP           asset/quantity CÉDÉS → counterAsset/counterQuantity REÇUS ;
 *                   fiatValue = valeur de marché de l'échange.
 *  - INTERNAL_TRANSFER  walletId (source) → counterWalletId (destination).
 *  - STAKING_REWARD / AIRDROP  fiatValue = valeur au moment de la réception.
 *  - TRANSFER_IN / DEPOSIT     entrée dans le périmètre ; costBasisOverride
 *                   = coût d'acquisition connu (sinon fiatValue).
 *  - TRANSFER_OUT / WITHDRAWAL sortie du périmètre ; fiatValue = valeur sortie.
 *  - FEE            quantity de l'actif consommée en frais.
 *  - DELEGATE / UNDELEGATE / REDELEGATE  informatifs : les tokens délégués
 *                   restent détenus. Seuls les frais sont comptabilisés.
 */
export interface Transaction {
  id: string;
  walletId: string | null;
  timestamp: string; // ISO 8601 UTC
  type: TxType;
  asset: string; // id canonique (ex. "atom")
  quantity: string; // toujours positif
  priceAtTransaction?: string | null; // prix unitaire en devise de référence
  fiatValue?: string | null; // valeur totale de la jambe principale
  currency: FiatCurrency;

  counterAsset?: string | null;
  counterQuantity?: string | null;
  counterWalletId?: string | null;

  feeAsset?: string | null; // id d'actif crypto OU code fiat (EUR…)
  feeAmount?: string | null;
  feeValue?: string | null; // valeur fiat du frais si connue
  feeKind?: FeeKind | null;

  costBasisOverride?: string | null;
  /**
   * Hors calcul : transaction réelle, conservée et affichée pour retracer
   * l'historique, mais déjà couverte par un solde d'ouverture importé.
   */
  excluded?: boolean;
  /**
   * DEPOSIT / TRANSFER_IN uniquement : capital fiat réellement versé pour ces
   * tokens, s'il diffère de leur coût (ex. solde d'ouverture acheté avec des
   * plus-values réinjectées). La différence coût − capital est comptée comme
   * plus-value historique réalisée.
   */
  investedOverride?: string | null;

  txHash?: string | null;
  source: string; // "manual" | "import:<batch>" | "sync:cosmoshub" …
  externalId?: string | null; // clé d'idempotence (hash:index…)
  status: TxStatus;
  reviewReason?: string | null;
  notes?: string | null;
  importBatchId?: string | null;
}

export interface Wallet {
  archived?: boolean;
  id: string;
  name: string;
  network: string; // "cosmoshub" | "osmosis" | "ethereum" | "bitcoin" | "manual"
  address: string | null;
  /** false seulement si la case « m'appartient » est décochée (absent dans d'anciennes données = à toi : tester `=== false`) */
  isOwned: boolean;
  createdAt: string;
  lastSync: string | null;
  syncCursor: string | null;
}

export interface Asset {
  id: string;
  symbol: string;
  name: string;
  network: string | null;
  contractAddress: string | null;
  coingeckoId: string | null;
  decimals: number;
}

export type WarningCode =
  | "MISSING_PRICE"
  | "BUY_WITHOUT_COST"
  | "SELL_WITHOUT_PROCEEDS"
  | "SWAP_WITHOUT_VALUE"
  | "REWARD_WITHOUT_VALUE"
  | "TRANSFER_WITHOUT_BASIS"
  | "INSUFFICIENT_BALANCE"
  | "FEE_WITHOUT_VALUE"
  | "NEEDS_REVIEW"
  | "UNSUPPORTED_TYPE";

export interface EngineWarning {
  code: WarningCode;
  txId?: string;
  asset?: string;
  message: string;
}
