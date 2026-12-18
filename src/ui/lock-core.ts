/**
 * Verrouillage d'Orbit — application Android uniquement : Orbit se cache à l'ouverture et après
 * un temps sans utilisation, et se déverrouille par le verrouillage du TÉLÉPHONE (code, schéma
 * ou empreinte, fenêtre du système Android). Orbit ne garde aucun code : seulement le réglage
 * (délai, à l'ouverture), propre à l'appareil, jamais dans les sauvegardes.
 *
 * Le verrou cache Orbit à l'écran ; il ne chiffre pas les données (c'est le rôle de la sauvegarde chiffrée).
 */

export type LockConfig = {
  v: 2;
  minutes: number; // inactivité avant verrouillage ; 0 = jamais (ouverture et « Verrouiller » seulement)
  atStart: boolean; // demander le déverrouillage à chaque ouverture d'Orbit
};

const KEY = "orbit_lock";
const ACTIVE_KEY = "orbit_lock_active"; // sessionStorage : dernière activité (survit à un rechargement, pas à une fermeture)
export const LOCK_DELAYS = [1, 5, 15, 30, 60, 0] as const;

/** Simulation pour les tests navigateur (posée avant le chargement par Playwright) ; jamais dans l'application. */
type Sim = { auth: () => Promise<void> };
const sim = (): Sim | null => (globalThis as unknown as { __ORBIT_LOCK_SIM?: Sim }).__ORBIT_LOCK_SIM ?? null;

const IS_ANDROID = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
const IN_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Le verrouillage n'existe que dans l'application Android (le PC a déjà son propre verrouillage). */
export function lockSupported(): boolean { return !!sim() || (IN_TAURI && IS_ANDROID); }

/** Fenêtre du système : code, schéma ou empreinte du téléphone. Rejette si annulé ou impossible. */
export async function deviceAuth(reason: string): Promise<void> {
  const s = sim();
  if (s) return s.auth();
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("plugin:biometric|authenticate", {
    reason,
    allowDeviceCredential: true, // code ou schéma du téléphone, pas seulement l'empreinte
    title: "Orbit",
    confirmationRequired: false,
  });
}

/** Erreur « aucun verrouillage d'écran sur ce téléphone » (à distinguer d'une simple annulation). */
export function noDeviceLock(err: unknown): boolean {
  const m = String((err as Error)?.message ?? err ?? "");
  return /not ?enrolled|none ?enrolled|no ?(biometric|credential|hardware)|not ?available|unavailable|passcode not set|NO_DEVICE_CREDENTIAL|NONE_ENROLLED/i.test(m);
}

function store(): Storage | null { try { return globalThis.localStorage ?? null; } catch { return null; } }
function session(): Storage | null { try { return globalThis.sessionStorage ?? null; } catch { return null; } }

export function readLock(): LockConfig | null {
  if (!lockSupported()) return null;
  try {
    const c = JSON.parse(store()?.getItem(KEY) ?? "null") as LockConfig | null;
    return c && c.v === 2 ? { v: 2, minutes: Number(c.minutes) || 0, atStart: c.atStart !== false } : null;
  } catch { return null; }
}

export function writeLock(cfg: LockConfig | null): void {
  const s = store(); if (!s) return;
  try { if (cfg) s.setItem(KEY, JSON.stringify(cfg)); else s.removeItem(KEY); } catch { /* stockage refusé */ }
  globalThis.dispatchEvent?.(new Event("orbit:lock-config"));
}

/* ── Activité ──────────────────────────────────────────────────────────── */

export function markActive(now = Date.now()): void { try { session()?.setItem(ACTIVE_KEY, String(now)); } catch { /* sans importance */ } }
export function lastActive(): number | null { try { const v = Number(session()?.getItem(ACTIVE_KEY)); return v > 0 ? v : null; } catch { return null; } }

/** Verrouillé à l'ouverture ? Oui si demandé — sauf simple rechargement pendant une session encore active. */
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
