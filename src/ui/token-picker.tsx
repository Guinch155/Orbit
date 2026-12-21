import { allowResource } from "./github-access";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp, useData } from "./context";
import { AssetBadge } from "./components";
import type { CoinHit } from "../services/app";
import { tr } from "./i18n";

/**
 * Choix d'un token dans une liste (jamais tapé à la main) : tes tokens d'abord,
 * puis la recherche CoinGecko (vrai nom, logo, cours). Évite les fautes de
 * frappe et les doublons de nom (« Hype » / « HYPE » / « hyperliquid »).
 */
export function TokenPicker({ value, onChange, fiat = false, placeholder = tr("Choisir un token"), label }: {
  value: string;
  onChange: (id: string) => void;
  /** propose aussi l'euro (achat, vente, frais) */
  fiat?: boolean;
  placeholder?: string;
  label?: string;
}) {
  const { app, toast } = useApp();
  const info = useData(() => app.tokenInfo());
  const held = useData(async () => new Set((await app.dashboard()).report.positions.filter((p) => p.quantity.isPos()).map((p) => p.asset)));
  const [open, setOpen] = useState(false);
  // côté d'ouverture : vers la gauche par défaut, vers la droite si le bouton est près du bord gauche
  const [left, setLeft] = useState(false);
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<{ q: string; hits: CoinHit[]; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // fermeture : clic ailleurs, Échap
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);

  // recherche CoinGecko, après une courte pause de frappe
  useEffect(() => {
    const term = q.trim();
    if (!open || term.length < 2) { setRemote(null); return; }
    const t = setTimeout(() => {
      app.searchCoins(term).then(
        (hits) => setRemote({ q: term, hits }),
        (e: Error) => setRemote({ q: term, hits: [], error: e.message }),
      );
    }, 350);
    return () => clearTimeout(t);
  }, [q, open, app]);

  const local = useMemo(() => {
    const all = Object.entries(info.data ?? {})
      .filter(([id]) => !id.startsWith("fake:") && !id.startsWith("unverified:") && !id.startsWith("unknown:") && !id.startsWith("ibc/") && !id.startsWith("factory/"))
      .map(([id, t]) => ({ id, ...t }));
    const term = q.trim().toLowerCase();
    const hit = (t: { id: string; symbol: string; name: string }) => !term || t.symbol.toLowerCase().includes(term) || t.name.toLowerCase().includes(term) || t.id.includes(term);
    const h = held.data ?? new Set<string>();
    return all.filter(hit).sort((a, b) => Number(h.has(b.id)) - Number(h.has(a.id)) || a.symbol.localeCompare(b.symbol)).slice(0, term ? 30 : 40);
  }, [info.data, held.data, q]);

  const knownCg = useData(async () => new Set((await app.repos.assets.all()).map((a) => a.coingeckoId).filter(Boolean) as string[]), [remote?.q]);
  // les plus grosses cryptos (CoinGecko, mémorisées 7 jours) : proposées d'office, avec leur logo
  const top = useData(() => (open ? app.topCoins() : Promise.resolve([] as CoinHit[])), [open]);
  const term = q.trim().toLowerCase();
  const topShown = (top.data ?? []).filter((c) => !knownCg.data?.has(c.id) && (!term || c.symbol.toLowerCase().includes(term) || c.name.toLowerCase().includes(term))).slice(0, term ? 15 : 200);
  const topIds = new Set(topShown.map((c) => c.id));
  const remoteNew = (remote?.hits ?? []).filter((c) => !knownCg.data?.has(c.id) && !topIds.has(c.id));

  const pick = (id: string) => { onChange(id); setOpen(false); setQ(""); };
  const adopt = async (c: CoinHit) => {
    setBusy(true);
    try { pick(await app.adoptCoin(c)); } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };

  const current = value ? (/^[A-Z]{3}$/.test(value) ? { id: value, symbol: value, name: value === "EUR" ? "Euro" : value, logo: null } : { id: value, ...(info.data?.[value] ?? { symbol: value.toUpperCase(), name: "", logo: null }) }) : null;
  const fiatOk = fiat && (!q.trim() || "eur euro €".includes(q.trim().toLowerCase()));

  return (
    <div className="token-picker" ref={box}>
      <button type="button" className="input token-picker-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={(e) => { setLeft(e.currentTarget.getBoundingClientRect().right < 340); setOpen(!open); }}>
        {current ? (
          <>
            {current.id === "EUR" ? <span className="tp-fiat">€</span> : <AssetBadge id={current.id} symbol={current.symbol} size={20} />}
            <strong>{current.symbol}</strong>
          </>
        ) : <span className="faint">{placeholder}</span>}
        <span className="tp-caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className={"token-picker-panel" + (left ? " left" : "")} role="listbox">
          <input className="input" autoFocus placeholder={tr("Rechercher : HYPE, Injective…")} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="tp-list">
            {fiatOk && (
              <button type="button" className="tp-item" onClick={() => pick("EUR")}><span className="tp-fiat">€</span><strong>{tr("EUR")}</strong><span className="faint">{tr("Euro")}</span></button>
            )}
            {local.length > 0 && <div className="tp-group">{tr("Tes tokens")}</div>}
            {local.map((t) => (
              <button type="button" key={t.id} className={"tp-item" + (t.id === value ? " on" : "")} onClick={() => pick(t.id)}>
                <AssetBadge id={t.id} symbol={t.symbol} size={20} /><strong>{t.symbol}</strong><span className="faint">{t.name !== t.symbol ? t.name : ""}</span>
                {held.data?.has(t.id) && <span className="tp-tag">{tr("détenu")}</span>}
              </button>
            ))}
            {topShown.length > 0 && <div className="tp-group">{tr("Top cryptos")}</div>}
            {topShown.map((c) => (
              <button type="button" key={c.id} className="tp-item" disabled={busy} onClick={() => void adopt(c)}>
                {c.thumb && allowResource(c.thumb) ? <img src={c.thumb} alt="" width={20} height={20} style={{ borderRadius: "50%" }} loading="lazy" decoding="async" /> : <span className="tp-fiat">?</span>}
                <strong>{c.symbol.toUpperCase()}</strong><span className="faint">{c.name}</span>
                {c.rank && <span className="tp-tag">n° {c.rank}</span>}
              </button>
            ))}
            {q.trim().length >= 2 && (remoteNew.length > 0 || !topShown.length) && (
              <>
                <div className="tp-group">{tr("Autres tokens (CoinGecko)")}</div>
                {!remote && <div className="tp-note faint">{tr("Recherche…")}</div>}
                {remote?.error && <div className="tp-note" style={{ color: "var(--warn)" }}>{tr("Recherche impossible : ")}{remote.error}{tr(". Vérifie ta connexion.")}</div>}
                {remote && !remote.error && !remoteNew.length && <div className="tp-note faint">{remote.hits.length ? tr("Déjà dans la liste ci-dessus.") : tr("Aucun token trouvé.")}</div>}
                {remoteNew.map((c) => (
                  <button type="button" key={c.id} className="tp-item" disabled={busy} onClick={() => void adopt(c)}>
                    {c.thumb && allowResource(c.thumb) ? <img src={c.thumb} alt="" width={20} height={20} style={{ borderRadius: "50%" }} /> : <span className="tp-fiat">?</span>}
                    <strong>{c.symbol.toUpperCase()}</strong><span className="faint">{c.name}</span>
                    {c.rank && <span className="tp-tag">n° {c.rank}</span>}
                  </button>
                ))}
              </>
            )}
            {!local.length && q.trim().length < 2 && !fiatOk && <div className="tp-note faint">{tr("Tape au moins 2 lettres pour chercher.")}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
