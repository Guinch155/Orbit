import { baseHistoryState } from "./swipe-drawer";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./context";
import { tr, locale } from "./i18n";

/**
 * Bloc-notes : bouton flottant , ouverture / fermeture avec Alt+N (Échap pour
 * fermer). Enregistrement automatique pendant la frappe, dans les réglages —
 * donc inclus dans toutes les sauvegardes, sans rien de plus.
 */
export const NOTEPAD_OPEN = "orbit:notepad";
export const openNotepad = () => window.dispatchEvent(new Event(NOTEPAD_OPEN));

export function Notepad() {
  const { app } = useApp();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    void app.settings().then((s) => { setText(s.notes ?? ""); setSaved(s.notes_saved_at ?? null); });
  }, [app]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "n" || e.key === "N")) { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === "Escape" && open) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => { if (open) setTimeout(() => area.current?.focus(), 30); }, [open]);
  // bouton retour (Android, souris) : referme le bloc-notes au lieu de quitter la page
  useEffect(() => {
    if (!open) return;
    history.pushState({ ...baseHistoryState(), orbitNotepad: true }, "");
    let byBack = false;
    const onPop = () => { byBack = true; setOpen(false); };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!byBack && (history.state as { orbitNotepad?: boolean } | null)?.orbitNotepad) history.back();
    };
  }, [open]);
  // téléphone : ouvert depuis le menu ☰ (le bouton flottant n'y est pas affiché)
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(NOTEPAD_OPEN, on);
    return () => window.removeEventListener(NOTEPAD_OPEN, on);
  }, []);

  function change(v: string) {
    setText(v);
    if (timer.current) clearTimeout(timer.current);
    // enregistrement 0,6 s après la dernière frappe (et à la fermeture)
    timer.current = setTimeout(() => void persist(v), 600);
  }
  async function persist(v: string) {
    const at = new Date().toISOString();
    await app.repos.settings.set("notes", v);
    await app.repos.settings.set("notes_saved_at", at);
    setSaved(at);
  }
  function close() {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; if (text !== null) void persist(text); }
    setOpen(false);
  }

  const words = (text ?? "").trim() ? (text ?? "").trim().split(/\s+/).length : 0;
  return (
    <>
      {open && (
        <section className="notepad" role="dialog" aria-label={tr("Bloc-notes")}>
          <header>
            <strong>{tr("Bloc-notes")}</strong>
            <span className="faint np-meta">{saved ? tr("enregistré {0}", new Date(saved).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })) : tr("enregistrement automatique")} <span className="np-key">{tr(" · Alt+N")}</span></span>
            <button className="btn-icon np-close" onClick={close} aria-label={tr("Fermer le bloc-notes")}>{tr("×")}</button>
          </header>
          <textarea
            ref={area}
            value={text ?? ""}
            onChange={(e) => change(e.target.value)}
            placeholder={tr("Tes notes : achats prévus, adresses à vérifier, rappels fiscaux…\nEnregistrées automatiquement, et incluses dans tes sauvegardes.")}
            spellCheck
          />
          <footer className="faint">{words}{tr(" mot")}{words > 1 ? "s" : ""}{tr(" · incluses dans les sauvegardes")}</footer>
        </section>
      )}
    </>
  );
}
