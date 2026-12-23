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
