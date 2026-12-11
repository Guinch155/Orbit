import { useSyncExternalStore } from "react";

/**
 * Réglages d'affichage partagés en direct entre les blocs de l'écran (ex. vue « Tous / Staking »
 * lue par « Tes tokens » ET par l'accueil). Changer l'un met à jour ceux qui l'utilisent, tout de
 * suite, sans relire les réglages ni rafraîchir toute la page (le graphique d'évolution, etc.) ;
 * l'enregistrement se fait en arrière-plan, silencieusement.
 */
const live = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** Valeur affichée : celle choisie à l'instant, sinon celle enregistrée (`saved`). */
export function useUiPref(key: string, saved: string | undefined): string | undefined {
  const v = useSyncExternalStore(subscribe, () => live.get(key));
  return v ?? saved;
}

export function setUiPref(app: { setSetting: (k: string, v: string, o?: { silent?: boolean }) => Promise<void> }, key: string, value: string): Promise<void> {
  live.set(key, value);
  listeners.forEach((f) => f());
  return app.setSetting(key, value, { silent: true });
}
