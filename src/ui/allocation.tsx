import { useEffect, useState } from "react";
import { Dec } from "../core/decimal/decimal";
import type { Dashboard } from "../services/app";
import { useApp } from "./context";
import { AssetBadge } from "./components";
import { assetColor, money, pct } from "./format";
import { useDust } from "./dust";
import { tr } from "./i18n";

/**
 * Répartition du portefeuille : anneau + légende (lignes de moins de 1 %
 * regroupées dans « Autres »). Petits montants masqués selon le réglage commun.
 */
export function AllocationPanel({ dash, compact = false }: { dash: Dashboard; compact?: boolean }) {
  const { currency, navigate } = useApp();
  const dust = useDust();
  const { report, symbols } = dash;
  const sym = (a: string) => symbols.get(a) ?? a.toUpperCase();
  const visible = report.positions.filter((p) => p.currentValue?.isPos() && !dust.isDust(p.currentValue));
  // dashboard : au plus 6 lignes, le reste dans « Autres » ; déplié, la liste défile DANS le cadre
  // (la page, elle, ne s'allonge jamais)
  const MAXROWS = compact ? 6 : Infinity;
  const byValue = [...visible].sort((a, b) => b.currentValue!.cmp(a.currentValue!));
  const major = byValue.filter((p, i) => (p.allocation?.toNumber() ?? 0) >= 0.01 && i < MAXROWS);
  const minorList = byValue.filter((p) => !major.includes(p));
  const minor = minorList.reduce((a, p) => a.add(p.currentValue!), Dec.ZERO);
  const [showMinor, setShowMinor] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  // dashboard : l'anneau grandit avec la hauteur de l'écran (la page remplit l'écran)
  const [vh, setVh] = useState(() => (typeof window === "undefined" ? 768 : window.innerHeight));
  useEffect(() => { if (!compact) return; const on = () => setVh(window.innerHeight); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, [compact]);
  const hovered = hover === "autres" ? null : major.find((p) => p.asset === hover);
  if (!major.length) return null;
  return (
    <section className="panel" aria-label={tr("Répartition")}>
      <h2 className="panel-title">{tr("Répartition")}</h2>
      <div className={compact ? "alloc-compact" : undefined} style={{ display: "flex", gap: compact ? 16 : 24, alignItems: "center", flexWrap: "wrap", flexDirection: compact ? "column" : undefined }}>
        <OrbitSystem
          width={compact ? 360 : 520}
          active={hover}
          onHover={setHover}
          parts={major.map((p) => ({ id: p.asset, share: p.allocation?.toNumber() ?? 0, color: assetColor(p.asset), label: sym(p.asset), pct: pct(p.allocation, { sign: false }) }))}
          total={money(report.summary.currentValue, currency, { compact: true })}
        />
        <div className="rows" style={compact ? { width: "100%" } : { flex: 1, minWidth: 380 }}>
          {major.map((p) => (
            <div className="row clickable" key={p.asset} style={{ cursor: "pointer", background: hover === p.asset ? "color-mix(in srgb, var(--accent) 8%, transparent)" : undefined }} onClick={() => navigate(`asset/${p.asset}`)} onMouseEnter={() => setHover(p.asset)} onMouseLeave={() => setHover(null)}>
              <span className="dot" style={{ background: assetColor(p.asset) }} />
              <AssetBadge id={p.asset} symbol={sym(p.asset)} size={22} />
              <span className="grow"><strong>{sym(p.asset)}</strong></span>
              <span className="muted" style={{ width: compact ? 60 : 60, textAlign: "right", marginRight: compact ? 8 : 0 }}>{pct(p.allocation, { sign: false })}</span>
              <span style={{ width: compact ? undefined : 110, textAlign: "right", whiteSpace: "nowrap" }}>{money(p.currentValue, currency)}</span>
            </div>
          ))}
          {minor.isPos() && (
            <div className="row clickable" style={{ cursor: "pointer" }} onMouseEnter={() => setHover("autres")} onMouseLeave={() => setHover(null)} onClick={() => setShowMinor(!showMinor)} aria-expanded={showMinor} title={showMinor ? "Replier" : tr("Voir le détail")}>
              <span className="dot" style={{ background: "var(--faint)" }} />
              <span className="grow muted" title={tr("{0} token(s) de moins de 1 % chacun", minorList.length)}>{compact ? tr("Autres ({0})", minorList.length) : tr("Autres ({0} token{1} de moins de 1 % chacun)", minorList.length, minorList.length > 1 ? "s" : "")} {showMinor ? "▴" : "▾"}</span>
              <span style={{ width: compact ? undefined : 110, textAlign: "right", whiteSpace: "nowrap" }}>{money(minor, currency)}</span>
            </div>
          )}
          {showMinor && minorList.map((p) => (
            <div className="row clickable" key={p.asset} style={{ cursor: "pointer", paddingLeft: 18 }} onClick={() => navigate(`asset/${p.asset}`)}>
              <span className="dot" style={{ background: assetColor(p.asset), opacity: 0.8 }} />
              <AssetBadge id={p.asset} symbol={sym(p.asset)} size={18} />
              <span className="grow">{sym(p.asset)}</span>
              <span className="muted" style={{ width: compact ? 60 : 60, textAlign: "right", marginRight: compact ? 8 : 0 }}>{pct(p.allocation, { sign: false })}</span>
              <span style={{ width: compact ? undefined : 110, textAlign: "right", whiteSpace: "nowrap" }}>{money(p.currentValue, currency)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Répartition dessinée comme un système planétaire : ton total au centre (l'étoile), une orbite par
 * token — le plus gros au plus près —, chaque planète dimensionnée selon sa part, à la couleur du
 * token, éclairée depuis l'étoile. Immobile ; survoler une planète éclaire sa ligne dans la liste.
 */
function OrbitSystem({ parts, total, width, active, onHover }: { parts: { id: string; share: number; color: string; label: string; pct: string }[]; total: string; width: number; active: string | null; onHover: (id: string | null) => void }) {
  const W = width, n = parts.length;
  const tilt = 0.4; // ellipse vue de biais
  const maxR = W * 0.06;
  const rx0 = W * 0.14, rx1 = W / 2 - 74; // place à gauche et à droite pour les étiquettes
  const H = Math.round(2 * (rx1 * tilt + maxR + 8)), cx = W / 2, cy = H / 2;
  const golden = 2.399963; // angle d'or : planètes réparties sans s'aligner
  const planets = parts.map((p, i) => {
    const rx = n === 1 ? (rx0 + rx1) / 2 : rx0 + ((rx1 - rx0) * i) / (n - 1);
    const ry = rx * tilt;
    const a = -0.6 + i * golden;
    const r = Math.max(4, Math.min(maxR, 4 + Math.sqrt(p.share) * W * 0.07));
    return { ...p, rx, ry, x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), r, front: Math.sin(a) > 0 };
  });
  return (
    <div className="orbits-wrap">
    <svg className="orbits" viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W }} role="img" aria-label={tr("Répartition : {0}", parts.map((p) => `${p.label} ${p.pct}`).join(", "))}>
      <defs>
        <radialGradient id="orb-star" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff" stopOpacity="1" />
          <stop offset="35%" stopColor="#dbe8ff" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#9cc2ff" stopOpacity="0" />
        </radialGradient>
        {planets.map((p) => (
          <radialGradient key={p.id} id={`orb-${p.id.replace(/[^a-z0-9]/gi, "")}`} cx={p.x < cx ? "68%" : "32%"} cy="30%" r="75%">
            <stop offset="0%" stopColor={p.color} stopOpacity="1" />
            <stop offset="55%" stopColor={p.color} stopOpacity="0.85" />
            <stop offset="100%" stopColor="#05060a" stopOpacity="0.9" />
          </radialGradient>
        ))}
      </defs>
      {/* orbites */}
      {planets.map((p) => (
        <ellipse key={"o" + p.id} cx={cx} cy={cy} rx={p.rx} ry={p.ry} fill="none" className={"orbit-line" + (active === p.id ? " on" : "")} />
      ))}
      {/* planètes derrière l'étoile, l'étoile, puis celles devant */}
      {[false, true].map((front) => (
        <g key={String(front)}>
          {!front && <circle cx={cx} cy={cy} r={W * 0.055} fill="url(#orb-star)" />}
          {!front && <circle cx={cx} cy={cy} r={W * 0.01} fill="#fff" />}
          {planets.filter((p) => p.front === front).map((p) => (
            <g key={p.id} className={"planet-dot" + (active === p.id ? " on" : "")} onMouseEnter={() => onHover(p.id)} onMouseLeave={() => onHover(null)}>
              <circle cx={p.x} cy={p.y} r={p.r} fill={`url(#orb-${p.id.replace(/[^a-z0-9]/gi, "")})`} />
              <text x={p.x + (p.x < cx ? -(p.r + 6) : p.r + 6)} y={p.y + 4} textAnchor={p.x < cx ? "end" : "start"} className="orbit-label">{p.label} <tspan className="orbit-pct">{p.pct}</tspan></text>
            </g>
          ))}
        </g>
      ))}
    </svg>
    <div className="orbit-total">{tr("Total")} <strong>{total}</strong></div>
    </div>
  );
}
