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
        <p><span aria-hidden="true">🔒 </span><strong>{tr("Jamais ta phrase secrète ni ta clé privée")}</strong>{tr(" : seulement tes adresses publiques (cosmos1…, 0x…). Si on te demande ta seed, ce n'est pas Orbit.")}</p>
        <p><span aria-hidden="true">🧭 </span><strong>{tr("Pour bien démarrer, suis le guide :")}</strong>{tr(" ajoute TOUTES tes adresses (Keplr : une seule cosmos1… suffit), importe tes relevés d'exchange COMPLETS, lance la synchro et laisse-la finir, puis vérifie « Tu as versé ».")}</p>
        <p><span aria-hidden="true">🔄 </span><strong>{tr("Synchro :")}</strong>{tr(" seulement quand tu la demandes. Bouton « Synchroniser », ou sur téléphone tire la page vers le bas quand tu es tout en haut.")}</p>
        <p><span aria-hidden="true">💾 </span><strong>{tr("Sauvegarde :")}</strong>{tr(" tes données restent sur cet appareil. Réglages → « Sauvegarder » (chiffrée : garde bien ton mot de passe) ou « En clair (.json) », enregistrée où tu veux.")}</p>
        <p><span aria-hidden="true">⬆️ </span><strong>{tr("Mise à jour :")}</strong>{tr(" installe-la par-dessus, tes données restent. Sur Android, ne désinstalle PAS Orbit avant.")}</p>
        <p className="muted"><span aria-hidden="true">ℹ️ </span>{tr("🔔 la cloche : ce qui demande ton attention. Chaque bloc explique son calcul. Une question : @Guinch_Roze sur Telegram.")}</p>
      </div>
    </Modal>
  );
}
