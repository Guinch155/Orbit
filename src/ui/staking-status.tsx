import { useState, type ReactNode } from "react";
import { Dec } from "../core/decimal/decimal";
import { useApp, useData } from "./context";
import { date, money, pct, qty } from "./format";
import { useDust } from "./dust";
import { HowLink } from "./pages/Methode";
import { RestakeChip, restakeDetail } from "./restake";
import { tr } from "./i18n";

/**
 * « Ton staking » : pour chaque token, la répartition de ce que tu détiens —
 * disponible, staké, en cours de déstaking (avec date de retour), rewards à réclamer.
 */
export type StakingRow = NonNullable<Awaited<ReturnType<ReturnType<typeof useApp>["app"]["stakingStatus"]>>>[number];
/**
 * Version fusionnée (vue « Staking » de « Tes tokens ») : sans cadre ni titre, avec la colonne
 * « Rewards reçus », les tokens qui ont rapporté sans être stakés (`extraRows`), les règles
 * d'affichage de la liste (`keep`) et des cases à cocher pour masquer plusieurs tokens (`select`).
 */
/** Revenus d'un token (vue fusionnée) : reçu depuis le début et sur 12 mois, rendement réel, effet sur le prix de revient. */
export interface StakingIncomeRow {
  qty: Dec; value: Dec; qty12: Dec; value12: Dec; apr: Dec | null; coveredMonths: number; interest: boolean;
  effect: { achat: Dec; revient: Dec; baisse: Dec } | null;
}
export interface StakingMerge {
  received: Map<string, StakingIncomeRow>;
  extraRows: StakingRow[];
  keep: (r: StakingRow) => boolean;
  select: { set: Set<string>; toggle: (asset: string) => void } | null;
  header: ReactNode;
}
export function StakingStatus({ merge }: { merge?: StakingMerge } = {}) {
  const { app, currency, navigate } = useApp();
  const st = useData(() => app.stakingStatus());
  const wl = useData(() => app.repos.wallets.all());
  const wid = (name: string) => wl.data?.find((w) => w.name === name)?.id;
  const rs = useData(() => app.restakeByWallet());
  const dust = useDust();
  const [open, setOpen] = useState<string | null>(null);
  if (!st.data) return merge ? <div className="skeleton" style={{ height: 200 }} /> : null;
  const rows = merge
    ? [...st.data, ...merge.extraRows.filter((x) => !st.data!.some((r) => r.asset === x.asset))].filter(merge.keep).sort((a, b) => (b.value?.toNumber() ?? 0) - (a.value?.toNumber() ?? 0))
    : st.data.filter((r) => !dust.isDust(r.value ?? Dec.ZERO));
  if (!rows.length) return null;
  const rec = merge?.received;
  const sel = merge?.select ?? null;
  const cols = 5 + (rows.some((r) => r.unbonding.isPos()) ? 1 : 0) + (rec ? 2 : 0) + (sel ? 1 : 0);
  const days = (iso: string | null) => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86400000)) : null);
  const totalStakedValue = Dec.sum(rows.map((r) => (r.price ? r.staked.mul(r.price) : Dec.ZERO)));
  const unbondingCount = rows.filter((r) => r.unbonding.isPos()).length;
  const totalLiquidValue = Dec.sum(rows.map((r) => (r.price ? r.liquid.mul(r.price) : Dec.ZERO)));
  const anyUnb = rows.some((r) => r.unbonding.isPos());
  // une case : quantité en gros, valeur en petit dessous
  const cell = (q: Dec, price: Dec | null, cls = "") => q.isZero()
    ? <td className="right faint">—</td>
    : <td className={"right " + cls}><div className="stk-q">{qty(q)}</div>{price && <div className="stk-v">{money(q.mul(price), currency)}</div>}</td>;
  const wrap = (children: ReactNode) => merge
    ? <div aria-label={tr("Ton staking")}>{merge.header}{children}</div>
    : <section className="panel" style={{ marginBottom: 16 }} aria-label={tr("Ton staking")}>{children}</section>;
  return wrap(
    <>
      {!merge && <div className="panel-title">
        <span>{tr("Ton staking ")}<small>{money(totalStakedValue, currency)}{tr(" stakés · ")}{money(totalLiquidValue, currency)}{tr(" disponibles")}{unbondingCount ? tr(" · {0} en déstaking", unbondingCount) : ""} · <HowLink to="staking-portfolio" /></small></span>
      </div>}
      <div className="table-wrap">
        <table className="stk-table">
          <thead>
            <tr>
              {sel && <th style={{ width: 28 }} aria-label={tr("Sélection")} />}
              <th>{tr("Token")}</th>
              <th className="right">{tr("Staké")}</th>
              <th className="right">{tr("Disponible")}</th>
              {anyUnb && <th className="right">{tr("En déstaking")}</th>}
              {rec && <th className="right" title={tr("Rewards réellement versés sur tes adresses, à leur valeur le jour de la réception")}>{tr("Rewards reçus")}</th>}
              <th className="right">{tr("À réclamer")}</th>
              <th className="right">{tr("Part stakée")}</th>
              {rec && <th className="right" title={tr("Rendement réel mesuré sur ton historique (net de commission) ; dessous, le rythme estimé : quantité stakée × ce rendement")}>{tr("Rendement")}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isOpen = open === r.asset;
              const next = r.returns[0];
              const share = r.total.isPos() ? r.staked.div(r.total).mul(100).toNumber() : 0;
              const auto = r.byWallet.some((w) => { const id = wid(w.wallet); return id && w.staked.isPos() && rs.data?.get(id)?.on; });
              return [
                <tr key={r.asset} className={"stk-tr" + (sel?.set.has(r.asset) ? " selected" : "")} onClick={() => setOpen(isOpen ? null : r.asset)} aria-expanded={isOpen} style={{ cursor: "pointer" }}>
                  {sel && <td className="sel-cell" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={tr("Sélectionner {0}", r.symbol)} checked={sel.set.has(r.asset)} onChange={() => sel.toggle(r.asset)} /></td>}
                  <td><strong>{r.symbol}</strong>{r.liquidStaking && <span className="faint" style={{ fontSize: 11 }}>{tr(" · staking liquide")}</span>}{auto && <span className="restake-chip" title={r.byWallet.map((w) => { const id = wid(w.wallet); const i = id ? rs.data?.get(id) : undefined; return i?.on && w.staked.isPos() ? restakeDetail(i, w.wallet) : null; }).filter(Boolean).join("\n\n")}>{tr("↻ auto")}</span>} <span className="faint">{isOpen ? "▴" : "▾"}</span></td>
                  {cell(r.staked, r.price, "staking")}
                  {cell(r.liquid, r.price)}
                  {anyUnb && (r.unbonding.isZero() ? <td className="right faint">—</td> : <td className="right stk-unb"><div className="stk-q">{qty(r.unbonding)}</div><div className="stk-v">{next?.until ? (days(next.until) === 0 ? tr("retour aujourd'hui") : tr("retour dans {0} j", days(next.until))) : "date inconnue"}</div></td>)}
                  {rec && (() => { const x = rec.get(r.asset); return x && x.qty.isPos() ? <td className="right"><div className="stk-q">{qty(x.qty)}</div><div className="stk-v">{money(x.value, currency)}</div></td> : <td className="right faint">—</td>; })()}
                  {cell(r.pending, r.price)}
                  <td className="right"><span className={"stk-share" + (share >= 95 ? " full" : share < 50 ? " low" : "")}>{Math.round(share)} %</span></td>
                  {rec && (() => {
                    const x = rec.get(r.asset);
                    if (!x?.apr) return <td className="right faint">—</td>;
                    const m = r.staked.isPos() ? r.staked.mul(x.apr).div(12) : null;
                    return <td className="right"><div className="stk-q staking">{pct(x.apr, { sign: false })}{tr("/an")}</div>{m && <div className="stk-v">≈ {qty(m)}{tr(" / mois")}{r.price ? ` · ${money(m.mul(r.price), currency)}` : ""}</div>}</td>;
                  })()}
                </tr>,
                isOpen && (
                  <tr key={r.asset + ":d"}><td colSpan={cols} className="stk-detail">
                    {rec && (() => {
                      const x = rec.get(r.asset);
                      if (!x) return null;
                      return (
                        <div className="stk-income">
                          {x.interest && <span>{tr("intérêts (Earn), pas du staking")}</span>}
                          <span>{tr("Reçu sur 12 mois : ")}<strong>{qty(x.qty12)} {r.symbol}</strong> ({money(x.value12, currency)})</span>
                          <span>{tr("Depuis le début : ")}<strong>{qty(x.qty)} {r.symbol}</strong> ({money(x.value, currency)})</span>
                          {x.apr && <span>{tr("Rendement réel : ")}<strong className="staking">{pct(x.apr, { sign: false })}{tr("/an")}</strong>{x.coveredMonths < 11 ? tr(" (mesuré sur {0} mois)", x.coveredMonths) : ""}</span>}
                          {x.effect && <span title={tr("Chaque reward entre à 0 € : ton coût ne bouge pas, ta quantité augmente, ton prix de revient par token baisse.")}>{tr("Effet sur ton prix de revient : ")}{money(x.effect.achat, currency, { precise: true })} → <strong>{money(x.effect.revient, currency, { precise: true })}</strong> <span className="staking">(−{pct(x.effect.baisse, { sign: false })})</span></span>}
                        </div>
                      );
                    })()}
                    <table>
                      <thead><tr><th>{tr("Wallet")}</th><th className="right">{tr("Staké")}</th><th className="right">{tr("Disponible")}</th><th className="right">{tr("En déstaking")}</th><th className="right">{tr("À réclamer")}</th></tr></thead>
                      <tbody>
                        {r.byWallet.map((w) => (
                          <tr key={w.wallet}><td>{w.wallet} {wid(w.wallet) && <RestakeChip walletId={wid(w.wallet)!} />}</td><td className="right staking">{w.staked.isZero() ? "—" : qty(w.staked)}</td><td className="right">{w.liquid.isZero() ? "—" : qty(w.liquid)}</td><td className={"right" + (w.unbonding.isPos() ? " stk-unb" : "")}>{w.unbonding.isZero() ? "—" : qty(w.unbonding)}</td><td className="right">{w.pending.isZero() ? "—" : qty(w.pending)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                    {r.returns.length > 0 && (
                      <div style={{ marginTop: 8 }}>
                        <strong style={{ fontSize: 13 }}>{tr("Retours prévus")}</strong>
                        {r.returns.map((e, i) => (
                          <div key={i} className="muted" style={{ fontSize: 13 }}>
                            {qty(e.quantity)} {r.symbol} · {e.wallet} · {e.until ? <>{tr("disponibles le ")}<strong style={{ color: "var(--text)" }}>{date(e.until)}</strong> ({days(e.until) === 0 ? "aujourd'hui" : tr("dans {0} jour{1}", days(e.until), days(e.until)! > 1 ? "s" : "")})</> : tr("date de retour non fournie par la blockchain")}
                          </div>
                        ))}
                        <p className="faint" style={{ fontSize: 12, margin: "4px 0 0" }}>{tr("Pendant le déstaking, ces tokens ne rapportent plus et ne peuvent pas être envoyés.")}</p>
                      </div>
                    )}
                    <button className="link-btn" style={{ fontSize: 13, marginTop: 6 }} onClick={() => navigate(`asset/${r.asset}`)}>{tr("Voir la page ")}{r.symbol} →</button>
                  </td></tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
