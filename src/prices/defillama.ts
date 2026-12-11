import { withTimeout } from "./price-engine";
import { Dec } from "../core/decimal/decimal";
import type { FiatCurrency } from "../domain/types";
import type { PricePoint, PriceProvider } from "./price-engine";

/**
 * Historique complet, gratuit et sans clé : DefiLlama (coins.llama.fi), qui reprend les
 * identifiants CoinGecko et remonte jusqu'à la cotation de chaque token. Prend le relais
 * de CoinGecko gratuit (365 jours) pour les tokens absents de Binance (STRD, CMDX, NTRN,
 * stATOM…). Cours en dollars, convertis en euros avec le cours de l'euro du même jour.
 */
const DAY = 86400_000;
const EUR_REF = "coingecko:tether-eurt";
const EUR_REF2 = "coingecko:euro-coin";

/** Nom DefiLlama d'un réseau Orbit (prix d'un token par son adresse de contrat). */
const LLAMA_CHAIN: Record<string, string> = { ethereum: "ethereum", arbitrum: "arbitrum", base: "base", optimism: "optimism", polygon: "polygon", bsc: "bsc", avalanche: "avax", zksync: "era", linea: "linea", scroll: "scroll", gnosis: "xdai", celo: "celo", unichain: "unichain", worldchain: "wc", soneium: "soneium", ink: "ink", arbitrumnova: "arbitrum_nova", mantle: "mantle", sonic: "sonic", berachain: "berachain", cronos: "cronos", zora: "zora", metis: "metis", taiko: "taiko", solana: "solana" };
/** Identifiant de prix d'un token sans fiche CoinGecko : « llama:<chaîne>:<contrat> », ou null. */
export function llamaPriceId(network: string, contract: string | null | undefined): string | null {
  const c = LLAMA_CHAIN[network];
  return c && contract ? `llama:${c}:${network === "solana" ? contract : contract.toLowerCase()}` : null;
}

export class DefiLlamaProvider implements PriceProvider {
  readonly id = "defillama";
  readonly maxHistoryDays = Number.POSITIVE_INFINITY;
  private eur = new Map<number, Dec>(); // jour (ms, minuit UTC) → dollars pour 1 €
  constructor(private fetchFn: (url: string, init?: RequestInit) => Promise<Response>, private base = "https://coins.llama.fi", private sqsBase = "https://sqs.osmosis.zone") {}

  /**
   * Prix actuels : seulement pour les tokens sans fiche CoinGecko (« llama:<chaîne>:<contrat> »,
   * ex. un token de Base ou de Solana) ; les autres restent fournis par CoinGecko.
   */
  async current(ids: string[], currency: FiatCurrency = "EUR"): Promise<Map<string, { price: Dec; change24h: Dec | null; marketCap: Dec | null }>> {
    const out = new Map<string, { price: Dec; change24h: Dec | null; marketCap: Dec | null }>();
    const llama = ids.filter((i) => i.startsWith("llama:"));
    const sqs = ids.filter((i) => i.startsWith("sqs:"));
    if ((!llama.length && !sqs.length) || (currency !== "EUR" && currency !== "USD")) return out;
    const keys = [...llama.map((i) => i.slice(6)), ...(currency === "EUR" ? [EUR_REF] : [])];
    const r = await withTimeout(this.fetchFn, `${this.base}/prices/current/${keys.join(",")}`, {});
    if (!r.ok) throw new Error(`DefiLlama HTTP ${r.status}`);
    const body = (await r.json()) as { coins?: Record<string, { price?: number }> };
    const eur = currency === "EUR" ? body.coins?.[EUR_REF]?.price : 1;
    if (!eur || !(eur > 0)) return out;
    for (const i of llama) {
      const p = body.coins?.[i.slice(6)]?.price;
      if (p && p > 0) out.set(i, { price: Dec.from((p / eur).toPrecision(12)), change24h: null, marketCap: null });
    }
    // Tokens Cosmos sans fiche CoinGecko mais échangés sur Osmosis (« sqs:<denom sur Osmosis> ») :
    // cours du routeur d'Osmosis, en dollars (USDC), convertis comme ci-dessus
    if (sqs.length) {
      const q = await withTimeout(this.fetchFn, `${this.sqsBase}/tokens/prices?base=${sqs.map((i) => encodeURIComponent(i.slice(4))).join(",")}`, {}).catch(() => null);
      const sb = q?.ok ? ((await q.json()) as Record<string, Record<string, string>>) : {};
      for (const i of sqs) {
        const p = Number(Object.values(sb[i.slice(4)] ?? {})[0]);
        if (p > 0 && Number.isFinite(p)) out.set(i, { price: Dec.from((p / eur).toPrecision(12)), change24h: null, marketCap: null });
      }
    }
    return out;
  }

  /** Cours journaliers (dollars) d'un identifiant DefiLlama entre deux dates. */
  private async chart(coin: string, fromMs: number, toMs: number): Promise<PricePoint[]> {
    const days = Math.max(1, Math.ceil((toMs - fromMs) / DAY) + 1);
    const out: PricePoint[] = [];
    // par tranches de 300 jours (taille de réponse raisonnable)
    for (let start = fromMs; start <= toMs; start += 300 * DAY) {
      const span = Math.min(300, Math.ceil((Math.min(toMs, start + 299 * DAY) - start) / DAY) + 1, days);
      const r = await withTimeout(this.fetchFn, `${this.base}/chart/${coin}?start=${Math.floor(start / 1000)}&span=${span}&period=1d&searchWidth=1d`, {});
      if (!r.ok) throw new Error(`DefiLlama HTTP ${r.status}`);
      const body = (await r.json()) as { coins?: Record<string, { prices?: { timestamp: number; price: number }[] }> };
      for (const p of body.coins?.[coin]?.prices ?? []) if (p.price > 0) out.push({ ms: p.timestamp * 1000, price: Dec.from(p.price.toPrecision(12)) });
    }
    return out;
  }

  /** Dollars pour 1 € au jour le plus proche (stablecoins euro suivis par DefiLlama). */
  private async eurRate(fromMs: number, toMs: number): Promise<(ms: number) => Dec | null> {
    const day = (ms: number) => Math.floor(ms / DAY) * DAY;
    const missing = [...Array(Math.ceil((toMs - fromMs) / DAY) + 1).keys()].some((i) => !this.eur.has(day(fromMs + i * DAY)));
    if (missing) {
      for (const ref of [EUR_REF, EUR_REF2]) {
        const pts = await this.chart(ref, fromMs - 3 * DAY, toMs + 3 * DAY).catch(() => []);
        for (const p of pts) if (p.price.gt("0.8") && p.price.lt("1.6")) this.eur.set(day(p.ms), p.price);
        if (pts.length) break;
      }
    }
    const known = [...this.eur.keys()].sort((a, b) => a - b);
    return (ms) => {
      if (!known.length) return null;
      let best = known[0]!;
      for (const k of known) if (Math.abs(k - ms) < Math.abs(best - ms)) best = k;
      return Math.abs(best - ms) <= 10 * DAY ? this.eur.get(best)! : null;
    };
  }

  async range(id: string, currency: FiatCurrency, fromMs: number, toMs: number): Promise<PricePoint[]> {
    if (currency !== "EUR" && currency !== "USD") return [];
    const from = fromMs - DAY, to = toMs + DAY;
    if (id.startsWith("sqs:")) return []; // Osmosis : pas d'historique
    const usd = await this.chart(id.startsWith("llama:") ? id.slice(6) : `coingecko:${id}`, from, to);
    if (!usd.length || currency === "USD") return usd;
    const rate = await this.eurRate(from, to);
    const out: PricePoint[] = [];
    for (const p of usd) {
      const r = rate(p.ms);
      if (r) out.push({ ms: p.ms, price: p.price.div(r) });
    }
    return out;
  }
}
