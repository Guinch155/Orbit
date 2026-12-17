import { useEffect, useMemo, useRef, useState } from "react";
import { tr, locale } from "./i18n";

/**
 * Choix du wallet (page Transactions) : UN bouton « Mon Hub · Cosmos Hub ▾ » au lieu d'une
 * grille de cartes qui occupait tout l'écran du téléphone. La liste s'ouvre groupée par réseau,
 * avec le nombre de transactions et une recherche dès qu'il y a beaucoup de wallets.
 */
export interface WalletItem { id: string; name: string; sub: string; count: number; group: string }

export function WalletPicker({ items, value, onChange }: { items: WalletItem[]; value: string | null; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const cur = items.find((i) => i.id === value) ?? items[0];

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  useEffect(() => { if (!open) setQ(""); }, [open]);

  // groupes : les plus remplis d'abord ; dans un groupe, les wallets les plus actifs d'abord
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const shown = items.filter((i) => !needle || `${i.name} ${i.sub} ${i.group}`.toLowerCase().includes(needle));
    const by = new Map<string, WalletItem[]>();
    for (const i of shown) by.set(i.group, [...(by.get(i.group) ?? []), i]);
    const total = (l: WalletItem[]) => l.reduce((s, i) => s + i.count, 0);
    return [...by.entries()]
      .map(([g, l]) => [g, [...l].sort((a, b) => b.count - a.count)] as const)
      .sort((a, b) => (a[0] === "" ? -1 : b[0] === "" ? 1 : a[0] === "Autres" ? 1 : b[0] === "Autres" ? -1 : total(b[1]) - total(a[1])));
  }, [items, q]);

  if (!cur) return null;
  const pick = (id: string) => { onChange(id); setOpen(false); };
  return (
    <div className="wallet-picker" ref={box}>
      <button type="button" className="wp-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)} title={tr("Changer de wallet")}>
        <span className="wp-name">{cur.name}</span>
        <span className="wp-change">{tr("Changer")}<span className="wp-caret" aria-hidden="true">▾</span></span>
      </button>
      {open && (
        <div className="wp-panel" role="listbox" aria-label={tr("Wallets")}>
          {items.length > 8 && <input className="input" autoFocus placeholder={tr("Rechercher un wallet ou un réseau")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr("Rechercher un wallet")} />}
          <div className="wp-list">
            {groups.map(([g, list]) => (
              <div key={g || "_"} className="wp-group">
                {g && <div className="wp-group-title">{g}</div>}
                {list.map((i) => (
                  <button key={i.id} type="button" role="option" aria-selected={i.id === cur.id} className={"wp-item" + (i.id === cur.id ? " on" : "")} onClick={() => pick(i.id)}>
                    <span className="wp-item-name">{i.name}</span>
                    <span className="wp-item-sub">{tr(i.sub)}</span>
                    <span className="wp-item-count">{i.count.toLocaleString(locale())}</span>
                  </button>
                ))}
              </div>
            ))}
            {!groups.length && <p className="muted" style={{ padding: 8 }}>{tr("Aucun wallet ne correspond.")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
