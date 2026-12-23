/**
 * Nouvelle version d'Orbit ? Une petite requête à l'ouverture, à la fin d'une synchro et toutes les 3 h
 * (au plus une toutes les 5 minutes), et à la demande :
 * la dernière publication du dépôt GitHub d'Orbit. Rien n'est envoyé (aucune adresse, aucune
 * donnée) ; rien n'est téléchargé ni installé tout seul : Orbit le signale, tu choisis (update-install.ts).
 */
const ORBIT_VERSION: string = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ORBIT_VERSION || "";

export const RELEASES_API = "https://api.github.com/repos/Guinch155/Orbit/releases/latest";
export const RELEASES_PAGE = "https://github.com/Guinch155/Orbit/releases/latest";
const KEY = "orbit_update";
/** Écart minimal entre deux vérifications automatiques (ouverture, fin de synchro, toutes les 3 h). */
export const MIN_GAP = 5 * 60_000;
/** Après un échec (pas de réseau…) : nouvel essai possible au bout d'une minute. */
const RETRY_GAP = 60_000;
export const UPDATE_EVENT = "orbit:update";

export type UpdateInfo = { checked: number; latest: string | null; url: string; file: string | null; /** adresse, taille et empreinte du fichier de cet appareil */ fileUrl?: string; size?: number; sha256?: string; /** note de version (Markdown) */ notes?: string; error?: string };

/** « v1.30.0 » / « 1.30 » → [1, 30, 0] */
export function parseVersion(v: string): number[] | null {
  const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
}
export function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest), b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i]! !== b[i]!) return a[i]! > b[i]!;
  return false;
}

/** Le fichier à prendre pour CET appareil, parmi ceux de la publication. */
export function fileFor(names: string[], platform: { tauri: boolean; ua: string }): string | null {
  const ua = platform.ua;
  const pick = (re: RegExp) => names.find((n) => re.test(n)) ?? null;
  if (!platform.tauri) return pick(/^Orbit\.html$/i);
  if (/android/i.test(ua)) return pick(/\.apk$/i);
  if (/windows/i.test(ua)) return pick(/setup\.exe$/i) ?? pick(/\.msi$/i);
  if (/mac os|macintosh/i.test(ua)) return pick(/\.dmg$/i);
  if (/linux/i.test(ua)) return pick(/\.AppImage$/i) ?? pick(/\.deb$/i);
  return null;
}

export function storedUpdate(): UpdateInfo | null {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); return v && typeof v.checked === "number" ? v : null; } catch { return null; }
}
function store(u: UpdateInfo) {
  try { localStorage.setItem(KEY, JSON.stringify(u)); } catch { /* sans importance */ }
  window.dispatchEvent(new Event(UPDATE_EVENT));
}

/** Version plus récente disponible (sinon null), d'après la dernière vérification. */
export function availableUpdate(current = ORBIT_VERSION): UpdateInfo | null {
  const u = storedUpdate();
  return u?.latest && current && isNewer(u.latest, current) ? u : null;
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function getFetch(): Promise<Fetch> {
  if (TAURI) { const http = await import("@tauri-apps/plugin-http"); return (u, i) => http.fetch(u, i); }
  return (u, i) => fetch(u, i);
}

/** Interroge GitHub. `force` : même si la dernière vérification est toute récente. */
export async function checkForUpdate(force = false, fetchFn?: Fetch, platform = { tauri: TAURI, ua: typeof navigator === "undefined" ? "" : navigator.userAgent }): Promise<UpdateInfo> {
  const prev = storedUpdate();
  if (!force && prev && Date.now() - prev.checked < (prev.error ? RETRY_GAP : MIN_GAP)) return prev;
  const f = fetchFn ?? await getFetch();
  try {
    let latest: string | null = null, url = RELEASES_PAGE, file: string | null = null, known = false;
    let extra: Pick<UpdateInfo, "fileUrl" | "size" | "sha256" | "notes"> = {};
    try {
      // GitHub refuse toute requête sans « User-Agent » : le navigateur l'ajoute seul, pas le client
      // réseau de l'application (Android, PC) — on le donne toujours
      const r = await f(RELEASES_API, { headers: { Accept: "application/vnd.github+json", "User-Agent": "Orbit-update-check" } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json() as { tag_name?: string; html_url?: string; body?: string; assets?: { name: string; browser_download_url?: string; size?: number; digest?: string }[] };
      if (!j.tag_name || !parseVersion(j.tag_name)) throw new Error("réponse inattendue");
      latest = j.tag_name.replace(/^v/, ""); url = j.html_url || RELEASES_PAGE;
      file = fileFor((j.assets ?? []).map((a) => a.name), platform);
      known = true;
      const a = j.assets?.find((x) => x.name === file);
      extra = { fileUrl: a?.browser_download_url, size: a?.size, sha256: /^sha256:([0-9a-f]{64})$/i.exec(a?.digest ?? "")?.[1]?.toLowerCase(), notes: j.body?.slice(0, 40_000) };
    } catch (apiErr) {
      // secours : la page « dernière version » redirige vers …/releases/tag/vX.Y.Z (sans limite de l'API)
      const r = await f(RELEASES_PAGE, { headers: { "User-Agent": "Orbit-update-check" } }).catch(() => null);
      const m = r?.url ? /\/releases\/tag\/v?(\d+\.\d+(?:\.\d+)?)/.exec(r.url) : null;
      if (!m) throw apiErr;
      latest = m[1]!; url = r!.url;
    }
    // application : une version n'est annoncée que si son fichier pour CET appareil est déjà publié
    // (les builds Android, Windows… arrivent l'un après l'autre)
    if (platform.tauri && (!known || !file)) {
      // Une redirection ne prouve pas la présence du fichier ; ne jamais mélanger
      // la version précédente et l’URL d’une nouvelle release sans installateur.
      // Interface de GitHub momentanément indisponible : une version déjà vue avec son fichier reste annoncée.
      if (!known && prev?.latest && prev.file && prev.latest === latest) { file = prev.file; extra = { fileUrl: prev.fileUrl, size: prev.size, sha256: prev.sha256, notes: prev.notes }; }
      else { latest = null; file = null; }
    }
    const info: UpdateInfo = { checked: Date.now(), latest, url, file, ...extra };
    store(info);
    return info;
  } catch (e) {
    // échec : dernier résultat connu gardé, nouvel essai à la prochaine occasion (après une minute)
    const info: UpdateInfo = { ...(prev ?? { latest: null, url: RELEASES_PAGE, file: null }), checked: Date.now(), error: (e as Error).message || "échec" };
    store(info);
    return info;
  }
}
