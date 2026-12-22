/**
 * Amène à l'écran l'élément visé par une notification (il peut n'apparaître qu'après le chargement de la page)
 * et l'éclaire un instant : on voit tout de suite de quoi il s'agit.
 */
export function reveal(selector: string, tries = 40): () => void {
  let timer = 0, n = 0;
  const step = () => {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) { if (++n < tries) timer = window.setTimeout(step, 200); return; }
    for (let p: HTMLElement | null = el; p; p = p.parentElement) if (p instanceof HTMLDetailsElement) p.open = true;
    el.scrollIntoView({ block: el.offsetHeight > window.innerHeight * 0.7 ? "start" : "center" });
    el.classList.add("reveal");
    window.setTimeout(() => el.classList.remove("reveal"), 2600);
  };
  // la navigation remet la page en haut (jusqu'à 120 ms après) : on descend ensuite
  timer = window.setTimeout(step, 260);
  return () => window.clearTimeout(timer);
}
