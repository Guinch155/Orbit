import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "./context";
import { restoreFromText, readBackupFile, versionLabel } from "./backup-guard";
import { isEncryptedBackup, decryptBackupWith } from "./backup-crypto";
import { IN_APP } from "./save-file";
import { tr, locale } from "./i18n";

/**
 * Bouton « Restaurer » commun (guide, écran d'accueil, Réglages) : sauvegarde en clair (.json,
 * .zip, .html) ou chiffrée (.orbit).
 *
 * - Application Android : sélecteur NATIF du téléphone (plugin dialog), puis lecture par
 *   morceaux (plugin fs) — le sélecteur de la page web n'était pas fiable sur téléphone (fichier
 *   choisi, puis rien : la page ne recevait jamais le fichier). Aucun filtre d'extension : le
 *   téléphone grisait « .orbit », qu'il ne connaît pas.
 * - Ailleurs : sélecteur de fichier de la page.
 * - Dès le fichier choisi : fenêtre « Restauration… » par-dessus tout (avant : rien ne bougeait
 *   pendant la lecture d'une sauvegarde de plusieurs dizaines de Mo).
 * - Sauvegarde chiffrée : le mot de passe est demandé dans une fenêtre à part, avec UN seul
 *   bouton d'action — avant, le champ s'ouvrait sous le bouton, à côté d'« Étape suivante » du
 *   guide, et on validait souvent le mauvais bouton.
 */
const IS_ANDROID = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
const ACCEPT = IS_ANDROID ? undefined : ".zip,.json,.html,.htm,.orbit";
const NATIVE = IN_APP && IS_ANDROID;
const CHUNK = 2 * 1024 * 1024;

/** Chemin choisi dans le sélecteur natif (application Android) ; null si annulé. */
async function pickNativePath(): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const path = await open({ multiple: false, directory: false });
  return !path || Array.isArray(path) ? null : String(path);
}

/**
 * Lecture du fichier choisi, par morceaux (un gros fichier d'un seul bloc ne passe pas le pont
 * page ↔ téléphone). Un fichier sur Google Drive est d'abord TÉLÉCHARGÉ par le téléphone : la
 * première lecture peut attendre de longues secondes (48 Mo en 4G/5G) — d'où la progression.
 */
async function readNative(path: string, progress: (text: string) => void): Promise<File> {
  const fs = await import("@tauri-apps/plugin-fs");
  const mo = (n: number) => (n / 1048576).toLocaleString(locale(), { maximumFractionDigits: 1 });
  const file = await fs.open(path, { read: true });
  let size = 0;
  try { size = Number((await file.stat()).size) || 0; } catch { size = 0; }
  const parts: Uint8Array[] = [];
  let got = 0;
  try {
    for (;;) {
      const buf = new Uint8Array(CHUNK);
      const n = await file.read(buf);
      if (!n) break;
      parts.push(buf.subarray(0, n));
      got += n;
      progress(size ? tr("Lecture… {0} / {1} Mo", mo(got), mo(size)) : tr("Lecture… {0} Mo", mo(got)));
    }
  } finally {
    await file.close().catch(() => undefined);
  }
  if (!got) throw new Error(tr("Le fichier choisi est vide (0 octet) : c'est une sauvegarde ratée, choisis-en une autre (plus de 0 Mo)."));
  // Drive donne un identifiant illisible au lieu du nom : on affiche un nom parlant
  const raw = decodeURIComponent(path).split(/[/\\:]/).pop() ?? "";
  const name = /\.(orbit|json|zip|html?)$/i.test(raw) ? raw : /google|docs/i.test(path) ? tr("sauvegarde Google Drive") : "sauvegarde choisie";
  return new File(parts as BlobPart[], name);
}

export function RestoreButton({ label = "Restaurer", className = "btn", confirmFirst = false }: { label?: string; className?: string; confirmFirst?: boolean }) {
  const { toast } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [enc, setEnc] = useState<{ text: string; name: string } | null>(null);
  const [pw, setPw] = useState("");
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // téléphone : mot de passe visible par défaut (on voit ce que le clavier écrit)
  const [show, setShow] = useState(IS_ANDROID);

  const restore = async (f: File) => {
    setBusy(tr("Lecture de « {0} »…", f.name));
    try {
      const r = await readBackupFile(f);
      if (confirmFirst && !confirm(tr("Restaurer cette sauvegarde ?\n\nTout ce qu'Orbit contient maintenant sera remplacé par son contenu."))) { setBusy(null); return; }
      if (isEncryptedBackup(r.text)) { setBusy(null); setEnc({ text: r.text, name: f.name }); setPw(""); return; }
      if (r.newerSoftware) toast(tr("Ce dossier contient un Orbit plus récent (version {0}) : ouvre plutôt son fichier Orbit-logiciel-….html.", versionLabel(r.newerSoftware)), true);
      setBusy(tr("Restauration en cours…"));
      await restoreFromText(r.text, f.name); // recharge la page
    } catch (err) {
      setBusy(null);
      toast((err as Error).message || tr("Restauration impossible (sans détail)."), true);
    }
  };

  const pick = async () => {
    if (!NATIVE) { input.current?.click(); return; }
    try {
      const path = await pickNativePath();
      if (!path) return; // sélecteur fermé sans choix
      // tout de suite : le téléphone peut mettre longtemps à télécharger le fichier depuis Drive
      setBusy(tr("Ouverture du fichier… (sur Google Drive, le téléphone le télécharge d'abord : jusqu'à une minute)"));
      const f = await readNative(path, setBusy);
      await restore(f);
    } catch (err) {
      setBusy(null);
      toast(tr("Impossible de lire le fichier choisi : {0}", (err as Error).message || String(err)), true);
    }
  };

  const unlock = async () => {
    if (!enc || !pw) return;
    setBusy(tr("Déchiffrement…"));
    let saved: string | null = null;
    try { saved = localStorage.getItem("orbit_ab_pw"); } catch { saved = null; }
    try {
      const r = await decryptBackupWith(enc.text, pw, saved);
      // ce mot de passe devient celui des sauvegardes de cet appareil (modifiable ensuite dans Réglages)
      try { localStorage.setItem("orbit_ab_pw", r.password); } catch { /* sans importance */ }
      setBusy(tr("Restauration en cours…"));
      await restoreFromText(r.json, enc.name);
    } catch (err) {
      setBusy(null);
      // erreur affichée DANS la fenêtre du mot de passe (une notification passerait derrière le voile)
      if (enc) { setPwErr((err as Error).message || tr("Mot de passe incorrect.")); return; }
      toast((err as Error).message, true);
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={() => void pick()} disabled={!!busy}>{tr(label)}</button>
      {!NATIVE && (
        <input ref={input} type="file" accept={ACCEPT} style={{ display: "none" }} onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void restore(f);
        }} />
      )}
      {(enc || busy) && createPortal(
        <div className="backdrop restore-veil">
          {busy ? (
            <div className="modal restore-modal" role="status" aria-live="polite">
              <p className="restore-busy"><span className="spinner lg" /> {busy}</p>
              <p className="muted">{tr("Ne ferme pas Orbit : il redémarre tout seul à la fin.")}</p>
            </div>
          ) : enc && (
            <form className="modal restore-modal" role="dialog" aria-modal="true" aria-labelledby="restore-title" onSubmit={(e) => { e.preventDefault(); void unlock(); }}>
              <h2 id="restore-title">{tr("Sauvegarde chiffrée")}</h2>
              <p className="muted">« {enc.name}{tr(" » — tape le mot de passe choisi lors de la sauvegarde.")}</p>
              <div className="restore-pw">
                <input className={"input" + (pwErr ? " input-error" : "")} type={show ? "text" : "password"} autoCapitalize="off" autoCorrect="off" spellCheck={false} autoFocus placeholder={tr("Mot de passe")} value={pw} onChange={(e) => { setPw(e.target.value); setPwErr(null); }} aria-label={tr("Mot de passe de la sauvegarde")} aria-invalid={!!pwErr} aria-describedby={pwErr ? "restore-pw-err" : undefined} />
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setShow(!show)} aria-label={show ? tr("Masquer le mot de passe") : tr("Afficher le mot de passe")}>{show ? "🙈" : "👁"}</button>
              </div>
              {pwErr && <p id="restore-pw-err" className="restore-pw-err" role="alert">{pwErr}</p>}
              <div className="modal-foot">
                <button className="btn btn-ghost" type="button" onClick={() => { setEnc(null); setPwErr(null); }}>{tr("Annuler")}</button>
                <button className="btn btn-primary restore-go" type="submit" disabled={!pw}>{tr("Restaurer ma sauvegarde")}</button>
              </div>
            </form>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
