import { tr } from "./i18n";

/**
 * Fin d'une synchro de plusieurs wallets : UN seul message court pour les échecs (le détail reste
 * dans Wallets) — jamais un message par wallet, chacun à fermer, qui couvrait l'écran du téléphone.
 * null = synchro arrêtée à la main (rien à dire) ; "" = tout s'est bien passé.
 */
export function syncSummary(res: { ok: boolean; wallet: string; message: string }[]): string | null {
  const stopped = res.filter((r) => !r.ok && /arrêt/i.test(r.message));
  const failed = res.filter((r) => !r.ok && !/arrêt/i.test(r.message));
  if (stopped.length && !failed.length) return null;
  if (!failed.length) return "";
  const net = failed.filter((r) => /error sending request|failed to fetch|network|injoignable|ne répond pas|HTTP 5\d\d|timed? ?out|délai/i.test(r.message)).length;
  const names = failed.slice(0, 3).map((r) => r.wallet).join(", ") + (failed.length > 3 ? tr(" et {0} autre{1}", failed.length - 3, failed.length > 4 ? "s" : "") : "");
  return net === failed.length
    ? tr("Synchro : {0}/{1} wallets non lus — serveurs injoignables pour le moment. {2}. Réessaie plus tard.", failed.length, res.length, names)
    : tr("Synchro : {0}/{1} wallets non lus ({2}). Détail dans Wallets.", failed.length, res.length, names);
}
