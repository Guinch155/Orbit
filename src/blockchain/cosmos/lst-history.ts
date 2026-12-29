import type { FetchFn } from "../common/connector";
import { ARCHIVE_REST, ARCHIVE_SPAN, COSMOS_CHAINS } from "./chains";
import { pickRate } from "./vaults";

/** Jours relus (un peu plus que le compte rond : l'heure exacte vient ensuite du bloc). */
const DAYS = [1.05, 2.1, 3.1, 5.1, 7.1, 10, 14, 21, 30.1];
const DAY = 86_400_000;

/**
 * Anciens taux d'un token de staking liquide, lus sur la blockchain à la hauteur de blocs passés : son rendement est connu dès le
 * premier jour, sans attendre les relevés d'Orbit. Seulement avant `before` (premier relevé connu), 30 jours au plus.
 * `done` : tout est lu, ou le token n'existait pas encore avant. Rien d'inventé : un bloc illisible arrête la lecture.
 */
export async function pastRates(fetchFn: FetchFn, contract: string, query: string, before: number, signalMs = 15_000): Promise<{ points: [string, bigint][]; done: boolean }> {
  const archive = ARCHIVE_REST.cosmoshub ?? [];
  const servers = [...COSMOS_CHAINS.cosmoshub!.restEndpoints.filter((b) => !/publicnode|cosmos\.directory/.test(b)), ...archive];
  const get = async (base: string, path: string, height?: number): Promise<{ ok: boolean; text: string; body: any }> => {
    if (ARCHIVE_SPAN[base]) await new Promise((r) => setTimeout(r, 1100)); // une demande par seconde sur l'archive
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), signalMs);
    try {
      const res = await fetchFn(base + path, { signal: ctrl.signal, ...(height ? { headers: { "x-cosmos-block-height": String(height) } } : {}) } as never), text = await res.text();
      let body: unknown = null; try { body = JSON.parse(text); } catch { /* corps non JSON */ }
      return { ok: res.ok, text, body };
    } catch (e) { return { ok: false, text: (e as Error).message, body: null }; } finally { clearTimeout(timer); }
  };
  const timeOf = async (path: string): Promise<{ height: number; at: number } | null> => {
    for (const b of servers) { const h = (await get(b, `/cosmos/base/tendermint/v1beta1/blocks/${path}`)).body?.block?.header, at = Date.parse(h?.time), height = Number(h?.height); if (at > 0 && height > 0 && (path === "latest" || height === Number(path))) return { height, at }; }
    return null;
  };
  const points: [string, bigint][] = [], top = await timeOf("latest");
  if (!top) return { points, done: false };
  const path = `/cosmwasm/wasm/v1/contract/${contract}/smart/${encodeURIComponent(btoa(JSON.stringify({ [query]: {} })))}`;
  let perBlock = 5700; // ms, corrigé à chaque bloc lu
  for (const d of DAYS) {
    if (top.at - d * DAY >= before) continue; // déjà relevé
    const height = Math.round(top.height - (d * DAY) / perBlock);
    let rate: bigint | null = null;
    for (const b of servers) {
      const r = await get(b, path, height);
      if (r.ok) { rate = pickRate(r.body?.data); if (rate !== null) break; continue; }
      if (/no such contract/i.test(r.text)) return { points, done: true }; // pas encore créé à cette date
    }
    const block = rate === null ? null : await timeOf(String(height));
    if (rate === null || !block) return { points, done: false };
    perBlock = (top.at - block.at) / (top.height - height);
    if (block.at < before) points.unshift([new Date(block.at).toISOString(), rate]);
  }
  return { points, done: true };
}
