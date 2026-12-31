import { NETWORKS } from "../../blockchain/index";
import { helpfulKey, keyClosed, missingKey, netLabel, type KeyKind } from "../free-key-core";
import { openKeyDialog } from "../free-key";
import { MyKeys } from "../my-keys";
import { WalletReading } from "../wallet-reading";
import { syncSummary } from "../sync-summary";
import { TokenPicker } from "../token-picker";
import { RestakeChip } from "../restake";
import { TxForm } from "../tx-ui";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { WalletList } from "../wallet-list";
import { assetRoute, SheetEmpty, SheetTabs, showSheet, useSheets } from "../sheets";
import { EVM_CHAINS } from "../../blockchain/evm/connector";
import { Dec } from "../../core/decimal/decimal";
import type { Transaction, Wallet } from "../../domain/types";
import { useApp, useData, useProgress } from "../context";
import { Icon, Modal, Empty, AssetBadge, Spinner, ProgressBar, Skeleton } from "../components";
import { useDust } from "../dust";
import { detectNetwork } from "../../services/app";
import { COSMOS_CHAINS, CHAIN_DEFS } from "../../blockchain/cosmos/chains";
import { AddressPill } from "../address";
import { money, qty, relative, date, TYPE_LABELS } from "../format";
import { reveal } from "../reveal";
import { tr, lang, locale, decimalInput } from "../i18n";
import { saveFile } from "../save-file";

/** focus : wallet à ouvrir et à montrer (notification) ; focusAsset : écart de ce token à expliquer ; addAddress : fenêtre d'ajout préremplie */
export function Wallets({ diagnostic, focus, focusAsset, addAddress }: { diagnostic?: boolean; focus?: string; focusAsset?: string; addAddress?: string }) {
  const { app, toast, demo, navigate } = useApp();
  const statuses = useData(async () => {
    const list = await app.repos.wallets.all();
    return Object.fromEntries(await Promise.all(list.map(async (w) => [w.id, await app.syncStatus(w.id)] as const)));
  });
  const wallets = useData(() => app.repos.wallets.all());
  const balances = useData(() => app.repos.balances.all());
  const sheets = useSheets();
  // une notification mène à un wallet absent du feuillet affiché : retour à « Tout »
  useEffect(() => { if (focus && !sheets.ids?.has(focus)) showSheet(""); }, [focus]);
  const [adding, setAdding] = useState(false);
  const [keys, setKeys] = useState(false);
  const settings = useData(() => app.settings());
  const walletValues = useData(async () => {
    const d = await app.dashboard();
    const m = new Map<string, Dec>();
    for (const p of d.report.positions) {
      if (!p.price) continue;
      for (const b of p.byWallet) if (b.quantity.isPos()) m.set(b.walletId, (m.get(b.walletId) ?? Dec.ZERO).add(b.quantity.mul(p.price)));
    }
    // wallets seulement suivis : absents du portefeuille, valeur d'après le solde lu
    for (const h of await app.foreignHoldings()) if (h.price) m.set(h.walletId, (m.get(h.walletId) ?? Dec.ZERO).add(h.quantity.mul(h.price)));
    return m;
  });
  const [editing, setEditing] = useState<Wallet | null>(null);
  const [listVersion, setListVersion] = useState(0); // groupes / clôture relus après « Modifier »
  const progress = useProgress();
  const busy = progress.running;
  const wp = (id: string) => progress.wallets.find((x) => x.id === id);
  const networks = app.networks();

  async function sync(w?: Wallet) {
    if (demo) return toast(tr("Mode démo : la synchronisation réseau est désactivée."));
    try {
      // un wallet précis : tout de suite, même pendant une synchro globale (il passe en tête de file)
      if (w) {
        const r = await app.syncOne(w.id);
        if (r === "queued") return toast(tr("{0} : synchronisé dès qu'une place se libère (en tête de file)", w.name));
        if (r === "running") return toast(tr("{0} : déjà en cours de synchronisation", w.name));
        const x = r[0];
        if (x) toast(`${w.name} : ${x.message}`, !x.ok && !/arrêt/i.test(x.message));
        return;
      }
      const res = await app.syncAll(undefined, undefined, undefined);
      const failed = syncSummary(res);
      if (failed) toast(failed, true, false);
      else if (failed === "" && res.length) toast(tr("Synchronisation terminée ({0}/{1} wallets)", res.length, res.length));
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{tr("Wallets")}</h1>
          <p className="page-sub">{tr("Lecture seule : Orbit n'utilise que des adresses publiques.")}</p>
        </div>
        <div className="btn-row">
          <button className="btn" title={tr("Mes clés gratuites")} onClick={() => setKeys(true)}>{tr("Clés")}</button>
          <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} />{tr(" Ajouter un wallet")}</button>
        </div>
      </div>
      {(progress.running || progress.valuation) && (() => {
        // suivi de synchro compact : le détail de chaque wallet s'affiche sur sa ligne, plus bas
        const list = progress.wallets.filter((x) => x.id !== "__final");
        const doneN = list.filter((x) => x.status === "done" || x.status === "error").length;
        const fin = progress.wallets.find((x) => x.id === "__final");
        return (
          <section className="panel sync-bar" aria-live="polite">
            <div className="btn-row" style={{ gap: 8, fontSize: 13 }}>
              <Spinner />
              <span>{progress.running ? (fin?.status === "running" ? tr(fin.step) : tr("Synchronisation : {0}/{1} wallets", doneN, list.length)) : tr("Prix historiques en arrière-plan : tu peux utiliser l'app pendant ce temps.")}</span>
              {progress.running && fin?.status !== "running" && <button className="btn btn-sm btn-ghost" style={{ marginLeft: "auto" }} onClick={() => { app.stopSync(); toast(tr("Synchronisation arrêtée")); }}>{tr("■ Arrêter")}</button>}
            </div>
            {progress.running && <ProgressBar value={list.length ? doneN / list.length : null} />}
          </section>
        );
      })()}

      {!!wallets.data?.length && <SheetTabs />}
      {!sheets.sheet && <><Unassigned /><Duplicates /></>}

      {!wallets.data ? (
        <div className="grid">{[0, 1].map((i) => <div className="panel" key={i}><Skeleton w="30%" /><Skeleton w="60%" h={12} style={{ margin: "12px 0" }} />{[0, 1, 2].map((j) => <Skeleton key={j} h={20} style={{ margin: "8px 0" }} />)}</div>)}</div>
      ) : wallets.data.length === 0 ? (
        <div className="panel"><Empty title={tr("Aucun wallet")}>{tr("Ajoute une adresse Cosmos (cosmos1…), Osmosis, Bitcoin ou EVM.")}</Empty></div>
      ) : sheets.sheet && !sheets.ids?.size ? <SheetEmpty sheet={sheets.sheet} /> : (
        <WalletList focus={focus}
          version={listVersion}
          wallets={sheets.ids ? (wallets.data ?? []).filter((w) => sheets.ids!.has(w.id)) : wallets.data ?? []}
          order={(settings.data?.wallet_order ?? "").split(",").filter(Boolean)}
          onOrder={async (ids) => {
            // dans un feuillet, seuls ses wallets changent de place ; les autres gardent la leur
            const rank = (settings.data?.wallet_order ?? "").split(",").filter(Boolean), all = [...(wallets.data ?? [])].sort((a, b) => (rank.indexOf(a.id) + 1 || 1e6) - (rank.indexOf(b.id) + 1 || 1e6) || a.createdAt.localeCompare(b.createdAt)).map((w) => w.id), next = [...ids];
            await app.setSetting("wallet_order", (sheets.ids ? all.map((id) => (ids.includes(id) ? next.shift()! : id)) : ids).join(","));
          }}
          values={walletValues.data ?? new Map()}
          statuses={statuses.data ?? {}}
          busy={busy}
          onSync={(w) => void sync(w)}
          onSyncMany={(ids) => { if (demo) return toast(tr("Mode démo : la synchronisation réseau est désactivée.")); if (busy) return toast(tr("Synchronisation déjà en cours")); void app.syncAll(undefined, undefined, ids).then((r) => { const f = syncSummary(r); if (f) toast(f, true, false); }).catch((e: Error) => toast(e.message, true)); }}
          progress={wp}
          onRetire={async (net) => { const n = await app.retireNetwork(net); toast(tr("{0} wallet{1} retiré{2} : cette chaîne ne sera plus synchronisée", n, n > 1 ? "s" : "", n > 1 ? "s" : "")); wallets.reload(); }}
          onEdit={(w) => setEditing(w)}
          onExport={async (w) => { try { await saveFile(new Blob(["\ufeff" + (await app.exportCsv(w.id, lang()))], { type: "text/csv;charset=utf-8" }), `Orbit-${w.name.replace(/[^\p{L}\p{N}_-]+/gu, "-") || "wallet"}-${new Date().toISOString().slice(0, 10)}.csv`); } catch (e) { toast(tr((e as Error).message), true); } }}
          onDelete={async (w) => {
            const f = await app.walletFootprint(w.id);
            const parts = [f.synced ? tr("{0} transaction{1} lue{2} sur la blockchain", f.synced, f.synced > 1 ? "s" : "", f.synced > 1 ? "s" : "") : "", f.imported ? tr("{0} importée{1} depuis un fichier", f.imported, f.imported > 1 ? "s" : "") : "", f.manual ? tr("{0} saisie{1} à la main", f.manual, f.manual > 1 ? "s" : "") : ""].filter(Boolean);
            if (!confirm(tr("Supprimer définitivement « {0} » ?\n\nSeront effacés : le wallet{1}, ses soldes et ses réglages.\n\nIrréversible (sauf avec une sauvegarde). Pour seulement le masquer, utilise « Modifier → Archiver ».", w.name, parts.length ? ", " + parts.join(", ") : ""))) return;
            await app.deleteWallet(w.id);
            toast(tr("« {0} » supprimé définitivement", w.name));
          }}
          detail={(w, showAll) => {
            const bal = (balances.data ?? []).filter((b) => b.wallet_id === w.id);
            const net = networks.find((n) => n.id === w.network);
            return (
              <>
                {w.address && (["theta", "dydx", "hyperliquid"].includes(w.network) || !!EVM_CHAINS[w.network]) && <div style={{ marginBottom: 6 }}><button className="btn btn-sm btn-ghost" onClick={async () => { if (w.network === "dydx") toast(tr("Diagnostic dYdX en cours (jusqu'à 2 min)…")); const t = await app.diagnoseWallet(w.id); try { await navigator.clipboard.writeText(t); toast(tr("Diagnostic copié : colle-le dans la conversation")); } catch { toast(tr("Copie impossible"), true); } }}>{tr("Copier le diagnostic")}</button></div>}
                <div style={{ margin: "4px 0 2px" }}>{w.address ? <AddressPill address={w.address} network={w.network} /> : <span className="muted">{tr("Compte sans adresse (exchange, saisies)")}</span>}</div>
                {unread(w) && <ExchangeAccount walletId={w.id} chain={w.address ? netLabelOf(w.network) : undefined} explainAsset={w.id === focus ? focusAsset : undefined} />}
                {w.address && <EarliestActivity walletId={w.id} />}
                {w.address && networks.find((n) => n.id === w.network)?.family === "cosmos" && (
                  <div style={{ margin: "6px 0" }}>
                    <button className="btn btn-sm" disabled={busy || demo} title={tr("Relit tout l'historique de cette adresse sur le serveur d'archive uniquement, sans limite de temps (jusqu'à la première transaction). Long : plusieurs minutes, parfois plus.")} onClick={async () => {
                      if (!confirm(tr("Relire tout l'historique de « {0} » depuis le serveur d'archive ?\n\nUniquement le serveur d'archive, jusqu'à ta première transaction : cela peut prendre de longues minutes. Rien n'est effacé si la lecture échoue. Ensuite, fais une sauvegarde : les synchros suivantes ne liront que les nouveautés.", w.name))) return;
                      try { const r = await app.syncAll(undefined, undefined, [w.id], { archiveOnly: true }); const x = r[0]; if (x) toast(`${w.name} : ${x.message}`, !x.ok); } catch (e) { toast((e as Error).message, true); }
                    }}>{tr("Relire tout l'historique (serveur d'archive)")}</button>
                  </div>
                )}
                <div className="muted" style={{ fontSize: 13, margin: "6px 0 10px" }}>
                  {w.address
                    ? <>{tr("Synchronisé ")}{relative(w.lastSync)}{net && !net.historySupported ? tr(" · soldes ETH et tokens ERC-20") : ""}</>
                    : tr("Contenu calculé d'après les opérations saisies ou importées (aucune synchronisation)")}
                </div>
                <WalletReading walletId={w.id} deepFrom={settings.data?.[`deep_from:${w.id}`]} status={statuses.data?.[w.id]}>
                  {settings.data && keyClosed(settings.data, statuses.data?.[w.id]) && <button className="btn btn-sm btn-primary" style={{ marginTop: 8 }} onClick={() => openKeyDialog([{ kind: "alchemy", check: true, wallets: [w.id] }])}>{tr("Activer {0} sur ma clé", netLabel(w.network))}</button>}
                  {(() => { const need = settings.data && missingKey(w.network, settings.data), k = need || (settings.data && helpfulKey(w.network, settings.data, statuses.data?.[w.id])); return k ? <button className="btn btn-sm btn-primary" style={{ marginTop: 8 }} onClick={() => openKeyDialog([{ kind: k, wallets: [w.id], optional: need ? undefined : EVM_CHAINS[w.network]?.label ?? "Solana" }])}>{need ? tr("Obtenir la clé gratuite") : tr("Essayer avec une clé gratuite")}</button> : null; })()}
                </WalletReading>
                {!unread(w) && <WalletTokens walletId={w.id} network={w.network} address={w.address} bal={bal} showAll={showAll} sheet={sheets.sheet?.id} />}
                {w.network === "bittensor" && !unread(w) && <ManualOperations walletId={w.id} />}
              </>
            );
          }}
        />
      )}

      {diagnostic && <Diagnostic onClose={() => navigate("wallets")} />}
      {keys && <MyKeys onClose={() => setKeys(false)} />}
      {(adding || addAddress) && <AddWallet key={addAddress ?? ""} initial={addAddress} onClose={() => { setAdding(false); if (addAddress) navigate("wallets"); }} />}
      {editing && <EditWallet w={editing} onClose={() => { setEditing(null); setListVersion((v) => v + 1); }} />}
    </div>
  );
}

/**
 * Contenu d'un wallet : quantité réellement présente (solde on-chain lu sur la
 * blockchain ; à défaut, quantité reconstruite) et valeur. Par défaut, les
 * petits montants et les tokens sans prix ni historique sont masqués.
 */
type TokenGroup = "native" | "ibc" | "contract";

/**
 * Origine d'un token dans un wallet :
 *  - natif : le token de la chaîne elle-même (ATOM sur le Hub, ETH sur Ethereum…) ;
 *  - IBC : venu d'une AUTRE chaîne (CMDX sur le Hub vient de Comdex) ;
 *  - contrat : créé par un contrat ou un tiers (factory, CW20, ERC-20).
 */
function tokenGroup(network: string, assetId: string, denoms: string[]): TokenGroup {
  const chain = COSMOS_CHAINS[network];
  if (!chain) return /^(erc20:|0x)/.test(assetId) || denoms.some((d) => d.startsWith("0x")) ? "contract" : "native";
  if (assetId === chain.nativeAsset) return "native";
  if (denoms.length) {
    if (denoms.every((d) => d.startsWith("ibc/"))) return "ibc";
    if (denoms.some((d) => d.startsWith("factory/") || d.startsWith("cw20:"))) return "contract";
    return "native"; // denom propre à la chaîne (ex. stATOM sur Stride)
  }
  if (assetId.startsWith("tf:") || assetId.startsWith("cw20:")) return "contract";
  return CHAIN_DEFS.some((d) => d.asset === assetId && d.network !== network) ? "ibc" : "native";
}

function WalletTokens({ walletId, network, address, bal, showAll, sheet }: { sheet?: string; walletId: string; network: string; address?: string | null; bal: { asset_id: string; liquid: string; staked: string; unbonding: string; pending_rewards: string; detail?: string | null }[]; showAll: boolean }) {
  const { app, currency, navigate } = useApp();
  const dash = useData(() => app.dashboard());
  const info = useData(() => app.tokenInfo());
  const hidden = useData(() => app.hiddenAssets());
  const dust = useDust();
  const assetsData = useData(() => app.repos.assets.all());
  const [open, setOpen] = useState<string | null>(null);
  if (!dash.data) return null;
  const positions = dash.data.report.positions;
  const ids = new Set<string>([
    ...positions.filter((p) => p.byWallet.some((b) => b.walletId === walletId && !b.quantity.isZero())).map((p) => p.asset),
    ...bal.map((b) => b.asset_id),
  ]);
  const rows = [...ids]
    .filter((id) => !hidden.data?.has(id))
    .map((id) => {
      const p = positions.find((x) => x.asset === id);
      const hist = p?.byWallet.find((b) => b.walletId === walletId)?.quantity ?? Dec.ZERO;
      const b = bal.find((x) => x.asset_id === id);
      const qtyNow = b ? Dec.from(b.liquid).add(b.staked).add(b.unbonding) : hist;
      const detail: { denom: string; qty: string }[] = b?.detail ? JSON.parse(b.detail) : [];
      const price = p?.price ?? dash.data!.prices.get(id)?.price ?? null;
      return { id, p, b, qtyNow, detail, value: price ? qtyNow.mul(price) : null };
    })
    .filter((r) => r.qtyNow.gt("0.000000001"))
    .sort((a, b) => (b.value?.toNumber() ?? -1) - (a.value?.toNumber() ?? -1));
  // Masqués par défaut : petits montants, et tokens sans prix (airdrops non sollicités, spam)
  // Token connu (registre, CoinGecko) sans prix : affiché ; token inconnu sans prix : masqué (spam probable)
  const known = (id: string) => !!assetsData.data?.find((a) => a.id === id && (a.coingeckoId || a.network));
  // Masqués par défaut : tout token sans prix, et les petits montants
  const isMinor = (r: (typeof rows)[number]) => (r.value ? dust.isDust(r.value) || r.value.lt(dust.threshold) : true);
  void known;
  const visible = showAll ? rows : rows.filter((r) => !isMinor(r));
  const minor = rows.filter(isMinor);
  const total = rows.reduce((a, r) => (r.value ? a.add(r.value) : a), Dec.ZERO);
  const name = (id: string) => info.data?.[id]?.name ?? id.toUpperCase();
  const sym = (id: string) => info.data?.[id]?.symbol ?? id.toUpperCase();
  const denomLabel = (d: string) => (d.startsWith("ibc/") ? `IBC ${d.slice(4, 10)}…` : d.startsWith("factory/") ? `factory …${d.slice(-14)}` : d.length > 24 ? d.slice(0, 22) + "…" : d);
  const suspicious = (d: string) => d.startsWith("factory/") || d.startsWith("cw20:");
  const renderRow = (r: (typeof rows)[number], g: TokenGroup) => (
    <tr key={r.id}>
      <td className="clickable" onClick={() => navigate(assetRoute(r.id, sheet))} style={{ cursor: "pointer" }}>
        <div className="asset-cell">
          <AssetBadge id={r.id} symbol={sym(r.id)} size={26} />
          <div style={{ minWidth: 0, maxWidth: 320 }}>
            <div className="asset-name" title={sym(r.id)} >{sym(r.id)}</div>
            <div className="asset-sub" title={name(r.id)} >{g === "ibc" ? (() => { const from = CHAIN_DEFS.find((d) => d.asset === r.id)?.name; return from ? tr("depuis {0}, via IBC{1}", from, name(r.id) !== from && name(r.id) !== sym(r.id) ? ` · ${name(r.id)}` : "") : tr("d'une autre chaîne, via IBC"); })() : name(r.id) !== sym(r.id) ? name(r.id) : ""}</div>
          </div>
        </div>
      </td>
      <td className="right">
        <button className="btn-ghost" style={{ border: 0, background: "none", padding: 0, cursor: "pointer", font: "inherit", color: "inherit" }} onClick={() => setOpen(open === r.id ? null : r.id)} title={tr("Voir le détail de cette quantité")}>
          {qty(r.qtyNow)} {r.detail.some((d) => suspicious(d.denom)) && <span className="chip review" title={tr("Contient un token non officiel")}>!</span>}
        </button>
        {r.b && (Dec.from(r.b.staked).isPos() || Dec.from(r.b.unbonding).isPos()) && (
          <div className="asset-sub">{tr("dont ")}{qty(Dec.from(r.b.staked))}{tr(" stakés")}{Dec.from(r.b.unbonding).isPos() ? tr(" · {0} en unbonding", qty(Dec.from(r.b.unbonding))) : ""}</div>
        )}
        {r.b && Dec.from(r.b.pending_rewards).isPos() && <div className="asset-sub staking">+{qty(Dec.from(r.b.pending_rewards))}{tr(" rewards à réclamer (non inclus)")}</div>}
        {open === r.id && (
          <div className="asset-sub" style={{ textAlign: "right", marginTop: 6, lineHeight: 1.6 }}>
            {r.b ? (
              <>{tr("disponible ")}{qty(Dec.from(r.b.liquid))}{tr(" · staké ")}{qty(Dec.from(r.b.staked))}{tr(" · unbonding ")}{qty(Dec.from(r.b.unbonding))}
                {r.detail.map((d) => (
                  <div key={d.denom} className={suspicious(d.denom) ? "loss" : undefined} title={d.denom}>
                    {qty(Dec.from(d.qty))}{tr(" via ")}{denomLabel(d.denom)}{suspicious(d.denom) ? tr(" — token non officiel !") : ""}
                  </div>
                ))}
                {r.detail.length === 0 && <div>{tr("détail disponible après la prochaine synchro")}</div>}
              </>
            ) : (
              <>{tr("quantité reconstruite depuis tes transactions (pas de solde on-chain lu pour ce wallet)")}</>
            )}
          </div>
        )}
      </td>
      <td className="right">{r.value ? money(r.value, currency) : <span className="faint" title={tr("Le prix de ce token n'a pas pu être récupéré pour le moment")}>{tr("prix indisponible")}</span>}</td>
    </tr>
  );
  // Bitcoin : une adresse seule et vide = presque toujours une adresse de réception neuve d'un wallet HD (Ledger…)
  if (rows.length === 0 && network === "bitcoin" && address && !/^[xyzt]pub/i.test(address)) return <p className="muted btc-xpub-hint" style={{ fontSize: 13 }}><strong>{tr("Aucun bitcoin sur cette adresse.")}</strong> {tr("Ledger Live (ou un autre wallet Bitcoin) donne une nouvelle adresse à chaque réception : tes bitcoins sont répartis sur plusieurs adresses. Ajoute plutôt la clé publique du compte (xpub) : Ledger Live → ton compte Bitcoin → ⋯ → Modifier le compte → Avancé → copie la clé « xpub ». Orbit retrouvera toutes les adresses du compte. Sans risque pour tes fonds : la xpub permet seulement de voir le compte (jamais de dépenser) et reste sur ton appareil ; elle dévoile ton solde à qui l'aurait, donc préfère des sauvegardes chiffrées.")}</p>;
  if (rows.length === 0) return <p className="muted" style={{ fontSize: 13 }}>{COSMOS_CHAINS[network] || network !== "manual" ? tr("Aucun token sur cette adresse.") : tr("Registre d'historique (relevé importé) : sert pour tes transactions et ta fiscalité. Les tokens comptés sont ceux de tes adresses publiques.")}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>{tr("Token")}</th><th className="right">{tr("Quantité")}</th><th className="right">{tr("Valeur")}</th></tr>
        </thead>
        <tbody>
          {(["native", "ibc", "contract"] as TokenGroup[]).flatMap((g) => {
            const list = visible.filter((r) => tokenGroup(network, r.id, r.detail.map((d) => d.denom)) === g);
            if (list.length === 0) return [];
            const groups = new Set(visible.map((r) => tokenGroup(network, r.id, r.detail.map((d) => d.denom))));
            const chainName = COSMOS_CHAINS[network]?.displayName ?? app.networks().find((n) => n.id === network)?.label ?? network;
            const label = g === "native" ? tr("Tokens de {0}", chainName) : g === "ibc" ? tr("Tokens d'autres chaînes, reçus par IBC") : COSMOS_CHAINS[network] ? tr("Tokens créés par des contrats ou des tiers") : tr("Tokens ERC-20");
            const header = groups.size > 1 || g !== "native"
              ? [<tr key={`h-${g}`} className="group-row"><td colSpan={3}>{tr(label)} <span className="faint">· {list.length}</span></td></tr>]
              : [];
            return [...header, ...list.map((r) => renderRow(r, g))];
          })}
          {!showAll && minor.length > 0 && (
            <tr>
              <td colSpan={3} className="muted" style={{ fontSize: 13 }}>
                + {minor.length > 1 ? tr("{0} tokens masqués", minor.length) : tr("1 token masqué")}{tr(" (moins de ")}{money(dust.threshold, currency)}{tr(" ou sans prix) — menu ⋯ de la section → « Tous les tokens »")}</td>
            </tr>
          )}
          <tr>
            <td className="muted">{tr("Total")}</td><td /><td className="right"><strong>{money(total, currency)}</strong></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Tokens importés sans wallet : à rattacher pour que les montants se vérifient. */
function Unassigned() {
  const { app, toast, currency } = useApp();
  const dash = useData(() => app.dashboard());
  const wallets = useData(() => app.repos.wallets.all());
  const assets = useData(() => app.repos.assets.all());
  const info = useData(() => app.tokenInfo());
  const hidden = useData(() => app.hiddenAssets());
  const [choice, setChoice] = useState<Record<string, string>>({});
  const rows = (dash.data?.report.positions ?? [])
    .map((p) => ({ p, q: p.byWallet.find((b) => b.walletId === "__unassigned__")?.quantity ?? null }))
    .filter((x) => x.q && x.q.gt("0.0000001") && !hidden.data?.has(x.p.asset));
  if (rows.length === 0 || (wallets.data ?? []).length === 0) return null;
  // Suggestion : le wallet du même réseau que le token (ATOM → Cosmos, stETH → Ethereum)
  const suggest = (assetId: string) => {
    const net = assets.data?.find((a) => a.id === assetId)?.network;
    return wallets.data!.find((w) => w.network === net)?.id ?? "";
  };
  const pick = (id: string) => choice[id] ?? suggest(id);
  return (
    <section className="panel" style={{ marginBottom: 16, borderColor: "var(--warn)" }}>
      <h2 className="panel-title">{tr("Tokens rattachés à aucun wallet ")}<small>{tr("souvent issus de l'import de ton tableur")}</small></h2>
      <p className="muted" style={{ marginTop: 0 }}>{tr("Choisis le wallet qui détient chaque token. Tant qu'un token n'est pas rattaché, il ne peut pas être comparé au solde réel du wallet. Laisse « Aucun » s'il est sur un exchange ou un wallet non suivi.")}</p>
      <div className="rows">
        {rows.map(({ p, q }) => (
          <div className="row" key={p.asset}>
            <AssetBadge id={p.asset} symbol={info.data?.[p.asset]?.symbol ?? p.asset} size={24} />
            <span className="grow"><strong>{info.data?.[p.asset]?.symbol ?? p.asset.toUpperCase()}</strong> <span className="muted">{qty(q!)} · {p.price ? money(q!.mul(p.price), currency) : "—"}</span></span>
            <select className="input" style={{ maxWidth: 220 }} value={pick(p.asset)} onChange={(e) => setChoice({ ...choice, [p.asset]: e.target.value })} aria-label={tr("Wallet pour {0}", p.asset)}>
              <option value="">{tr("Aucun")}</option>
              {wallets.data!.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            <button className="btn btn-sm" disabled={!pick(p.asset)} onClick={async () => { const n = await app.assignToWallet(pick(p.asset), [p.asset]); toast(tr("{0} transaction(s) rattachée(s)", n)); }}>{tr("Rattacher")}</button>
          </div>
        ))}
      </div>
    </section>
  );
}

function Duplicates() {
  const { app, currency, toast } = useApp();
  const d = useData(() => app.possibleDuplicates());
  const info = useData(() => app.tokenInfo());
  if (!d.data || d.data.length === 0) return null;
  return (
    <section className="panel" style={{ marginBottom: 16, borderColor: "var(--warn)" }}>
      <h2 className="panel-title">{d.data.length}{tr(" doublon(s) probable(s) ")}<small>{tr("la même opération enregistrée deux fois fausse les quantités")}</small></h2>
      <div className="rows">
        {d.data.slice(0, 20).map(({ keep, duplicate, reason }) => (
          <div className="row" key={duplicate.id}>
            <div className="grow">
              <strong>{qty(Dec.from(duplicate.quantity))} {info.data?.[duplicate.asset]?.symbol ?? duplicate.asset.toUpperCase()}</strong>
              <span className="muted"> · {date(duplicate.timestamp)} · {tr(reason)}</span>
              <div className="muted" style={{ fontSize: 12 }}>{tr("Sources : ")}{keep.source}{tr(" et ")}{duplicate.source}{duplicate.fiatValue ? ` · ${money(Dec.from(duplicate.fiatValue), currency)}` : ""}</div>
            </div>
            <button className="btn btn-sm" onClick={async () => { if (!confirm(tr("Supprimer ce doublon ?"))) return; const done = await app.deleteDuplicate(duplicate.id); toast(done ? tr("Doublon supprimé (récupérable via l'export)") : tr("Rien à supprimer : Orbit a déjà réglé ce doublon.")); }}>{tr("Supprimer le doublon")}</button>
          </div>
        ))}
      </div>
    </section>
  );
}

function Diagnostic({ onClose }: { onClose: () => void }) {
  const { app, demo } = useApp();
  const r = useData(() => (demo ? Promise.resolve([]) : app.diagnose()));
  const allFail = (r.data ?? []).length > 0 && r.data!.every((x) => !x.ok);
  return (
    <Modal title={tr("Test de connexion")} onClose={onClose} foot={<><button className="btn" onClick={r.reload} disabled={r.loading}>{tr("Relancer")}</button><button className="btn btn-primary" onClick={onClose}>{tr("Fermer")}</button></>}>
      {demo ? <p className="muted">{tr("Mode démo : aucun accès réseau.")}</p> : r.loading && !r.data ? <p className="muted">{tr("Test des services en cours…")}</p> : (
        <>
          <div className="rows">
            {(r.data ?? []).map((x) => (
              <div className="row" key={x.service} style={{ alignItems: "flex-start" }}>
                <span className={x.ok ? "gain" : "loss"} style={{ fontWeight: 700, width: 18 }}>{x.ok ? "" : "×"}</span>
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{x.service}</div>
                  <div className="muted" style={{ fontSize: 13 }}>{x.detail} · {x.ms}{tr(" ms")}</div>
                </div>
              </div>
            ))}
          </div>
          {allFail && (
            <div className="notice" style={{ marginTop: 14, marginBottom: 0 }}>{tr("Aucun service ne répond. Vérifie ta connexion internet (Wi-Fi ou données mobiles), puis réessaie dans une minute.")}</div>
          )}
          {!allFail && (r.data ?? []).some((x) => !x.ok) && (
            <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>{tr("Il suffit qu'un serveur par wallet réponde : l'app bascule automatiquement sur le suivant.")}</p>
          )}
        </>
      )}
    </Modal>
  );
}

function EarliestActivity({ walletId }: { walletId: string }) {
  const { app } = useApp();
  const d = useData(() => app.earliestActivity(walletId), [walletId]);
  // vérification par une seconde source (nœud d'un autre hébergeur)
  const v = useData(async () => {
    const raw = (await app.settings())[`verify:${walletId}`];
    try { return raw ? (JSON.parse(raw) as { at: number; source: string | null; checked: number; mismatches: string[] }) : null; } catch { return null; }
  }, [walletId]);
  return (
    <>
      {d.data && <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>{tr("Historique trouvé depuis le ")}{date(d.data)}</div>}
      {v.data && v.data.source && v.data.checked > 0 && (
        v.data.mismatches.length === 0
          ? <div className="faint" style={{ fontSize: 12, marginTop: 2 }} title={tr("Soldes et transactions récentes relus sur {0}, un nœud indépendant", v.data.source)}>{tr("Confirmé par une seconde source (")}{v.data.source})</div>
          : <div style={{ fontSize: 12, marginTop: 2, color: "var(--warn)" }} title={v.data.mismatches.join("\n")}>{tr("Désaccord avec une seconde source (")}{v.data.source}) : {v.data.mismatches[0]}{v.data.mismatches.length > 1 ? ` (+${v.data.mismatches.length - 1})` : ""}{tr(". Resynchronise ; si ça persiste, signale-le.")}</div>
      )}
    </>
  );
}

type Candidate = { network: string; label: string; address: string; already: boolean; family: string; detect: boolean };
type Usage = "active" | "empty" | "error" | "pending";

/**
 * AJOUTER UN WALLET — une seule adresse suffit. Orbit en déduit toutes les adresses de la même
 * clé (cosmos1… → Osmosis, Neutron, Nolus… ; 0x… → réseaux EVM + Injective…), regarde tout de
 * suite lesquelles sont utilisées et les coche. Les vides et les arrêtées restent repliées.
 */
function AddWallet({ onClose, initial = "" }: { onClose: () => void; initial?: string }) {
  const { app, toast } = useApp();
  const networks = app.networks();
  const [address, setAddress] = useState(initial);
  const [name, setName] = useState("");
  const [owned, setOwned] = useState(true);
  const [exchange, setExchange] = useState(false);
  const [manualNet, setManualNet] = useState("");
  const [cands, setCands] = useState<Candidate[]>([]);
  const [usage, setUsage] = useState<Record<string, Usage>>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [showRest, setShowRest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = useRef(0);

  // adresse collée → candidates, puis détection immédiate (sans bouton)
  useEffect(() => {
    const a = address.trim();
    const id = ++run.current;
    setCands([]); setUsage({}); setPicked({}); setShowRest(false); setErr(null);
    if (!a || exchange) return;
    const t = setTimeout(async () => {
      let list: Candidate[] = [];
      try { list = await app.walletCandidates(a); } catch { list = []; }
      if (id !== run.current) return;
      setCands(list);
      const fresh = list.filter((c) => !c.already);
      if (list.length === 1 || !fresh.some((c) => c.detect)) { setPicked(Object.fromEntries(fresh.map((c) => [c.network, true]))); return; }
      // venu d'une notification : la chaîne de cette adresse est cochée d'office, même si sa détection échoue
      const asked = initial && a === initial ? fresh.find((c) => c.address === initial) : undefined;
      if (asked) { setPicked({ [asked.network]: true }); }
      setUsage(Object.fromEntries(fresh.filter((c) => c.detect).map((c) => [c.network, "pending" as Usage])));
      await app.detectUsage(fresh.filter((c) => c.detect), (n, st) => {
        if (id !== run.current) return;
        setUsage((u) => ({ ...u, [n]: st }));
        if (st === "active") setPicked((p) => ({ ...p, [n]: true }));
      });
    }, 350);
    return () => clearTimeout(t);
  }, [address, exchange]);

  const unknown = !!address.trim() && !exchange && cands.length === 0 && !detectNetwork(address.trim());
  const fresh = cands.filter((c) => !c.already);
  const pending = Object.values(usage).filter((v) => v === "pending").length;
  const total = Object.keys(usage).length;
  // chaînes « en avant » : utilisées, cochées, en cours de vérification, ou seule chaîne possible
  const main = fresh.filter((c) => cands.length === 1 || !c.detect || picked[c.network] || usage[c.network] === "active" || usage[c.network] === "pending");
  const rest = fresh.filter((c) => !main.includes(c));
  const already = cands.filter((c) => c.already);
  const n = fresh.filter((c) => picked[c.network]).length + (unknown && manualNet ? 1 : 0);

  async function save() {
    setErr(null);
    setBusy(true);
    const added: Wallet[] = [];
    try {
      if (exchange) {
        if (!name.trim()) throw new Error(tr("Donne un nom à ce compte (par exemple OKX)."));
        const w = await app.addWallet({ name, network: "manual", address: "", isOwned: true });
        await app.setExchangeActive(w.id, true);
        toast(tr("Compte ajouté : saisis ou importe ses mouvements (achats, dépôts, retraits)"));
        return onClose();
      }
      if (unknown) {
        if (!manualNet) throw new Error(tr("Choisis le réseau de cette adresse."));
        added.push(await app.addWallet({ name, network: manualNet, address: address.trim(), isOwned: owned }));
      } else {
        const sel = fresh.filter((c) => picked[c.network]);
        if (!sel.length) throw new Error(tr("Coche au moins une chaîne."));
        for (const c of sel) added.push(await app.addWallet({ name: name.trim() ? (sel.length > 1 ? `${name.trim()} · ${c.label}` : name.trim()) : "", network: c.network, address: c.address, isOwned: owned }));
      }
      // réseau lisible seulement avec une clé gratuite : expliqué tout de suite, dans Orbit
      const st = await app.settings(), need = new Map<KeyKind, string[]>();
      for (const w of added) { const k = missingKey(w.network, st); if (k) need.set(k, [...(need.get(k) ?? []), w.id]); }
      if (need.size) { onClose(); return openKeyDialog([...need].map(([kind, wallets]) => ({ kind, wallets }))); }
      toast(tr("{0} wallet(s) ajouté(s) — lance « Synchroniser » (barre latérale) pour lire leur historique", Math.max(1, n)));
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const badge = (c: Candidate) => {
    const st = usage[c.network];
    if (!c.detect) return null;
    if (st === "pending") return <Spinner />;
    if (st === "active") return <span className="chip gain">{tr("utilisée")}</span>;
    if (st === "empty") return <span className="chip">{tr("vide")}</span>;
    if (st === "error") return <span className="chip" title={tr("Aucun serveur public de cette chaîne n'a répondu (souvent une chaîne arrêtée)")}>{tr("injoignable")}</span>;
    return null;
  };
  const row = (c: Candidate) => (
    <label className="aw-row" key={c.network}>
      <input type="checkbox" checked={!!picked[c.network]} onChange={(e) => setPicked({ ...picked, [c.network]: e.target.checked })} />
      <strong>{tr(c.label)}</strong>
      <span className="mono faint aw-addr">{c.address.slice(0, 10)}…{c.address.slice(-4)}</span>
      {badge(c)}
    </label>
  );
  const setAll = (on: boolean) => setPicked(Object.fromEntries(fresh.map((c) => [c.network, on])));

  return (
    <Modal
      title={exchange ? tr("Ajouter un compte d'exchange") : tr("Ajouter un wallet")}
      onClose={onClose}
      foot={<>
        <button className="btn btn-ghost" style={{ marginRight: "auto" }} onClick={() => { setExchange(!exchange); setErr(null); }}>{exchange ? tr("← Ajouter une adresse") : tr("Compte d'exchange sans adresse…")}</button>
        <button className="btn" onClick={onClose}>{tr("Annuler")}</button>
        <button className="btn btn-primary" onClick={save} disabled={busy || (!exchange && n === 0)}>{busy ? <Spinner /> : null}{exchange ? tr("Ajouter") : n > 1 ? tr("Ajouter {0} wallets", n) : tr("Ajouter")}</button>
      </>}
    >
      {exchange ? (
        <>
          <label className="field"><span>{tr("Nom du compte")}</span><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("OKX, Kraken…")} /></label>
          <p className="muted" style={{ margin: "10px 0 0", fontSize: 13 }}>{tr("Un compte d'exchange ne se lit pas sur une blockchain : Orbit calcule ce qu'il contient d'après ses mouvements (achats, dépôts, retraits, ventes), que tu saisis ou importes. Tu pourras contrôler le résultat avec le solde affiché par l'exchange.")}</p>
        </>
      ) : (
        <>
          <label className="field">
            <span>{tr("Adresse publique")}</span>
            <input className="input mono" autoFocus value={address} onChange={(e) => setAddress(e.target.value)} placeholder={tr("cosmos1…, osmo1…, 0x…, bc1…, Solana…")} autoComplete="off" spellCheck={false} />
            <small>{tr("Une seule adresse suffit : Orbit trouve celles de la même clé sur les autres chaînes. Jamais de phrase secrète ni de clé privée.")}</small>
            {/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{20,}$/.test(address.trim()) && <small className="btc-xpub-hint" style={{ display: "block", marginTop: 6 }}>{tr("Adresse Bitcoin seule : Orbit ne lira que celle-ci.")} {tr("Ledger Live (ou un autre wallet Bitcoin) donne une nouvelle adresse à chaque réception : tes bitcoins sont répartis sur plusieurs adresses. Ajoute plutôt la clé publique du compte (xpub) : Ledger Live → ton compte Bitcoin → ⋯ → Modifier le compte → Avancé → copie la clé « xpub ». Orbit retrouvera toutes les adresses du compte. Sans risque pour tes fonds : la xpub permet seulement de voir le compte (jamais de dépenser) et reste sur ton appareil ; elle dévoile ton solde à qui l'aurait, donc préfère des sauvegardes chiffrées.")}</small>}
          </label>

          {unknown && (
            <label className="field" style={{ marginTop: 12 }}><span>{tr("Adresse non reconnue — choisis son réseau")}</span>
              <select className="input" value={manualNet} onChange={(e) => setManualNet(e.target.value)}>
                <option value="">{tr("Réseau…")}</option>
                {networks.filter((x) => x.family !== "cosmos" || x.keyType === "own").map((x) => <option key={x.id} value={x.id}>{tr(x.label)}</option>)}
              </select>
            </label>
          )}

          {cands.length > 0 && (
            <div className="aw-list">
              <div className="aw-head">
                <span>{total && pending ? tr("Recherche des chaînes utilisées… {0}/{1}", total - pending, total) : cands.length > 1 ? tr("{0} chaînes avec cette clé", cands.length) : tr("Réseau reconnu")}</span>
                {fresh.length > 1 && <span className="aw-all"><button className="linklike" onClick={() => setAll(true)}>{tr("Tout sélectionner")}</button> · <button className="linklike" onClick={() => setAll(false)}>{tr("Aucune")}</button></span>}
              </div>
              {total > 0 && pending > 0 && <ProgressBar value={(total - pending) / total} />}
              {main.map(row)}
              {!pending && main.length === 0 && fresh.length > 0 && <p className="faint" style={{ fontSize: 13, margin: "6px 0" }}>{tr("Aucune chaîne utilisée trouvée pour cette adresse : coche celles que tu veux suivre quand même.")}</p>}
              {rest.length > 0 && (
                <>
                  <button className="linklike aw-more" onClick={() => setShowRest(!showRest)}>{showRest ? "▾ " : "▸ "}{tr("{0} chaîne(s) vide(s) ou injoignable(s)", rest.length)}</button>
                  {showRest && rest.map(row)}
                </>
              )}
              {already.length > 0 && <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{tr("Déjà suivies : {0}", already.map((c) => tr(c.label)).join(", "))}</p>}
            </div>
          )}

          {(cands.length > 0 || unknown) && (
            <div className="aw-foot">
              <label className="field"><span>{tr("Nom (facultatif)")}</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("Keplr, Ledger, MetaMask…")} /></label>
              <label className="btn-row" style={{ fontSize: 13 }}><input type="checkbox" checked={owned} onChange={(e) => setOwned(e.target.checked)} />{tr(" Ce wallet m'appartient (les transferts entre mes wallets sont internes)")}</label>
              {!owned && <p className="muted" style={{ fontSize: 13, margin: 0 }}>{tr(NOT_MINE)}</p>}
            </div>
          )}
        </>
      )}
      {err && <div className="notice error" style={{ marginTop: 12, marginBottom: 0 }}>{err}</div>}
    </Modal>
  );
}

/** Case « m'appartient » décochée : ce que ça change. */
const NOT_MINE = "Suivi seulement : tu vois ses tokens et ses opérations, mais il ne compte ni dans ton total, ni dans tes gains, ni dans ta fiscalité.";

function EditWallet({ w, onClose }: { w: Wallet; onClose: () => void }) {
  const { app, toast } = useApp();
  const [name, setName] = useState(w.name);
  const [owned, setOwned] = useState(w.isOwned !== false);
  const groups = useData(() => app.walletGroups());
  const st = useData(() => app.settings());
  const [group, setGroup] = useState<string | null>(null); // id, "" = aucun, "new" = nouveau
  const [newGroup, setNewGroup] = useState("");
  const [closed, setClosed] = useState<boolean | null>(null);
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const curGroup = groups.data?.of[w.id] ?? "";
  const curClosed = st.data?.[`wallet_closed:${w.id}`] || "";
  const isClosed = closed ?? !!curClosed;
  const [tip, setTip] = useState<boolean | null>(null);
  const curTip = st.data?.[`tip_wallet:${w.id}`] === "1";
  const isTip = tip ?? curTip;
  const save = async () => {
    await app.renameWallet(w.id, name, owned);
    const g = group ?? curGroup;
    if (g === "new") { if (newGroup.trim()) await app.setWalletGroup(w.id, { name: newGroup }); }
    else if (g !== curGroup) await app.setWalletGroup(w.id, g ? { id: g } : null);
    const date = closedAt ?? (curClosed || new Date().toISOString().slice(0, 10));
    if (isClosed !== !!curClosed || (isClosed && date !== curClosed)) {
      await app.setWalletClosed(w.id, isClosed ? date : null);
      toast(isClosed ? tr("« {0} » marqué clôturé le {1}", name, new Date(date).toLocaleDateString(locale())) : `« ${name} » rouvert`);
    }
    if (isTip !== curTip) {
      await app.setTipWallet(w.id, isTip);
      toast(isTip ? tr("« {0} » : chaque réception est un tip reçu (Fiscalité → Tips reçus)", name) : tr("« {0} » n'est plus un wallet de tips", name));
    }
    onClose();
  };
  return (
    <Modal
      title={tr("Modifier le wallet")}
      onClose={onClose}
      foot={
        <>
          <button className="btn btn-ghost" title={tr("Le wallet disparaît de la liste ; son historique est conservé et revient si tu rajoutes l'adresse")} onClick={async () => { await app.archiveWallet(w.id); toast(tr("Wallet archivé (son historique est conservé)")); onClose(); }}>{tr("Archiver")}</button>
          <button className="btn btn-ghost btn-danger" title={tr("Efface le wallet et toutes ses transactions, définitivement")} onClick={async () => {
            const f = await app.walletFootprint(w.id);
            const parts = [f.synced ? tr("{0} transaction{1} lue{2} sur la blockchain", f.synced, f.synced > 1 ? "s" : "", f.synced > 1 ? "s" : "") : "", f.imported ? tr("{0} importée{1} depuis un fichier", f.imported, f.imported > 1 ? "s" : "") : "", f.manual ? tr("{0} saisie{1} à la main", f.manual, f.manual > 1 ? "s" : "") : ""].filter(Boolean);
            if (!confirm(tr("Supprimer définitivement « {0} » ?\n\nSeront effacés : le wallet{1}, ses soldes et ses réglages.\n\nC'est irréversible (sauf avec une sauvegarde). Pour seulement le masquer en gardant son historique, choisis plutôt « Archiver ».", w.name, parts.length ? ", " + parts.join(", ") : ""))) return;
            await app.deleteWallet(w.id);
            toast(tr("« {0} » supprimé définitivement", w.name));
            onClose();
          }}>{tr("Supprimer définitivement")}</button>
          {w.address && (
            <button className="btn btn-ghost" style={{ marginRight: "auto" }} onClick={async () => {
              if (!confirm(tr("Supprimer les transactions synchronisées de ce wallet et les re-télécharger ? Tes imports (Binance, tableur) et tes saisies manuelles ne sont pas touchés. Les corrections faites sur des transactions synchronisées de ce wallet seront perdues."))) return;
              onClose();
              try { const r = await app.resyncFromScratch(w.id, (m) => toast(m)); toast(tr("Resynchronisé : {0} anciennes transactions remplacées par {1}", r.removed, r.inserted)); }
              catch (e) { toast((e as Error).message, true); }
            }}>{tr("Resynchroniser depuis zéro")}</button>
          )}
          <button className="btn" onClick={onClose}>{tr("Annuler")}</button>
          <button className="btn btn-primary" onClick={() => void save()}>{tr("Enregistrer")}</button>
        </>
      }
    >
      <div className="grid">
        <label className="field"><span>{tr("Nom")}</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="btn-row"><input type="checkbox" checked={owned} onChange={(e) => setOwned(e.target.checked)} />{tr(" Ce wallet m'appartient")}</label>
        {!owned && <p className="muted" style={{ fontSize: 13, margin: 0 }}>{tr(NOT_MINE)}</p>}
        <label className="field"><span>{tr("Groupe")}</span>
          <select className="input" value={group ?? curGroup} onChange={(e) => setGroup(e.target.value)}>
            <option value="">{tr("Aucun")}</option>
            {(groups.data?.groups ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            <option value="new">{tr("Nouveau groupe…")}</option>
          </select>
        </label>
        {(group ?? curGroup) === "new" && <label className="field"><span>{tr("Nom du groupe")}</span><input className="input" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder={tr("ex. Exchanges, Ledger, Keplr…")} autoFocus /></label>}
        <label className="btn-row" title={tr("Compte fermé (ex. Binance) : plus synchronisé, rangé dans « Comptes clôturés » ; un compte d'exchange clôturé ne compte plus dans ta valeur. Son historique reste.")}>
          <input type="checkbox" checked={isClosed} onChange={(e) => setClosed(e.target.checked)} />{tr(" Compte clôturé")}{isClosed && <input className="input" type="date" style={{ maxWidth: 170, marginLeft: 8 }} value={closedAt ?? (curClosed || new Date().toISOString().slice(0, 10))} onChange={(e) => setClosedAt(e.target.value)} aria-label={tr("Date de clôture")} />}
        </label>
        {w.network !== "manual" && (
          <label className="btn-row" title={tr("Wallet qui reçoit des dons (tips) : chaque réception venue de l'extérieur compte comme un revenu, à sa valeur du jour (prix de revient = cette valeur, pas d'« argent versé »), et apparaît dans Fiscalité → Tips reçus.")}>
            <input type="checkbox" checked={isTip} onChange={(e) => setTip(e.target.checked)} />{tr(" Wallet de tips (dons reçus)")}</label>
        )}
      </div>
    </Modal>
  );
}

/** Compte d'exchange : actif ou non, avoirs calculés d'après les mouvements, contrôle de solde. */
/**
 * « Comprendre l'écart » : chaque mouvement de ce token sur le compte, comme Orbit le compte, avec le
 * total au fil du temps et l'origine de chaque ligne — pour trouver soi-même le mouvement en trop ou manquant.
 */
function GapExplainer({ walletId, asset, symbol, declared }: { walletId: string; asset: string; symbol: string; declared: Dec | null }) {
  const { app } = useApp();
  const m = useData(() => app.exchangeMovements(walletId, asset), [walletId, asset]);
  if (!m.data) return <p className="muted" style={{ fontSize: 13 }}><Spinner /> {tr("Calcul…")}</p>;
  const ORIGIN: Record<string, string> = { import: tr("relevé importé"), linked: tr("depuis / vers ton wallet"), manual: tr("saisi à la main"), orbit: tr("ajustement d'Orbit") };
  const dups = m.data.rows.filter((r) => r.duplicate).length;
  return (
    <div className="gap-explain">
      <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>
        {tr("Tous les mouvements {0} de ce compte, dans l'ordre, comme Orbit les compte. Cherche l'endroit où le total s'écarte de ce que tu sais : une ligne en double, un retrait absent du relevé, un envoi relié au mauvais compte…", symbol)}
        {declared !== null && <> {tr("L'exchange affiche {0} {1}.", qty(declared), symbol)}</>}
      </p>
      {dups > 0 && <p className="gap-dup-note" role="note">{tr("{0} lignes signalées « doublon possible » : la même quantité entre deux fois à quelques jours d'écart, par deux chemins différents (ex. ton envoi rapproché ET le dépôt du relevé).", dups)}</p>}
      <div className="table-wrap">
        <table className="gap-table">
          <thead><tr><th>{tr("Date")}</th><th>{tr("Mouvement")}</th><th>{tr("Origine")}</th><th className="right">{tr("Quantité")}</th><th className="right">{tr("Total")}</th></tr></thead>
          <tbody>
            {m.data.rows.map((r) => (
              <tr key={r.id} className={r.duplicate ? "gap-dup" : undefined}>
                <td data-label={tr("Date")}>{date(r.timestamp)}</td>
                <td data-label={tr("Mouvement")}>{r.type === "PERP_LOSS" ? tr("Perte de trading (futures)") : r.type === "PERP_GAIN" ? tr("Gain de trading (futures)") : TYPE_LABELS[r.type as keyof typeof TYPE_LABELS] ?? r.type}{r.detail ? <span className="faint"> · {r.origin === "linked" ? tr("wallet {0}", r.detail) : r.detail}</span> : null}{r.duplicate && <span className="badge-warn"> {tr("doublon possible")}</span>}</td>
                <td data-label={tr("Origine")}>{ORIGIN[r.origin]}</td>
                <td data-label={tr("Quantité")} className={"right " + (r.delta.isNeg() ? "loss" : "gain")}>{r.delta.isNeg() ? "−" : "+"}{qty(r.delta.abs())}</td>
                <td data-label={tr("Total")} className="right">{qty(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="faint" style={{ fontSize: 12, margin: "6px 0 0" }}>{tr("Une ligne en trop ou fausse se corrige dans Transactions (supprimer, modifier) ; un mouvement absent s'ajoute avec « Ajouter une opération » ou en important un relevé plus complet.")}</p>
    </div>
  );
}

/** Contenu calculé d'après les saisies : compte d'exchange, ou wallet Bittensor jamais lu. */
const unread = (w: Wallet) => !w.address || (w.network === "bittensor" && !w.lastSync);
const netLabelOf = (id: string) => NETWORKS.find((n) => n.id === id)?.label ?? id;
/** `chain` : wallet d'une blockchain qu'Orbit ne lit pas encore (Bittensor), et non un compte d'exchange. */
function ExchangeAccount({ walletId, explainAsset, chain }: { walletId: string; explainAsset?: string; chain?: string }) {
  const { app, currency, toast } = useApp();
  const x = useData(() => app.exchangeAccounts());
  const [op, setOp] = useState(false);
  const [check, setCheck] = useState(false);
  const [explain, setExplain] = useState<string | null>(explainAsset ?? null);
  useEffect(() => { if (explainAsset) setExplain(explainAsset); }, [explainAsset]);
  const found = x.data?.find((a) => a.id === walletId);
  if (!found) return null;
  const acc = { ...found, computedOnly: !!chain };
  // contrôle de solde : facultatif, affiché sur demande (ou s'il a déjà été saisi)
  const showCheck = check || found.rows.some((r) => r.declared !== null);
  return (
    <div className="exchange-account">
      {chain && <div className="notice" style={{ marginBottom: 10 }}>{tr("Pas encore lu : lance la synchro pour lire ton solde et ton staking {0}. En attendant, seules tes saisies comptent.", chain)}</div>}
      <label className="btn-row" style={{ gap: 8, fontSize: 13, flexWrap: "nowrap", alignItems: "flex-start" }}>
        <input type="checkbox" checked={acc.active} onChange={async (e) => { await app.setExchangeActive(walletId, e.target.checked); toast(e.target.checked ? tr("Compte actif : ses avoirs comptent dans ta valeur") : tr("Compte inactif : ses avoirs ne comptent plus")); }} />
        <span><strong>{tr("Compte actif")}</strong>{tr(" : ce qu'il contient compte dans ta valeur. Décoche pour un compte clôturé ou vide.")}</span>
      </label>
      {acc.rows.length === 0 ? chain ? null : (
        <p className="muted" style={{ fontSize: 13 }}>{tr("Aucun avoir calculé. Saisis ses mouvements dans Transactions (« Ajouter une transaction » : un achat, ou un transfert depuis un de tes wallets).")}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{tr("Token")}</th><th className="right">{tr("Quantité")}</th><th className="right">{tr("Valeur")}</th>{showCheck && <><th className="right">{tr("Solde affiché par l'exchange")}</th><th className="right">{tr("Écart")}</th></>}</tr></thead>
            <tbody>
              {acc.rows.map((r) => (
                <Fragment key={r.asset}>
                <tr>
                  <td><strong>{r.symbol}</strong></td>
                  <td className="right">{qty(r.quantity)}</td>
                  <td className="right">{r.value ? money(r.value, currency) : <span className="faint">{tr("prix manquant")}</span>}</td>
                  {showCheck && <><td className="right">
                    <input className="input" style={{ width: 130, textAlign: "right", padding: "4px 8px" }} inputMode="decimal" placeholder={tr("à contrôler")} defaultValue={r.declared ? decimalInput(r.declared.toString()) : ""} aria-label={tr("Solde {0} affiché par l'exchange", r.symbol)}
                      onBlur={async (e) => { try { await app.setDeclaredBalance(walletId, r.asset, e.target.value || null); } catch { toast(tr("Nombre invalide"), true); } }} />
                  </td>
                  <td className="right">{r.gap === null ? <span className="faint">—</span> : r.gap.abs().lt("0.000001") ? <span className="gain">{tr("conforme")}</span> : <span className="loss" title={tr("Différence entre le calcul d'Orbit et le solde que tu as relevé : un mouvement manque ou est en trop (achat, retrait, frais…)")}>{r.gap.isPos() ? "+" : "−"}{qty(r.gap.abs())}</span>}
                    {r.gap !== null && !r.gap.abs().lt("0.000001") && <div><button className="link-btn" style={{ fontSize: 12 }} aria-expanded={explain === r.asset} onClick={() => setExplain(explain === r.asset ? null : r.asset)}>{explain === r.asset ? tr("Masquer le détail") : tr("Comprendre l'écart")}</button></div>}</td></>}
                </tr>
                {explain === r.asset && <tr className="gap-explain-row"><td colSpan={showCheck ? 5 : 3}><GapExplainer walletId={walletId} asset={r.asset} symbol={r.symbol} declared={r.declared} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="faint" style={{ fontSize: 12, margin: "6px 0 0" }}>{tr("Quantités calculées d'après tes opérations saisies.")}{!showCheck && acc.rows.length > 0 && <> <button className="link-btn" style={{ fontSize: 12 }} onClick={() => setCheck(true)}>{tr("Contrôler avec le solde affiché")}</button>{tr(" (facultatif : repère une opération oubliée).")}</>}</p>
      <div className="btn-row" style={{ gap: 8 }}>
        <button className="btn btn-sm btn-primary" onClick={() => setOp(true)}>{tr("Ajouter une opération")}</button>
        <span className="faint" style={{ fontSize: 12 }}>{tr("achat, échange ou vente : « j'ai donné… j'ai reçu… »")}</span>
      </div>
      {op && <AccountOperation walletId={walletId} onClose={() => { setOp(false); x.reload(); }} />}
      <ManualOperations walletId={walletId} />
      {!acc.computedOnly && <DepositAddresses walletId={walletId} />}
    </div>
  );
}

/** Adresses de dépôt du compte : tout envoi depuis tes wallets vers elles reste à toi. */
function DepositAddresses({ walletId }: { walletId: string }) {
  const { app, toast } = useApp();
  const list = useData(() => app.depositAddresses(walletId));
  const [draft, setDraft] = useState("");
  return (
    <div>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{tr("Adresses de dépôt ")}<span className="faint" style={{ fontWeight: 400 }}>{tr("(facultatif)")}</span></div>
      <p className="faint" style={{ fontSize: 12, margin: "0 0 6px" }}>{tr("Facultatif. Si une adresse de dépôt de l'exchange est stable, colle-la ici : tout envoi vers elle sera rattaché à ce compte. Sinon, rien à faire : Orbit te demande, pour chaque envoi récent vers une adresse inconnue, s'il est parti vers ce compte.")}</p>
      {(list.data ?? []).map((a) => (
        <div key={a} className="btn-row" style={{ gap: 8, fontSize: 13 }}>
          <span className="mono">{a.slice(0, 14)}…{a.slice(-8)}</span>
          <button className="link-btn" style={{ fontSize: 12 }} onClick={async () => { await app.removeDepositAddress(walletId, a); list.reload(); toast(tr("Adresse retirée")); }}>{tr("retirer")}</button>
        </div>
      ))}
      <div className="btn-row" style={{ gap: 8, marginTop: 6 }}>
        <input className="input mono" style={{ flex: 1, minWidth: 220, padding: "5px 8px" }} placeholder={tr("adresse de dépôt (cosmos1…, 0x…)")} value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} />
        <button className="btn btn-sm" onClick={async () => { try { await app.addDepositAddress(walletId, draft); setDraft(""); list.reload(); toast(tr("Adresse enregistrée : les envois vers elle sont rattachés à ce compte")); } catch (e) { toast((e as Error).message, true); } }}>{tr("Ajouter")}</button>
      </div>
    </div>
  );
}

/** Une opération sur le compte, en une saisie : « j'ai donné… j'ai reçu… ». */
export function AccountOperation({ walletId: fixedWallet, onClose, onDetailed }: { walletId?: string; onClose: () => void; onDetailed?: () => void }) {
  const { app, toast } = useApp();
  const wallets = useData(() => app.repos.wallets.all());
  const today = new Date().toISOString().slice(0, 16);
  const [mode, setMode] = useState<"trade" | "transfer">("trade");
  const [when, setWhen] = useState(today);
  const [gq, setGq] = useState(""); const [ga, setGa] = useState("EUR");
  const [rq, setRq] = useState(""); const [ra, setRa] = useState("");
  const [fq, setFq] = useState(""); const [fa, setFa] = useState("");
  const [dir, setDir] = useState<"in" | "out">("in");
  const [other, setOther] = useState("");
  const [tq, setTq] = useState(""); const [ta, setTa] = useState("");
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState("");
  const walletId = fixedWallet || chosen || (wallets.data ?? []).find((w) => !w.archived)?.id || "";
  const others = (wallets.data ?? []).filter((w) => w.id !== walletId && !w.archived);
  const otherId = other || others[0]?.id || "";
  async function save() {
    setBusy(true);
    try {
      const timestamp = new Date(when).toISOString();
      if (mode === "trade") await app.addAccountOperation({ walletId, timestamp, given: { quantity: gq, asset: ga }, received: { quantity: rq, asset: ra }, fee: fq ? { quantity: fq, asset: fa || ga } : null });
      else await app.addAccountTransfer({ accountId: walletId, otherWalletId: otherId, direction: dir, quantity: tq, asset: ta, timestamp });
      toast(mode === "trade" ? tr("Opération ajoutée") : tr("Transfert ajouté : les tokens restent à toi"));
      onClose();
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  }
  const pair = (label: string, q: string, setQ: (v: string) => void, a: string, setA: (v: string) => void, ph: string, fiat = true) => (
    <div className="field full"><span>{tr(label)}</span>
      <div className="btn-row" style={{ gap: 8, flexWrap: "nowrap", alignItems: "flex-start" }}>
        <input className="input" style={{ flex: 2 }} inputMode="decimal" placeholder={tr("quantité")} aria-label={tr("{0} : quantité", label)} value={q} onChange={(e) => setQ(e.target.value)} />
        <div style={{ flex: 1.3, minWidth: 0 }}><TokenPicker value={a} onChange={setA} fiat={fiat} placeholder={ph} label={tr("{0} : token", label)} /></div>
      </div>
    </div>
  );
  return (
    <Modal title={tr("Ajouter une opération")} onClose={onClose} foot={<><button className="btn" onClick={onClose}>{tr("Annuler")}</button><button className="btn btn-primary" disabled={busy} onClick={save}>{tr("Ajouter")}</button></>}>
      <div className="seg" role="tablist" style={{ marginBottom: 12 }}>
        <button role="tab" aria-selected={mode === "trade"} className={mode === "trade" ? "on" : ""} onClick={() => setMode("trade")}>{tr("Achat, vente, échange")}</button>
        <button role="tab" aria-selected={mode === "transfer"} className={mode === "transfer" ? "on" : ""} onClick={() => setMode("transfer")}>{tr("Transfert")}</button>
      </div>
      <div className="form-grid">
        {!fixedWallet && (
          <label className="field full"><span>{tr("Wallet ou compte")}</span>
            <select className="input" value={walletId} onChange={(e) => setChosen(e.target.value)}>
              {(wallets.data ?? []).filter((w) => !w.archived).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
        )}
        <label className="field full"><span>{tr("Date")}</span><input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        {mode === "trade" ? (
          <>
            {pair(tr("J'ai donné"), gq, setGq, ga, setGa, tr("Choisir…"))}
            {pair(tr("J'ai reçu"), rq, setRq, ra, setRa, tr("Choisir…"))}
            {pair(tr("Frais (facultatif)"), fq, setFq, fa, setFa, tr("Token des frais"))}
          </>
        ) : (
          <>
            <label className="field full"><span>{tr("Sens")}</span>
              <select className="input" value={dir} onChange={(e) => setDir(e.target.value as "in" | "out")}>
                <option value="in">{tr("Envoyé VERS ce compte, depuis…")}</option>
                <option value="out">{tr("Envoyé DEPUIS ce compte, vers…")}</option>
              </select>
            </label>
            <label className="field full"><span>{dir === "in" ? tr("Depuis le wallet") : tr("Vers le wallet")}</span>
              <select className="input" value={otherId} onChange={(e) => setOther(e.target.value)}>
                {others.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
            {pair(tr("Quantité arrivée"), tq, setTq, ta, setTa, tr("Choisir…"), false)}
          </>
        )}
      </div>
      <p className="faint" style={{ fontSize: 12, marginBottom: 0 }}>{mode === "trade"
        ? tr("Euros donnés : un achat. Euros reçus : une vente. Un token contre un autre : un échange, le token reçu reprend le coût du token donné. Saisis les quantités réellement débitées et créditées.")
        : tr("Un transfert entre tes comptes n'est ni une vente ni un achat : les tokens restent à toi, avec leur prix de revient. Saisis la quantité réellement arrivée (après frais de réseau).")}</p>
      {onDetailed && <p className="faint" style={{ fontSize: 12, marginBottom: 0 }}>{tr("Autre chose (reward, airdrop, frais seuls…) : ")}<button className="link-btn" onClick={onDetailed}>{tr("formulaire détaillé")}</button></p>}
    </Modal>
  );
}

/** Description en clair d'une saisie manuelle (vue depuis `walletId` si fourni). */
export function describeManual(t: Transaction, name: (id: string | null | undefined) => string, currency: string, walletId?: string): string {
  const q = (x: string | null | undefined, a: string | null | undefined) => `${qty(Dec.from(x ?? "0"))} ${(a ?? "").toUpperCase()}`;
  if (t.type === "INTERNAL_TRANSFER") return walletId && t.counterWalletId === walletId ? tr("Reçu {0} depuis {1}", q(t.quantity, t.asset), name(t.walletId)) : tr("Envoyé {0} de {1} vers {2}", q(t.quantity, t.asset), name(t.walletId), name(t.counterWalletId));
  if (t.type === "BUY") return t.fiatValue ? tr("Acheté {0} pour {1}", q(t.quantity, t.asset), money(Dec.from(t.fiatValue), currency)) : tr("Acheté {0}", q(t.quantity, t.asset));
  if (t.type === "SELL") return t.fiatValue ? tr("Vendu {0} pour {1}", q(t.quantity, t.asset), money(Dec.from(t.fiatValue), currency)) : tr("Vendu {0}", q(t.quantity, t.asset));
  if (t.type === "SWAP") return tr("Échangé {0} contre {1}", q(t.quantity, t.asset), q(t.counterQuantity, t.counterAsset));
  return `${TYPE_LABELS[t.type] ?? t.type} : ${q(t.quantity, t.asset)}`;
}

/** Opérations saisies à la main sur ce compte : un clic pour modifier ou supprimer. */
function ManualOperations({ walletId }: { walletId: string }) {
  const { app, currency } = useApp();
  const ops = useData(() => app.manualOperations(walletId), [walletId]);
  const wallets = useData(() => app.repos.wallets.all());
  const [editing, setEditing] = useState<Transaction | null>(null);
  const name = (id: string | null | undefined) => (wallets.data ?? []).find((w) => w.id === id)?.name ?? "?";
  const list = ops.data ?? [];
  if (!list.length) return null;
  const label = (t: Transaction) => describeManual(t, name, currency, walletId);
  return (
    <div>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{tr("Opérations saisies")}</div>
      {list.map((t) => (
        <div key={t.id} className="manual-op" style={{ cursor: "default", alignItems: "center" }}>
          <span className="faint">{new Date(t.timestamp).toLocaleDateString(locale())}</span>
          <span>{label(t)}</span>
          <span className="btn-row" style={{ gap: 4, marginLeft: "auto" }}>
            <button className="btn btn-sm" onClick={() => setEditing(t)}>{tr("Modifier")}</button>
            <button className="btn btn-sm btn-ghost btn-danger" onClick={async () => { if (!confirm(tr("Supprimer « {0} » ?", label(t)))) return; await app.deleteTransaction(t.id); ops.reload(); }}>{tr("Supprimer")}</button>
          </span>
        </div>
      ))}
      {editing && <TxForm initial={editing} wallets={wallets.data ?? []} onClose={() => { setEditing(null); ops.reload(); }} />}
    </div>
  );
}
