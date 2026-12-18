/**
 * Verrouillage d'Orbit (écran) : mot de passe propre à CET appareil, demandé au démarrage et
 * après un temps sans utilisation. Seule une empreinte PBKDF2 (sel aléatoire) est gardée, dans
 * le stockage local du navigateur / de l'application — jamais dans les sauvegardes (une
 * sauvegarde restaurée ailleurs n'emporte pas ce verrou), jamais le mot de passe lui-même.
 *
 * Le verrou cache Orbit à l'écran ; il ne chiffre pas les données sur le disque (c'est le rôle
 * de la sauvegarde chiffrée).
 */

export type LockConfig = {
  v: 1;
  salt: string; // base64
  iter: number;
  hash: string; // base64, PBKDF2-SHA-256 (256 bits)
  minutes: number; // inactivité avant verrouillage ; 0 = jamais (démarrage et « Verrouiller » seulement)
  atStart: boolean; // demander le mot de passe à chaque ouverture d'Orbit
};

const KEY = "orbit_lock";
const FAIL_KEY = "orbit_lock_fail";
const ACTIVE_KEY = "orbit_lock_active"; // sessionStorage : dernière activité (survit à un rechargement, pas à une fermeture)
export const RESET_KEY = "orbit_lock_reset"; // sessionStorage : « mot de passe oublié » → la restauration retire le verrou
export const LOCK_DELAYS = [1, 5, 15, 30, 60, 0] as const;
export const PIN_LENGTH = 4;
export const isPin = (s: string) => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(s);
const ITER = 310_000;

const b64 = (u: Uint8Array) => { let s = ""; for (const c of u) s += String.fromCharCode(c); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function store(): Storage | null { try { return globalThis.localStorage ?? null; } catch { return null; } }
function session(): Storage | null { try { return globalThis.sessionStorage ?? null; } catch { return null; } }

async function derive(password: string, salt: Uint8Array, iter: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: iter }, key, 256);
  return new Uint8Array(bits);
}

export async function makeLock(password: string, minutes: number, atStart: boolean, iter = ITER): Promise<LockConfig> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { v: 1, salt: b64(salt), iter, hash: b64(await derive(password, salt, iter)), minutes, atStart };
}

export async function checkPassword(cfg: LockConfig, password: string): Promise<boolean> {
  const got = await derive(password, unb64(cfg.salt), cfg.iter);
  const want = unb64(cfg.hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i]! ^ want[i]!;
  return diff === 0;
}

export function readLock(): LockConfig | null {
  try {
    const raw = store()?.getItem(KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as LockConfig;
    return c && c.v === 1 && c.salt && c.hash && c.iter > 0 ? { ...c, minutes: Number(c.minutes) || 0, atStart: c.atStart !== false } : null;
  } catch { return null; }
}

export function writeLock(cfg: LockConfig | null): void {
  const s = store(); if (!s) return;
  try { if (cfg) s.setItem(KEY, JSON.stringify(cfg)); else { s.removeItem(KEY); s.removeItem(FAIL_KEY); } } catch { /* stockage plein ou refusé */ }
  globalThis.dispatchEvent?.(new Event("orbit:lock-config"));
}

/* ── Activité ──────────────────────────────────────────────────────────── */

export function markActive(now = Date.now()): void { try { session()?.setItem(ACTIVE_KEY, String(now)); } catch { /* sans importance */ } }
export function lastActive(): number | null { try { const v = Number(session()?.getItem(ACTIVE_KEY)); return v > 0 ? v : null; } catch { return null; } }
export function clearActive(): void { try { session()?.removeItem(ACTIVE_KEY); } catch { /* sans importance */ } }

/** Verrouillé à l'ouverture ? Oui si demandé au démarrage — sauf simple rechargement de la page
 *  pendant une session encore active (changement de langue, retour d'une restauration…). */
export function lockedAtStart(cfg: LockConfig | null, now = Date.now()): boolean {
  if (!cfg) return false;
  const last = lastActive();
  if (last == null) return cfg.atStart;
  return isIdle(cfg, last, now);
}

/** Trop longtemps sans utilisation ? */
export function isIdle(cfg: LockConfig, last: number, now = Date.now()): boolean {
  return cfg.minutes > 0 && now - last >= cfg.minutes * 60_000;
}

/* ── Essais ratés : attente croissante (gardée même après un rechargement) ── */

type Fails = { n: number; until: number };
function readFails(): Fails { try { const f = JSON.parse(store()?.getItem(FAIL_KEY) ?? "null"); return f && f.n >= 0 ? f : { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; } }

/** Millisecondes à attendre avant un nouvel essai (0 = possible tout de suite). */
export function waitBeforeTry(now = Date.now()): number { return Math.max(0, readFails().until - now); }

/** Après 5 essais ratés : 30 s, puis le double à chaque nouvel échec (au plus 15 min). */
export function recordFail(now = Date.now()): number {
  const f = readFails(); const n = f.n + 1;
  const wait = n < 5 ? 0 : Math.min(15 * 60_000, 30_000 * 2 ** (n - 5));
  try { store()?.setItem(FAIL_KEY, JSON.stringify({ n, until: now + wait })); } catch { /* sans importance */ }
  return wait;
}
export function clearFails(): void { try { store()?.removeItem(FAIL_KEY); } catch { /* sans importance */ } }

/** Après une restauration lancée depuis « Mot de passe oublié ? » : le verrou est retiré. */
export function consumeResetAfterRestore(): void {
  try { if (session()?.getItem(RESET_KEY) === "1") { session()?.removeItem(RESET_KEY); writeLock(null); clearActive(); } } catch { /* sans importance */ }
}
