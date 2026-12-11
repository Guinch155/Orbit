
import { tr } from "./i18n";/**
 * Sauvegarde chiffrée (pour un dossier synchronisé : Google Drive, OneDrive…).
 * AES-256-GCM, clé dérivée du mot de passe par PBKDF2-SHA256 (600 000 tours), sel et
 * vecteur aléatoires : tout se fait sur l'appareil, avant l'écriture. Sans le mot de passe,
 * le fichier est illisible — pour Google comme pour quiconque.
 */
export const ENC_FORMAT = "orbit-chiffre-1";
const ITER = 600_000;

const b64 = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function keyFrom(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptBackup(json: string, password: string): Promise<string> {
  if (!password) throw new Error(tr("Mot de passe manquant"));
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt, ITER);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(json)));
  return JSON.stringify({ format: ENC_FORMAT, kdf: "PBKDF2-SHA256", iterations: ITER, salt: b64(salt), iv: b64(iv), data: b64(data) });
}

export function isEncryptedBackup(text: string): boolean {
  return text.trimStart().startsWith("{") && text.includes(`"format":"${ENC_FORMAT}"`);
}

export async function decryptBackup(text: string, password: string): Promise<string> {
  const o = JSON.parse(text) as { format?: string; iterations?: number; salt: string; iv: string; data: string };
  if (o.format !== ENC_FORMAT) throw new Error(tr("Ce fichier n'est pas une sauvegarde chiffrée d'Orbit"));
  const key = await keyFrom(password, unb64(o.salt), o.iterations ?? ITER);
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(o.iv) as BufferSource }, key, unb64(o.data) as BufferSource));
  } catch {
    throw new Error(tr("Mot de passe incorrect (ou fichier abîmé)"));
  }
}

/**
 * Déchiffrement tolérant aux erreurs de saisie courantes sur téléphone : espace ajouté à la fin,
 * majuscule mise d'office sur la première lettre (clavier) — et, en dernier recours, le mot de
 * passe enregistré sur cet appareil pour la sauvegarde automatique (le même sur PC et téléphone).
 */
export async function decryptBackupFlexible(text: string, password: string, saved?: string | null): Promise<string> {
  return (await decryptBackupWith(text, password, saved)).json;
}

/** Idem, et dit quel mot de passe a fonctionné (il devient celui des sauvegardes de l'appareil). */
export async function decryptBackupWith(text: string, password: string, saved?: string | null): Promise<{ json: string; password: string }> {
  const flip = (p: string) => (p ? (p[0] === p[0]!.toUpperCase() ? p[0]!.toLowerCase() : p[0]!.toUpperCase()) + p.slice(1) : p);
  const tries = [...new Set([password, password.trim(), flip(password.trim()), ...(saved ? [saved] : [])].filter((p) => p.length > 0))];
  let last: unknown = null;
  for (const p of tries) {
    try { return { json: await decryptBackup(text, p), password: p }; } catch (e) { last = e; if (!/Mot de passe incorrect/.test((e as Error).message)) throw e; }
  }
  throw last ?? new Error(tr("Mot de passe incorrect (ou fichier abîmé)"));
}
