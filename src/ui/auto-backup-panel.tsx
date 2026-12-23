import { useEffect, useState } from "react";
import { useApp } from "./context";
import { AUTO_BACKUP_AVAILABLE, autoBackupConfig, setAutoBackupConfig, pickFolder, defaultLocalDir, savedBackupPassword, setBackupKeep, backupUsage, pruneBackups, MAX_KEEP } from "./auto-backup";
import { IN_APP } from "./save-file";
import { tr, locale, displayNumber } from "./i18n";

/**
 * Mot de passe des sauvegardes : tapé, puis VALIDÉ (bouton ou Entrée) — l'état est toujours
 * affiché : enregistré (✓) ou pas encore. Il sert à toutes les sauvegardes, auto et manuelles.
 */
function BackupPassword({ compact, onSaved }: { compact?: boolean; onSaved: () => void }) {
  const { toast } = useApp();
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(!AUTO_BACKUP_AVAILABLE); // téléphone : visible par défaut
  const saved = savedBackupPassword();
  const typed = pw.length > 0;
  const valid = pw.length >= 8;
  const same = valid && pw === saved;
  const save = () => {
    if (!valid) return;
    setAutoBackupConfig({ password: pw });
    setPw("");
    onSaved();
    toast(saved ? tr("Nouveau mot de passe enregistré : il sert à toutes tes sauvegardes") : tr("Mot de passe enregistré : il sert à toutes tes sauvegardes"));
  };
  return (
    <span style={{ display: "grid", gap: 4 }}>
      <form className="btn-row" style={{ gap: 6, flexWrap: "nowrap" }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input className="input" type={show ? "text" : "password"} autoComplete="new-password" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          style={{ maxWidth: 220, ...(compact ? { padding: "4px 8px" } : {}) }} value={pw} onChange={(e) => setPw(e.target.value)}
          placeholder={saved ? (show ? saved : tr("•••••••• (enregistré)")) : tr("8 caractères au moins")} aria-label={tr("Mot de passe des sauvegardes")} />
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setShow(!show)} aria-label={show ? tr("Masquer") : tr("Afficher")}>{show ? "🙈" : "👁"}</button>
        {typed && <button className="btn btn-primary btn-sm" type="submit" disabled={!valid || same}>{saved ? "Remplacer" : "Valider"}</button>}
      </form>
      <small style={{ fontSize: 12 }}>
        {!typed && saved && <span className="gain">{tr("✓ Mot de passe enregistré — utilisé pour toutes les sauvegardes")}</span>}
        {!typed && !saved && <span style={{ color: "var(--warn)" }}>{tr("Aucun mot de passe : choisis-en un puis « Valider »")}</span>}
        {typed && !valid && <span className="faint">{tr("encore ")}{8 - pw.length}{tr(" caractère")}{8 - pw.length > 1 ? "s" : ""}</span>}
        {typed && valid && !same && <span style={{ color: "var(--warn)" }}>{tr("pas encore enregistré : « ")}{saved ? "Remplacer" : "Valider"}{tr(" » ou Entrée")}</span>}
        {same && <span className="gain">{tr("c'est déjà ton mot de passe enregistré")}</span>}
      </small>
    </span>
  );
}

/**
 * Sauvegarde automatique, réglée une fois puis oubliée : deux dossiers (enregistrés dès qu'ils
 * sont choisis) et un mot de passe (validé).
 *  - PC : copie chiffrée dans Google Drive + copie en clair sur le PC, à la fermeture et chaque jour.
 *  - Téléphone : envoyer une sauvegarde chiffrée vers Drive (le PC la reprend par « Restaurer »).
 */
const mo = (b: number) => b >= 1073741824 ? displayNumber(b / 1073741824, 1, 1) + " " + tr("Go") : displayNumber(Math.max(0.1, b / 1048576), 1, 1) + " " + tr("Mo");

export function AutoBackupPanel({ onDone }: { onDone?: () => void }) {
  const [c, setC] = useState(autoBackupConfig());
  // ouvert au premier affichage s'il reste quelque chose à régler, puis laissé tel quel : le panneau
  // ne se referme plus de lui-même quand le mot de passe atteint 8 caractères en pleine frappe
  const [openAtStart] = useState(() => { const x = autoBackupConfig(); return AUTO_BACKUP_AVAILABLE ? !(x.driveDir && x.hasPassword) : !x.hasPassword; });
  const refresh = () => { setC(autoBackupConfig()); onDone?.(); };
  // place prise par les sauvegardes (relue quand le réglage, les dossiers ou la dernière sauvegarde changent)
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof backupUsage>> | null>(null);
  useEffect(() => {
    if (!AUTO_BACKUP_AVAILABLE) return;
    let live = true;
    const t = setTimeout(() => { void backupUsage().then((u) => live && setUsage(u)).catch(() => undefined); }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [c.keep, c.localDir, c.driveDir, c.last]);
  if (!IN_APP) return null;

  if (!AUTO_BACKUP_AVAILABLE) {
    // téléphone : un mot de passe, validé une fois ; « Sauvegarder » fait le reste
    return (
      <details className="data-more" open={openAtStart}>
        <summary>{tr("Sauvegarde sur Google Drive · ")}{c.hasPassword ? <span className="gain">{tr("prête")}</span> : <span style={{ color: "var(--warn)" }}>{tr("mot de passe à choisir")}</span>}</summary>
        <div style={{ marginTop: 8 }}><BackupPassword onSaved={() => setC(autoBackupConfig())} /></div>
        <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{tr("Sur le téléphone, la sauvegarde est manuelle (Android ne laisse pas une app écrire seule sur Drive). Touche « Sauvegarder », puis dans la fenêtre qui s'ouvre : ☰ en haut à gauche → ")}<strong>{tr("Drive")}</strong>{tr(" → ton dossier Orbit → « Enregistrer ». Le téléphone retient ensuite cet emplacement. Chiffrée avec ce mot de passe (le même que sur ton PC ; repris automatiquement d'une sauvegarde restaurée).")}</p>
      </details>
    );
  }

  const ready = !!c.driveDir && c.hasPassword;
  const setFolder = async (k: "driveDir" | "localDir") => {
    const d = await pickFolder(k === "driveDir" ? tr("Ton dossier Google Drive (ex. Mon Drive\\Orbit)") : tr("Dossier de la copie sur ce PC"));
    if (!d) return;
    setAutoBackupConfig({ [k]: d });
    // copie en clair sur le PC : proposée d'office dès que Drive est choisi
    if (k === "driveDir" && !autoBackupConfig().localDir) setAutoBackupConfig({ localDir: await defaultLocalDir() });
    refresh();
  };
  const short = (p: string) => (p.length > 34 ? "…" + p.slice(-33) : p);
  return (
    <details className="data-more" open={openAtStart}>
      <summary>{tr("Où enregistrer la sauvegarde · ")}{ready || c.localDir ? <span className="gain">{tr("prêt")}</span> : <span style={{ color: "var(--warn)" }}>{tr("à régler")}</span>}{c.lastError ? <span className="loss">{tr(" · erreur")}</span> : null}</summary>
      <div className="ab-rows">
        <span>{tr("Google Drive ")}<small className="faint">{tr("chiffrée")}</small></span>
        <code className="mono" title={c.driveDir}>{c.driveDir ? short(c.driveDir) : "—"}</code>
        <button className="btn btn-sm" onClick={() => void setFolder("driveDir")}>{c.driveDir ? tr("Changer") : tr("Choisir")}</button>

        <span>{tr("Ce PC ")}<small className="faint">{tr("en clair")}</small></span>
        <code className="mono" title={c.localDir}>{c.localDir ? short(c.localDir) : "—"}</code>
        <button className="btn btn-sm" onClick={() => void setFolder("localDir")}>{c.localDir ? tr("Changer") : tr("Choisir")}</button>

        <span>{tr("Mot de passe")}</span>
        <span style={{ gridColumn: "2 / span 2" }}><BackupPassword compact onSaved={() => setC(autoBackupConfig())} /></span>

        <span>{tr("Copies gardées")}</span>
        <select className="input" style={{ gridColumn: "2 / span 2", maxWidth: 380, padding: "4px 8px" }} value={c.keep} onChange={(e) => { setBackupKeep(Number(e.target.value)); setC(autoBackupConfig()); }} aria-label={tr("Nombre de copies gardées")}>
          {Array.from({ length: MAX_KEEP }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? tr("1 seule copie (la dernière), sur Drive et sur ce PC") : tr("{0} dernières copies sur Drive (chiffrées) et {0} sur ce PC (en clair)", n)}</option>)}        </select>
      </div>
      {usage && (usage.local || usage.drive) && (
        <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>
          {tr("Place prise : ")}{[usage.local && tr("{0} sur ce PC ({1} fichier(s))", mo(usage.local.bytes), usage.local.n), usage.drive && tr("{0} sur Drive ({1} fichier(s))", mo(usage.drive.bytes), usage.drive.n)].filter(Boolean).join(" · ")}
          {((usage.local?.n ?? 0) > c.keep || (usage.drive?.n ?? 0) > c.keep) && <> · <button type="button" className="linklike" style={{ fontSize: 12 }} onClick={async () => { await pruneBackups(); setUsage(await backupUsage()); }}>{tr("Effacer les copies en trop")}</button></>}
        </p>
      )}
      <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>
        {c.lastError ? <span className="loss">{c.lastError} · </span> : null}
        {tr("« Sauvegarder » (et « Oui » à la question posée quand tu fermes Orbit) enregistre une copie chiffrée sur Drive et une copie en clair sur ce PC. Jamais de sauvegarde automatique.")}{c.last ? tr(" Dernière : {0}.", new Date(c.last).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })) : ""}{tr(" Chaque copie porte sa date et son heure (ex. « Orbit-sauvegarde-2026-01-15_18h30.orbit »). Sur ton téléphone : Restaurer → la plus récente. Garde ce mot de passe : sans lui, la copie Drive est illisible (la copie du PC, elle, reste en clair).")}</p>
    </details>
  );
}
