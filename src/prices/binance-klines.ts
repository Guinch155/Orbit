import { withTimeout } from "./price-engine";
import { Dec } from "../core/decimal/decimal";
import type { FiatCurrency } from "../domain/types";
import type { PricePoint, PriceProvider } from "./price-engine";

/**
 * Historique long (au-delà d'un an) : cours journaliers publics de Binance,
 * gratuits et sans clé, disponibles depuis la cotation de chaque token.
 * CoinGecko gratuit ne remonte qu'à 365 jours ; ce fournisseur prend le relais
 * pour valoriser les rewards et airdrops plus anciens (ex. airdrop TIA 2023).
 * Paire en euros si elle existe, sinon en USDT convertie en euros (EURUSDT).
 */
const SYMBOLS: Record<string, string> = {
  cosmos: "ATOM", osmosis: "OSMO", celestia: "TIA", ethereum: "ETH", "staked-ether": "ETH", bitcoin: "BTC",
  chainlink: "LINK", "theta-token": "THETA", "theta-fuel": "TFUEL", "saga-2": "SAGA", "injective-protocol": "INJ",
  "dydx-chain": "DYDX", atomone: "ATONE", dymension: "DYM", "axelar": "AXL", "neutron-3": "NTRN", "usd-coin": "USDC", juno: "JUNO",
  "akash-network": "AKT", "stride": "STRD", "sei-network": "SEI", "kava": "KAVA", "evmos": "EVMOS", "secret": "SCRT",
  "band-protocol": "BAND", "persistence": "XPRT", "terra-luna-2": "LUNA", "binancecoin": "BNB", solana: "SOL",
  cardano: "ADA", polkadot: "DOT", "matic-network": "MATIC", avalanche: "AVAX", "avalanche-2": "AVAX", tether: "USDT",
};

export class BinanceKlinesProvider implements PriceProvider {
  readonly id = "binance";
  /** aucune limite d'ancienneté */
  readonly maxHistoryDays = Number.POSITIVE_INFINITY;
  constructor(private fetchFn: (url: string, init?: RequestInit) => Promise<Response>, private base = "https://api.binance.com") {}

  async current(): Promise<Map<string, { price: Dec; change24h: Dec | null; marketCap: Dec | null }>> {
    return new Map(); // les prix actuels restent fournis par CoinGecko
  }

  private async klines(symbol: string, fromMs: number, toMs: number): Promise<PricePoint[] | null> {
    const r = await withTimeout(this.fetchFn, `${this.base}/api/v3/klines?symbol=${symbol}&interval=1d&startTime=${Math.floor(fromMs)}&endTime=${Math.ceil(toMs)}&limit=1000`, {});
    if (r.status === 400) return null; // paire inexistante
    if (!r.ok) throw new Error(`Binance HTTP ${r.status}`);
    const rows = (await r.json()) as [number, string, string, string, string][];
    // cours de clôture de chaque jour, daté au milieu de la journée
    return rows.map((k) => ({ ms: k[0] + 12 * 3600_000, price: Dec.from(k[4]) }));
  }

  async range(id: string, currency: FiatCurrency, fromMs: number, toMs: number): Promise<PricePoint[]> {
    const sym = SYMBOLS[id];
    if (!sym || currency !== "EUR") return [];
    const from = fromMs - 86400_000, to = toMs + 86400_000;
    if (sym === "EUR") return [];
    const direct = await this.klines(`${sym}EUR`, from, to);
    if (direct && direct.length) return direct;
    // pas de paire en euros : USDT → euros avec le cours EUR/USDT du même jour
    const usdt = sym === "USDT" || sym === "USDC" ? null : await this.klines(`${sym}USDT`, from, to);
    const eur = await this.klines("EURUSDT", from, to);
    if (!eur || !eur.length) return [];
    const eurAt = (ms: number) => eur.reduce((best, p) => (Math.abs(p.ms - ms) < Math.abs(best.ms - ms) ? p : best)).price;
    if (sym === "USDT" || sym === "USDC") return eur.map((p) => ({ ms: p.ms, price: Dec.ONE.div(p.price) }));
    return (usdt ?? []).map((p) => ({ ms: p.ms, price: p.price.div(eurAt(p.ms)) }));
  }
}
