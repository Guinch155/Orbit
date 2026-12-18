/**
 * Fichier glissé n'importe où dans la fenêtre qui n'est PAS une sauvegarde (relevé CSV, Excel, PDF…) :
 * il part directement à l'import. La page Importer s'inscrit ici tant qu'elle est affichée ; ailleurs,
 * le fichier est gardé le temps d'ouvrir la page Importer, qui le reprend à son affichage.
 */
let receiver: ((f: File) => void) | null = null;
let pending: File | null = null;

export function setImportReceiver(f: ((file: File) => void) | null): void {
  receiver = f;
  if (f && pending) { const p = pending; pending = null; f(p); }
}

/** true : le fichier est pris en charge par l'import (tout de suite, ou dès que la page s'ouvre). */
export function sendToImport(file: File, openImport: () => void): boolean {
  if (receiver) { receiver(file); return true; }
  pending = file;
  openImport();
  return true;
}
