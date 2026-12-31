import { useEffect, useState } from "react";
import { Dec } from "../core/decimal/decimal";
import type { Dashboard } from "../services/app";
import { useApp } from "./context";
import { AssetBadge, Donut, tokenLogo } from "./components";
import { assetColor, money, pct } from "./format";
import { useDust } from "./dust";
import { tr } from "./i18n";

/**
 * Répartition du portefeuille : anneau + légende (lignes de moins de 1 %
 * regroupées dans « Autres »). Petits montants masqués selon le réglage commun.
 */
export function AllocationPanel({ dash, compact = false, sheet }: { dash: Dashboard; compact?: boolean; /** feuillet affiché : ses tokens ouvrent leur page dans ce feuillet */ sheet?: string }) {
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
        <Donut
          size={compact ? Math.round(Math.max(170, Math.min(380, vh * 0.45 - 160))) : 250}
          active={hover}
          onHover={setHover}
          parts={[...major.map((p) => ({ id: p.asset, value: p.currentValue!.toNumber(), color: assetColor(p.asset), label: sym(p.asset), logo: tokenLogo(p.asset) })), ...(minor.isPos() ? [{ id: "autres", value: minor.toNumber(), color: "#7d8196", label: "Autres" }] : [])]}
          center={hovered
            ? <div><div style={{ fontSize: 13, fontWeight: 700 }}>{sym(hovered.asset)}</div><strong style={{ fontSize: 15 }}>{pct(hovered.allocation, { sign: false })}</strong><div className="muted" style={{ fontSize: 11 }}>{money(hovered.currentValue, currency, { compact: true })}</div></div>
            : hover === "autres"
              ? <div><div style={{ fontSize: 13, fontWeight: 700 }}>{tr("Autres")}</div><strong style={{ fontSize: 15 }}>{money(minor, currency, { compact: true })}</strong></div>
              : <div><div className="muted" style={{ fontSize: 12 }}>{tr("Total")}</div><strong style={{ fontSize: 17 }}>{money(report.summary.currentValue, currency, { compact: true })}</strong></div>}
        />
        <div className="rows" style={compact ? { width: "100%" } : { flex: 1, minWidth: 220 }}>
          {major.map((p) => (
            <div className="row clickable" key={p.asset} style={{ cursor: "pointer", background: hover === p.asset ? "color-mix(in srgb, var(--accent) 8%, transparent)" : undefined }} onClick={() => navigate(`asset/${encodeURIComponent(p.asset)}${sheet ? "/" + encodeURIComponent(sheet) : ""}`)} onMouseEnter={() => setHover(p.asset)} onMouseLeave={() => setHover(null)}>
              <span className="dot" style={{ background: assetColor(p.asset) }} />
              <AssetBadge id={p.asset} symbol={sym(p.asset)} size={22} />
              <span className="grow"><strong>{sym(p.asset)}</strong></span>
              <span className="muted" style={{ minWidth: compact ? 48 : 60, textAlign: "right", whiteSpace: "nowrap" }}>{pct(p.allocation, { sign: false })}</span>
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
            <div className="row clickable" key={p.asset} style={{ cursor: "pointer", paddingLeft: 18 }} onClick={() => navigate(`asset/${encodeURIComponent(p.asset)}${sheet ? "/" + encodeURIComponent(sheet) : ""}`)}>
              <span className="dot" style={{ background: assetColor(p.asset), opacity: 0.8 }} />
              <AssetBadge id={p.asset} symbol={sym(p.asset)} size={18} />
              <span className="grow">{sym(p.asset)}</span>
              <span className="muted" style={{ minWidth: compact ? 48 : 60, textAlign: "right", whiteSpace: "nowrap" }}>{pct(p.allocation, { sign: false })}</span>
              <span style={{ width: compact ? undefined : 110, textAlign: "right", whiteSpace: "nowrap" }}>{money(p.currentValue, currency)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
