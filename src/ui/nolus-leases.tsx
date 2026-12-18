import { useState } from "react";
import { Dec } from "../core/decimal/decimal";
import { useApp, useData } from "./context";
import { formatUnit, isPrivate, money, qty } from "./format";
import { tr, locale } from "./i18n";
import type { NolusLease } from "../blockchain/cosmos/nolus";

/**
 * Leases Nolus (accueil) : positions ouvertes — ce que tu détiens, ce que tu dois, ta valeur nette et
 * ton résultat — puis l'historique des leases fermés avec leur résultat réalisé (chiffres de Nolus,
 * en dollars). Invisible si tu n'as jamais ouvert de lease.
 */
export function NolusLeases() {
  const { app, currency } = useApp();
  const leases = useData(() => app.nolusLeases());
  const d = useData(() => app.dashboard());
  const [showClosed, setShowClosed] = useState(false);
  const list = leases.data ?? [];
  if (!list.length) return null;
  const price = (asset: string) => d.data?.prices.get(asset)?.price ?? null;
  const usdEur = price("usdc") ?? price("ndebt-usdc");
  const open = list.filter((l) => l.status === "open");
  const closed = list.filter((l) => l.status === "closed" && l.close);
  const realized = Dec.sum(closed.map((l) => Dec.from(l.close!.pnlUsd)));
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
  // montant en dollars donné par Nolus : masqué en mode discret comme tous les montants
  const usd = (x: Dec | string) => { if (isPrivate()) return formatUnit(0, "USD"); const v = Dec.from(x); return `${v.isNeg() ? "−" : ""}${Number(v.abs().toFixed(2)).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`; };
  const sym = (l: NolusLease) => d.data?.symbols.get(l.asset) ?? l.ticker.replace(/_/g, "");
  const lev = (l: NolusLease) => (l.leverage ? ` ×${Number(l.leverage).toLocaleString(locale(), { maximumFractionDigits: 1 })}` : "");

  return (
    <section className="panel nolus-leases" aria-label={tr("Leases Nolus")}>
      <h2 className="panel-title">{tr("Leases Nolus ")}<small>{open.length ? tr("{0} ouvert(s)", open.length) : tr("aucun ouvert")}{closed.length ? tr(" · résultat réalisé {0}", usd(realized)) : ""}</small></h2>

      {open.map((l) => {
        const live = l.live;
        const held = l.short ? l.downPayment.asset : l.asset;
        const pHeld = price(`nlease-${held}`) ?? price(held);
        const pDebt = live ? price(`ndebt-${live.debtAsset}`) ?? price(live.debtAsset) : null;
        const value = live && pHeld ? Dec.from(live.quantity).mul(pHeld) : null;
        const debt = live && pDebt ? Dec.from(live.debt).mul(pDebt) : null;
        const net = value && debt ? value.sub(debt) : null;
        // ce que tu as mis : l'apport + les remboursements (en euros, au cours du dollar d'aujourd'hui)
        const putUsd = Dec.from(l.downPayment.usd).add(l.repaidUsd);
        const put = usdEur ? putUsd.mul(usdEur) : null;
        const pnl = net && put ? net.sub(put) : null;
        const ltv = value && debt && value.isPos() ? Number(debt.div(value).toString()) : null;
        return (
          <div key={l.contract} className="nl-open">
            <div className="nl-head">
              <strong>{sym(l)}{lev(l)}</strong>
              <span className="muted">{l.short ? tr("vente à découvert") : tr("achat à effet de levier")} · {tr("ouvert le {0}", date(l.openedAt))} · {l.walletName}</span>
              {pnl && <strong className={"nl-pnl " + (pnl.isNeg() ? "loss" : "gain")}>{pnl.isNeg() ? "" : "+"}{money(pnl, currency)}</strong>}
            </div>
            <div className="nl-grid">
              <span className="muted">{tr("Tu détiens")}</span><span>{live ? `${qty(Dec.from(live.quantity))} ${held.toUpperCase()}` : "—"}{value ? <span className="muted"> · {money(value, currency)}</span> : null}</span>
              <span className="muted">{tr("Tu dois")}</span><span>{live ? `${qty(Dec.from(live.debt))} ${live.debtAsset.toUpperCase()}` : "—"}{debt ? <span className="muted"> · {money(debt, currency)}</span> : null}{live && Dec.from(live.interestDue).isPos() ? <span className="faint"> {tr("(dont {0} d'intérêts)", qty(Dec.from(live.interestDue)))}</span> : null}</span>
              <span className="muted">{tr("Valeur nette")}</span><strong>{net ? money(net, currency) : "—"}</strong>
              <span className="muted">{tr("Tu as mis")}</span><span>{put ? money(put, currency) : usd(putUsd)}<span className="faint"> {tr("(apport {0} {1}{2})", qty(Dec.from(l.downPayment.quantity)), l.downPayment.asset.toUpperCase(), Dec.from(l.repaidUsd).isPos() ? tr(" + remboursements {0}", usd(l.repaidUsd)) : "")}</span></span>
              {l.entryPrice && <><span className="muted">{tr("Prix d'entrée")}</span><span>{usd(l.entryPrice)}{pHeld && usdEur ? <span className="faint"> · {tr("aujourd'hui {0}", usd(pHeld.div(usdEur)))}</span> : null}</span></>}
            </div>
            {ltv !== null && (
              <div className={"nl-ltv" + (ltv > 0.85 ? " danger" : ltv > 0.75 ? " warn" : "")} title={tr("Part de ta position financée par l'emprunt : plus elle monte, plus tu approches de la liquidation")}>
                <span style={{ width: `${Math.min(100, ltv * 100).toFixed(1)}%` }} />
                <small>{tr("Emprunt / valeur : {0} %", (ltv * 100).toLocaleString(locale(), { maximumFractionDigits: 0 }))}{ltv > 0.85 ? tr(" — proche de la liquidation") : ""}</small>
              </div>
            )}
          </div>
        );
      })}

      {closed.length > 0 && (
        <div className="nl-closed">
          <button type="button" className="linklike" onClick={() => setShowClosed(!showClosed)} aria-expanded={showClosed}>{showClosed ? "▾ " : "▸ "}{tr("{0} lease(s) fermé(s)", closed.length)}</button>
          {showClosed && (
            <div className="table-wrap">
              <table>
                <thead><tr><th>{tr("Token")}</th><th>{tr("Ouvert")}</th><th>{tr("Fermé")}</th><th className="right">{tr("Mis")}</th><th className="right">{tr("Revenu")}</th><th className="right">{tr("Résultat")}</th></tr></thead>
                <tbody>
                  {closed.map((l) => {
                    const pnl = Dec.from(l.close!.pnlUsd), cost = Dec.from(l.close!.costUsd);
                    return (
                      <tr key={l.contract}>
                        <td data-label="">{sym(l)}{lev(l)}{l.close!.liquidation ? <span className="loss"> · {tr("liquidé")}</span> : null}</td>
                        <td data-label={tr("Ouvert")}>{date(l.openedAt)}</td>
                        <td data-label={tr("Fermé")}>{date(l.close!.at)}</td>
                        <td data-label={tr("Mis")} className="right">{usd(cost)}</td>
                        <td data-label={tr("Revenu")} className="right">{usd(l.close!.collectedUsd)}</td>
                        <td data-label={tr("Résultat")} className={"right " + (pnl.isNeg() ? "loss" : "gain")}>{pnl.isNeg() ? "" : "+"}{usd(pnl)}{cost.isPos() ? <span className="faint"> ({pnl.isNeg() ? "" : "+"}{(Number(pnl.div(cost).toString()) * 100).toLocaleString(locale(), { maximumFractionDigits: 1 })} %)</span> : null}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="faint" style={{ fontSize: 12, margin: "6px 0 0" }}>{tr("Résultats réalisés calculés par Nolus, en dollars (frais et intérêts compris). Dans ton résultat Orbit, chaque retour est compté face à ce que tu avais mis, en euros.")}</p>
        </div>
      )}
    </section>
  );
}
