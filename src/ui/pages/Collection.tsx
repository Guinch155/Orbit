import { useEffect, useMemo, useRef, useState } from "react";
import { useApp, useData } from "../context";
import { Empty, PageSkeleton, Spinner } from "../components";
import { openExternal } from "../open-external";
import type { NftItem } from "../../blockchain/nft";
import type { NftCollection, NftPrefs } from "../../services/app";
import { COSMOS_CHAINS } from "../../blockchain/cosmos/chains";
import { versionLabel } from "../backup-guard";
import { tr, locale } from "../i18n";

const CHAIN_LABEL: Record<string, string> = { ethereum: "Ethereum", base: "Base", arbitrum: "Arbitrum" };
const chainLabel = (n: string) => COSMOS_CHAINS[n]?.displayName ?? CHAIN_LABEL[n] ?? n;
const keyOf = (n: NftItem) => `${n.chain}|${n.collection}|${n.tokenId}`;
const colOf = (n: NftItem) => `${n.chain}|${n.collection}`;
const cmpId = (a: string, b: string) => a.localeCompare(b, "fr", { numeric: true });


/**
 * NFT publicitaire / arnaque (« 50 000 USD FOR FREE · DAOEVENTS.COM ») : envoyés en masse pour
 * attirer vers un site. Masqués d'office (comptés dans « Voir les masqués »).
 */
const SPAM = /(https?:\/\/|www\.|\b[a-z0-9-]{3,}\.(com|io|net|org|xyz|app|site|online|live|gift|claims?|top|pro)\b|\$\s?\d|\b\d[\d\s,.]*\s?(usd|usdc|usdt|eur)\b|\bclaim\b|\bvisit\b|\bfor free\b)/i;
const isSpam = (n: NftItem) => SPAM.test(n.name) || SPAM.test(n.collectionName);

/** Où voir un NFT : Stargaze (Cosmos Hub, Stargaze), OpenSea (Ethereum, Base, Arbitrum), sinon l'explorateur. */
const platform = (n: NftItem) => /stargaze\.zone/.test(n.url) ? "Stargaze" : /opensea\.io/.test(n.url) ? "OpenSea" : /mintscan/.test(n.url) ? "Mintscan" : "l'explorateur";

/** « En vente », « Staké »… d'après le nom du contrat qui détient le NFT. */
function heldShort(label: string): string {
  const l = label.toLowerCase();
  if (/market|ask|sale|listing|auction/.test(l)) return tr("En vente");
  if (/stak|dao|voting|lock/.test(l)) return tr("Staké");
  return tr("Dans un contrat");
}

const SORTS: [NftPrefs["sort"], string][] = [
  ["collection", tr("Collection, puis numéro")],
  ["recent", tr("Arrivée la plus récente")],
  ["price", tr("Prix payé (du plus cher)")],
  ["name", tr("Nom du NFT")],
  ["chain", tr("Chaîne")],
];

function sorter(sort: NftPrefs["sort"]) {
  return (a: NftItem, b: NftItem): number => {
    switch (sort) {
      case "recent": return (b.paid?.at ?? "").localeCompare(a.paid?.at ?? "") || cmpId(a.name, b.name);
      case "price": return (Number(b.paid?.amount ?? -1) - Number(a.paid?.amount ?? -1)) || cmpId(a.name, b.name);
      case "name": return cmpId(a.name, b.name);
      case "chain": return chainLabel(a.chain).localeCompare(chainLabel(b.chain)) || cmpId(a.collectionName, b.collectionName) || cmpId(a.tokenId, b.tokenId);
      default: return cmpId(a.collectionName, b.collectionName) || cmpId(a.tokenId, b.tokenId);
    }
  };
}

/**
 * COLLECTION — les NFT détenus par tes adresses, lus sur la blockchain.
 * Affichage seulement : jamais comptés dans la valeur ni dans le résultat (aucun prix
 * fiable pour un NFT). Tri, regroupement, favoris, collections épinglées et NFT masqués
 * sont des choix d'affichage (réglage `nft_prefs`) : rien n'est supprimé de la blockchain.
 */
export function Collection() {
  const { app, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [search, setSearch] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  // affichage immédiat de la dernière lecture ; nouvelle lecture en arrière-plan si elle a
  // plus de 6 h (ou si une lecture est déjà en cours : on la suit), NFT affichés au fil de l'eau
  const cached = useData(() => app.nftCached());
  const prefsQ = useData(() => app.nftPrefs());
  const [prefs, setPrefs] = useState<NftPrefs | null>(null);
  const [live, setLive] = useState<NftCollection | null>(null);
  const started = useRef(false);
  const read = async (force: boolean) => {
    setBusy(true);
    try { setLive(await app.nftCollection(force, setLive)); }
    catch (e) { if (!/arrêtée/.test((e as Error).message)) toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  // plus de lecture automatique (données et requêtes inutiles à chaque ouverture) : la dernière lecture
  // s'affiche, une nouvelle lecture se lance avec le bouton ; une lecture déjà en cours est suivie
  useEffect(() => {
    if (started.current || cached.loading) return;
    started.current = true;
    if (app.nftReading) void read(false);
  }, [cached.loading]);
  useEffect(() => { if (prefsQ.data && !prefs) setPrefs(prefsQ.data); }, [prefsQ.data]);
  const p = prefs ?? prefsQ.data;
  const change = (c: Partial<NftPrefs>) => { if (!p) return; setPrefs({ ...p, ...c }); void app.setNftPrefs(c); };
  const toggle = (list: string[], k: string) => list.includes(k) ? list.filter((x) => x !== k) : [...list, k];

  const data = live ?? cached.data;
  const all: NftItem[] = data?.items ?? [];
  const view = useMemo(() => {
    if (!p) return null;
    const G: NftPrefs["group"] = "collection"; // une seule présentation : par collection, comme Stargaze
    const q = search.trim().toLowerCase();
    const isHidden = (n: NftItem) => p.hidden.includes(keyOf(n)) || p.hiddenCollections.includes(colOf(n)) || (isSpam(n) && !(p.shownSpam ?? []).includes(keyOf(n)));
    const hiddenCount = all.filter(isHidden).length;
    const shown = all.filter((n) =>
      (showHidden || !isHidden(n))
      && (!p.chains.length || p.chains.includes(n.chain))
      && (!q || `${n.name} ${n.collectionName} ${n.tokenId} ${chainLabel(n.chain)}`.toLowerCase().includes(q)));
    const fav = (n: NftItem) => (p.favorites.includes(keyOf(n)) ? 0 : 1);
    const sort = sorter(p.sort);
    const items = [...shown].sort((a, b) => fav(a) - fav(b) || sort(a, b));
    const groups = new Map<string, { key: string; title: string; sub: string; items: NftItem[]; col?: string }>();
    for (const n of items) {
      const k = G === "collection" ? colOf(n) : G === "chain" ? n.chain : "all";
      const g = groups.get(k) ?? {
        key: k,
        title: G === "collection" ? n.collectionName : G === "chain" ? chainLabel(n.chain) : tr("Tous tes NFT"),
        sub: G === "collection" ? chainLabel(n.chain) : "",
        items: [], col: G === "collection" ? k : undefined,
      };
      g.items.push(n);
      groups.set(k, g);
    }
    // collections épinglées en tête, dans l'ordre choisi ; puis l'ordre du tri
    const list = [...groups.values()];
    const pin = (g: { col?: string }) => (g.col && p.pinned.includes(g.col) ? p.pinned.indexOf(g.col) : Infinity);
    // NFT seuls dans leur collection d'abord (simples lignes), puis les collections de plusieurs NFT
    const multi = (g: { items: NftItem[] }) => (g.items.length > 1 ? 1 : 0);
    if (G === "collection") list.sort((a, b) => pin(a) - pin(b) || multi(a) - multi(b) || (p.sort === "collection" ? cmpId(a.title, b.title) : 0));
    else if (G === "chain") list.sort((a, b) => a.title.localeCompare(b.title));
    return { list, hiddenCount, isHidden, chains: [...new Set<string>(all.map((n) => n.chain))].sort((a, b) => chainLabel(a).localeCompare(chainLabel(b))) };
  }, [all, p, search, showHidden]);

  if (!p || !view || cached.loading) return <PageSkeleton />;
  if (!data && !busy) {
    return (
      <div className="page">
        <div className="page-head"><div><h1 className="page-title">{tr("Collection")}</h1></div></div>
        <section className="panel">
          <Empty title={tr("Tes NFT ne sont pas encore lus")}>
            <p>{tr("Orbit lit tes NFT seulement quand tu le demandes : la lecture interroge plusieurs réseaux et peut prendre une minute. Tu pourras l'arrêter à tout moment.")}</p>
            <button className="btn btn-primary" onClick={() => void read(true)}>{tr("Lire mes NFT")}</button>
          </Empty>
        </section>
      </div>
    );
  }
  const { errors = [], sources = [], at = Date.now(), details = [], status = {} } = data ?? {};
  const statusLines = Object.entries(status as Record<string, string>);
  const report = () => [
    tr("Orbit — version {0} — rapport de lecture des NFT du {1}", versionLabel(), new Date(at || Date.now()).toLocaleString(locale())),
    tr("{0} NFT trouvé(s)", all.length),
    ...statusLines.map(([k, v]) => `• ${k} : ${v}`),
    ...details.map((d) => `- ${d}`),
    ...errors.map((e) => `! ${e}`),
  ].join("\n");
  const copyReport = async () => {
    try { await navigator.clipboard.writeText(report()); toast(tr("Rapport copié")); }
    catch { toast(tr("Copie impossible"), true); }
  };
  // pendant la lecture : la chaîne en cours, en une ligne
  const now = statusLines.find(([, v]) => /…$/.test(v)) ?? statusLines[statusLines.length - 1];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{tr("Collection")}</h1>
          <p className="page-sub">{busy ? <><Spinner />{tr(" Lecture")}{now ? ` · ${now[0]} ${tr(now[1]).replace(/…$/, "")}` : "…"}</> : `${all.length - view.hiddenCount} NFT`}</p>
        </div>
        {busy
          ? <button className="btn" onClick={() => { app.stopNfts(); toast(tr("Lecture des NFT arrêtée")); }}>{tr("Arrêter")}</button>
          : <button className="btn" onClick={() => void read(true)} title={data?.at ? tr("Dernière lecture : {0}", new Date(data.at).toLocaleString(locale())) : undefined}>{tr("Actualiser")}</button>}
      </div>

      {all.length > 0 && (
        <div className="nft-tools">
          <input className="input" style={{ maxWidth: 260 }} placeholder={tr("Rechercher")} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={tr("Rechercher")} />
          <select className="input" style={{ maxWidth: 200 }} value={p.sort} onChange={(e) => change({ sort: e.target.value as NftPrefs["sort"] })} aria-label={tr("Trier")}>
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {view.chains.length > 1 && (
            <div className="seg" role="group" aria-label={tr("Chaînes")}>
              <button className={!p.chains.length ? "on" : ""} onClick={() => change({ chains: [] })}>{tr("Toutes")}</button>
              {view.chains.map((ch) => <button key={ch} className={p.chains.includes(ch) ? "on" : ""} onClick={() => change({ chains: toggle(p.chains, ch) })}>{chainLabel(ch)}</button>)}
            </div>
          )}
        </div>
      )}

      {!all.length && !busy ? (
        <section className="panel">
          <Empty title={tr("Aucun NFT")}>{sources.length ? tr("Rien sur tes adresses.") : tr("Ajoute une adresse dans Wallets.")}</Empty>
        </section>
      ) : all.length > 0 && !view.list.length ? (
        <section className="panel"><Empty title={tr("Aucun résultat")} /></section>
      ) : (
        <section className="panel nft-panel">
          {view.list.map((g) => {
            const pinned = !!g.col && p.pinned.includes(g.col);
            const colHidden = !!g.col && p.hiddenCollections.includes(g.col);
            const single = g.items.length === 1;
            const row = (n: NftItem) => {
              const k = keyOf(n), fav = p.favorites.includes(k), hid = view.isHidden(n);
              // nom de la collection répété sous le NFT seulement s'il ne le contient pas déjà
              const sub = single ? [n.name.toLowerCase().startsWith(n.collectionName.toLowerCase()) ? "" : n.collectionName, view.chains.length > 1 ? chainLabel(n.chain) : ""].filter(Boolean).join(" · ") : "";
              return (
                <div key={k} className={`nft-row${hid ? " nft-dim" : ""}${single ? "" : " in-group"}`}>
                  <button className={`nft-fav${fav ? " on" : ""}`} onClick={() => change({ favorites: toggle(p.favorites, k) })} title={fav ? tr("Retirer des favoris") : tr("Favori : affiché en premier")} aria-pressed={fav}>{fav ? "★" : "☆"}</button>
                  <span className="nft-row-id"><span className="nft-row-name">{n.name}</span>{sub ? <span className="nft-row-sub">{tr(sub)}</span> : null}</span>
                  <span className="nft-tag-cell">{n.held ? <span className="nft-tag">{heldShort(n.held.label)}</span> : null}</span>
                  <button className="link-btn nft-row-open" onClick={() => void openExternal(n.url)} title={tr("Voir sur {0} : {1}", platform(n), n.url)} aria-label={tr("Voir sur {0}", platform(n))}><span className="nft-open-long">{tr("Voir sur ")}</span>{platform(n)} ↗</button>
                  <button className="icon-btn nft-row-hide" onClick={() => {
                    if (hid && isSpam(n) && !p.hidden.includes(k)) change({ shownSpam: [...(p.shownSpam ?? []), k] });
                    else if (!hid && isSpam(n)) change({ shownSpam: (p.shownSpam ?? []).filter((x) => x !== k), hidden: [...p.hidden, k] });
                    else change({ hidden: toggle(p.hidden, k) });
                  }} title={hid ? tr("Réafficher") : tr("Masquer (il reste à toi)")}>{hid ? "↺" : "✕"}</button>
                </div>
              );
            };
            // un NFT seul dans sa collection : une simple ligne ; plusieurs : un petit intitulé au-dessus
            if (single) return row(g.items[0]!);
            return (
              <div className={`nft-group${colHidden ? " nft-dim" : ""}`} key={g.key}>
                <div className="nft-head">
                  <span className="nft-head-title">{tr(g.title)}</span>
                  <span className="nft-head-sub">{g.sub && view.chains.length > 1 ? `${g.sub} · ` : ""}{g.items.length}</span>
                  {g.col && (
                    <span className="nft-head-acts">
                      <button className={`icon-btn${pinned ? " on" : ""}`} onClick={() => change({ pinned: toggle(p.pinned, g.col!) })} title={pinned ? tr("Ne plus garder en tête") : tr("Garder en tête de page")} aria-pressed={pinned}>📌</button>
                      <button className="icon-btn" onClick={() => change({ hiddenCollections: toggle(p.hiddenCollections, g.col!) })} title={colHidden ? tr("Réafficher la collection") : tr("Masquer la collection")}>{colHidden ? "↺" : "✕"}</button>
                    </span>
                  )}
                </div>
                {g.items.map(row)}
              </div>
            );
          })}
        </section>
      )}

      <div className="nft-foot">
        {view.hiddenCount > 0 && <button className="link-btn" onClick={() => setShowHidden(!showHidden)}>{showHidden ? tr("Cacher les masqués") : (view.hiddenCount > 1 ? tr("{0} masqués", view.hiddenCount) : tr("{0} masqué", view.hiddenCount))}</button>}
        {errors.length > 0 && <span className="loss" title={tr(errors.join("\n"))}>{tr("Lecture incomplète")}</span>}
        <details>
          <summary className="link-btn">{tr("Un NFT manque ?")}</summary>
          <form className="btn-row" style={{ gap: 8, flexWrap: "nowrap", marginTop: 8 }} onSubmit={async (e) => {
            e.preventDefault();
            const got = await app.addNftCollection(link);
            if ("error" in got) { toast(got.error, true); return; }
            setLink(""); toast(tr("Collection ajoutée")); await read(true);
          }}>
            <input className="input" style={{ flex: 1, minWidth: 240 }} placeholder={tr("Lien stargaze.zone ou cosmos1…")} value={link} onChange={(e) => setLink(e.target.value)} spellCheck={false} />
            <button className="btn btn-primary" type="submit" disabled={!link.trim() || busy}>{tr("Ajouter")}</button>
          </form>
        </details>
        {(details.length > 0 || statusLines.length > 0) && <button className="link-btn" onClick={() => void copyReport()} title={tr("Détail de la lecture, chaîne par chaîne (sans adresse)")}>{tr("Copier le rapport")}</button>}
      </div>

    </div>
  );
}
