import type { FetchFn } from "../blockchain/common/connector";

// Choix local à cet appareil, absent des exports et des restaurations.
export const RESOURCE_KEY = "orbit_github_resources";
export function githubResourcesEnabled() {
  try { return localStorage.getItem(RESOURCE_KEY) === "1"; }
  catch { return false; }
}

export function allowResource(url: string) {
  if (!url || url.startsWith("data:") || url.startsWith("blob:")) return true;
  try {
    const host = new URL(url, "https://local.invalid").hostname.replace(/\.+$/, "");
    return !/(^|\.)(github\.com|githubusercontent\.com|github\.io|githubassets\.com)$/.test(host) || githubResourcesEnabled();
  } catch { return false; }
}

export function withResourcePolicy(fetchFn: FetchFn): FetchFn {
  return async (url, init) => {
    if (!allowResource(url)) throw new Error("Accès aux ressources GitHub désactivé");
    return fetchFn(url, init);
  };
}
