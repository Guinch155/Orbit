import { Dec } from "../core/decimal/decimal";
import { AssetBadge, Empty, Icon, Money, PageSkeleton, Stat } from "./components";
import { useApp, useData } from "./context";
import { money, pct, qty } from "./format";
import { tr } from "./i18n";
import { AssetPage, LstPanel, PricePanel, Projection } from "./pages/Portfolio";
import { useSheets } from "./sheets";
import { VoteHint } from "./workshop-vote";

/** Page d'un token ouverte depuis un feuillet : quantité, valeur, gain, wallets et projection de ce seul feuillet. */
export function SheetAssetPage({ id, sheetId }: { id: string; sheetId: string }) {
  const { app, currency, navigate } = useApp();
  const { sheet, ids, ready } = useSheets(sheetId);
  const list = ids && [...ids], key = list?.join(",") ?? "";
  const x = useData(() => app.sheetReport(key ? key.split(",") : []), [key]);
  const dash = useData(() => app.dashboard());
  const lst = useData(() => app.lstPerformance(id), [id], { heavy: true });
  const wallets = useData(() => app.repos.wallets.all());
  const balances = useData(() => app.repos.balances.all());
  if (ready && !sheet) return <AssetPage id={id} />; // feuillet supprimé entre-temps
  if (!sheet || !list || !x.data || !dash.data || !wallets.data) return <PageSkeleton label={tr("Chargement…")} />;
  const symbol = dash.data.symbols.get(id) ?? id.toUpperCase();
  const back = <button className="btn btn-ghost btn-sm" onClick={() => history.back()} style={{ marginBottom: 12 }}><Icon name="back" size={16} />{tr(" Retour")}</button>;
  const p = dash.data.report.positions.find((y) => y.asset === id), r = x.data.rows.find((y) => y.asset === id);
  const all = p?.quantity.isPos() ? <button className="btn btn-sm" onClick={() => navigate("asset/" + encodeURIComponent(id))}>{tr("Voir tous tes {0} ({1})", symbol, qty(p.quantity))}</button> : null;
  if (!r) return <div className="page">{back}<Empty title={tr("Pas de {0} dans « {1} »", symbol, sheet.name)}>{all}</Empty></div>;
  const mine = r.quantity.sub(r.others), known = mine.sub(r.missing), unit = r.cost && known.isPos() ? r.cost.div(known) : null;
  const whole = !!p && mine.eq(p.quantity) && r.others.isZero();
  const held = wallets.data.filter((w) => ids!.has(w.id)).map((w) => {
    const b = balances.data?.find((y) => y.wallet_id === w.id && y.asset_id === id);
    const quantity = w.isOwned === false ? (b ? Dec.from(b.liquid).add(b.staked).add(b.unbonding) : Dec.ZERO) : p?.byWallet.find((y) => y.walletId === w.id)?.quantity ?? Dec.ZERO;
    return { w, b, quantity };
  }).filter((y) => !y.quantity.isZero()).sort((a, b) => b.quantity.cmp(a.quantity));
  return (
    <div className="page sheet-asset">
      {back}
      <div className="page-head">
        <div className="asset-cell">
          <AssetBadge id={id} symbol={symbol} size={44} />
          <div>
            <h1 className="page-title">{qty(r.quantity)} {symbol}</h1>
            <p className="page-sub">{r.value ? money(r.value, currency) : tr("Prix indisponible")}{r.allocation ? <> · {tr("{0} de « {1} »", pct(r.allocation, { sign: false }), sheet.name)}</> : null}</p>
          </div>
        </div>
        {!whole && all}
      </div>
      <div className="grid cols-3" style={{ marginBottom: 16 }}>
        <div className="panel"><Stat k={tr("Prix actuel")} v={r.price ? money(r.price, currency, { precise: true }) : tr("Prix indisponible")} /></div>
        {mine.isPos() && <>
          <div className="panel"><Stat k={tr("Tu es gagnant au-dessus de")} hint={tr("Ton prix de revient moyen sur tous tes wallets : il est le même dans chaque feuillet.")} v={unit ? money(unit, currency, { precise: true }) : "—"} s={r.cost ? tr("payé {0} pour ce feuillet", money(r.cost, currency)) : undefined} /></div>
          <div className="panel"><Stat k={tr("Gain/perte en cours")} hint={tr("Si tu vendais aujourd'hui : valeur − prix payé")} v={<Money v={r.gain} currency={currency} sign colored />}
            s={<>{r.gain && r.cost?.isPos() ? pct(r.gain.div(r.cost), { sign: true }) : null}{r.missing.gt("0.000001") && <span style={{ display: "block" }}>{tr("hors {0} {1} sans prix d'achat connu", qty(r.missing), symbol)}</span>}</>} /></div>
        </>}
      </div>
      {id.startsWith("tf:") && <VoteHint asset={id} />}
      {whole && lst.data && <LstPanel l={lst.data} />}
      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 className="panel-title">{tr("Dans quels wallets")}</h2>
        <div className="rows">
          {held.map(({ w, b, quantity }) => (
            <div className="row" key={w.id}>
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{w.name}{w.isOwned === false && <small className="faint"> · {tr("pas à toi")}</small>}</div>
                {b && <div className="muted" style={{ fontSize: 13 }}>{tr("on-chain : ")}{qty(Dec.from(b.liquid))}{tr(" disponibles · ")}{qty(Dec.from(b.staked))}{tr(" stakés")}{Dec.from(b.unbonding).isPos() ? tr(" · {0} en unbonding", qty(Dec.from(b.unbonding))) : ""}</div>}
              </div>
              <span>{qty(quantity)}</span>
            </div>
          ))}
        </div>
      </section>
      <PricePanel id={id} average={mine.isPos() ? p?.averageCost ?? null : null} />
      {r.others.isZero() && <Projection id={id} symbol={symbol} wallets={list} />}
      {p && <p className="faint" style={{ fontSize: 12.5 }}>{tr("Gains encaissés, évolution du prix de revient et options de calcul : sur la page complète.")} {whole && all}</p>}
    </div>
  );
}
