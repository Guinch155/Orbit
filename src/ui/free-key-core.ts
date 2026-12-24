import { EVM_CHAINS } from "../blockchain/evm/connector";
/** Clés gratuites : laquelle pour quel réseau, et comment reconnaître une clé copiée. */
export type KeyKind = "blockscout" | "alchemy";
export const KEY_SITE: Record<KeyKind, string> = { blockscout: "https://dev.blockscout.com/", alchemy: "https://dashboard.alchemy.com/" };
export const KEY_NAME: Record<KeyKind, string> = { blockscout: "Blockscout", alchemy: "Alchemy" };
export const keySetting = (k: KeyKind) => `${k}_api_key` as const;

/** Clé demandée par ce réseau, si elle manque encore. */
export function missingKey(network: string, s: Record<string, string | undefined>): KeyKind | null {
  if (network === "ethereum" || !EVM_CHAINS[network]?.blockscout) return null;
  if (network === "base") return s.alchemy_api_key?.trim() ? null : "alchemy";
  return s.blockscout_api_key?.trim() ? null : "blockscout";
}

/** Réseaux où chaque clé sert (seule source, ou secours quand la lecture ordinaire échoue). */
export const KEY_NETS: Record<KeyKind, readonly string[]> = {
  blockscout: ["arbitrum", "optimism", "scroll", "unichain", "ethereum"],
  alchemy: ["base", "solana", "ethereum", "arbitrum", "optimism", "scroll", "unichain"],
};
/** Wallets que cette clé peut débloquer : dernière lecture en échec ou incomplète (jamais lus : l'utilisateur choisit). */
export function stuckWallets(kind: KeyKind, wallets: { id: string; network: string; address?: string | null }[], s: Record<string, string | undefined>): string[] {
  return wallets.filter((w) => {
    if (!w.address || !KEY_NETS[kind].includes(w.network)) return false;
    try { const st = JSON.parse(s[`sync_status:${w.id}`] || "null") as { ok?: boolean; message?: string } | null; return !!st && !/arrêt/i.test(st.message ?? "") && (!st.ok || /à compléter \(|illisible/.test(st.message ?? "")); } catch { return false; }
  }).map((w) => w.id);
}

/** Clé enregistrée, mais réseau pas activé chez Alchemy. */
export const keyClosed = (s: Record<string, string | undefined>, status: { message: string } | null | undefined): boolean => !!s.alchemy_api_key?.trim() && /clé Alchemy sans accès/.test(status?.message ?? "");
export const netLabel = (network: string) => EVM_CHAINS[network]?.label ?? "Solana";

/** Solana et Ethereum se lisent sans clé ; quand les serveurs publics refusent, la clé Alchemy gratuite est proposée (jamais imposée). */
export function helpfulKey(network: string, s: Record<string, string | undefined>, status: { ok: boolean; message: string } | null | undefined): KeyKind | null {
  if ((network !== "solana" && network !== "ethereum") || s.alchemy_api_key?.trim() || !status) return null;
  return (!status.ok && !/arrêt/i.test(status.message)) || /à compléter \(/.test(status.message) ? "alchemy" : null;
}

/**
 * Clé trouvée dans un texte copié. `sure` : forme propre au service, enregistrée sans rien demander. Sinon (suite de
 * lettres qui pourrait être un mot de passe) : seulement proposée, jamais envoyée sans l'accord de l'utilisateur.
 */
export function keyIn(kind: KeyKind, text: string): { key: string; sure: boolean } | null {
  const t = text.trim();
  if (kind === "blockscout") { const m = /\bproapi_[\w-]{8,100}/.exec(t); return m ? { key: m[0], sure: true } : null; }
  const m = /\.g\.alchemy\.com\/v2\/([\w-]{20,64})/.exec(t);
  if (m) return { key: m[1]!, sure: true };
  return /^[\w-]{28,40}$/.test(t) ? { key: t, sure: false } : null;
}
