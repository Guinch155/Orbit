import { useEffect, useState } from "react";
import { useApp } from "./context";
import { Modal } from "./components";
import { tr } from "./i18n";

/**
 * À l'ouverture d'Orbit : l'essentiel à savoir. Revient à chaque ouverture tant que « J'ai compris,
 * ne plus afficher » n'est pas coché. Réglage `welcome_seen` (gardé dans les sauvegardes : une fois
 * coché, jamais réaffiché, même après une restauration).
 */
export function WelcomeModal() {
  const { app } = useApp();
  const [open, setOpen] = useState(false);
  const [never, setNever] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      // navigateur piloté par les tests automatiques : pas de fenêtre (sauf « ?welcome » demandé exprès)
      if (navigator.webdriver && !location.search.includes("welcome")) return;
      const s = await app.settings();
      if (s.welcome_seen === "1") return;
      // un instant après l'ouverture : jamais pendant le démarrage de l'application (Android)
      await new Promise((r) => setTimeout(r, 1200));
      if (alive) setOpen(true);
    })();
    return () => { alive = false; };
  }, [app]);
  if (!open) return null;
  // fermée sans cocher : elle reviendra à la prochaine ouverture d'Orbit
  const close = () => { setOpen(false); if (never) void app.setSetting("welcome_seen", "1"); };
  return (
    <Modal title={tr("Bienvenue dans Orbit")} onClose={close} foot={
      <>
        <label className="btn-row welcome-never" style={{ gap: 8, marginRight: "auto", cursor: "pointer" }}>
          <input type="checkbox" checked={never} onChange={(e) => setNever(e.target.checked)} />
          {tr("J'ai compris, ne plus afficher")}
        </label>
        <button className="btn btn-primary" onClick={close}>{tr("C'est parti")}</button>
      </>
    }>
      <div className="welcome">
        <p><span aria-hidden="true">🔒 </span><strong>{tr("Orbit ne demande jamais ta phrase secrète ni ta clé privée.")}</strong>{tr(" Seulement tes adresses publiques (cosmos1…, 0x…). Si quelque chose te demande ta seed, ce n'est pas Orbit.")}</p>
        <p><span aria-hidden="true">🧭 </span><strong>{tr("Suis le guide jusqu'au bout, dans l'ordre :")}</strong></p>
        <ol>
          <li>{tr("Ajoute TOUTES tes adresses, même les anciennes (Keplr : une seule adresse cosmos1… suffit, Orbit retrouve les autres chaînes).")}</li>
          <li>{tr("Importe tes relevés d'exchange (Binance : l'historique COMPLET depuis l'ouverture du compte). Excel ou CSV.")}</li>
          <li>{tr("Lance la synchro et laisse-la finir : la première peut être longue.")}</li>
          <li>{tr("Vérifie « Tu as versé » : ça doit correspondre à ce que tu as envoyé depuis ta banque.")}</li>
        </ol>
        <p><span aria-hidden="true">🔄 </span>{tr("La synchro ne se fait que quand tu la demandes : bouton « Synchroniser », ou sur téléphone en tirant vers le bas la poignée en haut de la page.")}</p>
        <p><span aria-hidden="true">💾 </span><strong>{tr("Sauvegarde :")}</strong>{tr(" tes données restent sur cet appareil, nulle part ailleurs. Fais « Sauvegarder » (Réglages) une fois tout mis en place, puis de temps en temps ; sur PC, Orbit te le propose aussi quand tu le fermes. Garde bien ton mot de passe de sauvegarde : sans lui, le fichier chiffré est illisible.")}</p>
        <p><span aria-hidden="true">⬆️ </span><strong>{tr("Nouvelle version :")}</strong>{tr(" installe-la simplement par-dessus l'ancienne, tes données sont conservées. Sur Android, ne désinstalle PAS Orbit avant : ça efface tout. Par précaution, fais une sauvegarde juste avant de mettre à jour.")}</p>
        <p className="muted"><span aria-hidden="true">ℹ️ </span>{tr("Chaque bloc a un lien « Comment c'est calculé ? ». Orbit t'aide pour la fiscalité, mais ne remplace pas un conseiller. Une question : @Guinch_Roze sur Telegram (Réglages → « Copier le diagnostic », sans aucune adresse).")}</p>
      </div>
    </Modal>
  );
}
