/**
 * Téléphone : les tableaux s'affichent en fiches (une ligne = une fiche, chaque valeur sous le
 * titre de sa colonne), pour que tout tienne dans la largeur de l'écran — défilement vertical
 * seulement. Ici : on recopie le titre de chaque colonne sur ses cellules (data-label), lu par
 * la feuille de style en dessous de 1060 px (téléphone, tablette). Rien ne change sur un écran plus large.
 */
function label(table: HTMLTableElement) {
  const head = table.tHead?.rows[0];
  if (!head) return;
  const names: string[] = [];
  for (const th of Array.from(head.cells)) {
    const t = (th.textContent ?? "").replace(/[▲▼↑↓]/g, "").trim();
    for (let i = 0; i < (th.colSpan || 1); i++) names.push(t);
  }
  for (const body of Array.from(table.tBodies)) {
    for (const tr of Array.from(body.rows)) {
      let col = 0;
      for (const td of Array.from(tr.cells)) {
        const n = names[col] ?? "";
        if (td.parentElement === tr && td.getAttribute("data-label") !== n) td.setAttribute("data-label", n);
        col += td.colSpan || 1;
      }
    }
  }
}

export function startMobileTables() {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
  let pending = false;
  const run = () => { pending = false; document.querySelectorAll<HTMLTableElement>("main table").forEach(label); };
  const later = () => { if (!pending) { pending = true; requestAnimationFrame(run); } };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  later();
}
