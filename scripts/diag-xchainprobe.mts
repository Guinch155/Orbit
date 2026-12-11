// Diagnostic : protocoles d'échange entre chaînes — un échange récent réel de chacun (pris dans
// leurs propres listes), puis la réponse de leur API publique de suivi par numéro de transaction.
const T = async (u: string, init?: RequestInit) => {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 15000);
  try { const r = await fetch(u, { ...init, signal: c.signal }); const txt = await r.text(); let j: unknown = null; try { j = JSON.parse(txt); } catch { j = txt.slice(0, 300); } return { s: r.status, j }; }
  catch (e) { return { s: 0, j: String(e).slice(0, 120) }; } finally { clearTimeout(t); }
};
const show = (label: string, x: { s: number; j: unknown }, n = 2500) => console.log(`--- ${label} [${x.s}]\n${JSON.stringify(x.j).slice(0, n)}`);
const J = (x: { j: unknown }) => x.j as any;

// Mayan : liste → suivi d'un échange terminé
const ml = await T(`https://explorer-api.mayan.finance/v3/swaps?limit=20`);
const done = (J(ml)?.data ?? []).find((d: any) => d.clientStatus === "COMPLETED") ?? J(ml)?.data?.[0];
if (done) show(`MAYAN trx ${done.sourceTxHash}`, await T(`https://explorer-api.mayan.finance/v3/swap/trx/${done.sourceTxHash}`), 3500);

// LI.FI : transferts récents (analytics publics)
for (const u of ["https://li.quest/v2/analytics/transfers?integrator=jumper.exchange&limit=2", "https://li.quest/v1/analytics/transfers?integrator=jumper.exchange&status=DONE"]) {
  const r = await T(u); show(`LIFI liste ${u}`, r, 800);
  const h = JSON.stringify(r.j).match(/"txHash":"(0x[0-9a-f]{64})"/)?.[1];
  if (h) { show(`LIFI status ${h}`, await T(`https://li.quest/v1/status?txHash=${h}`), 3500); break; }
}
// deBridge : liste publique des ordres
for (const [u, body] of [["https://stats-api.dln.trade/api/Orders/filteredList", { skip: 0, take: 2, orderStates: ["Fulfilled", "SentUnlock", "ClaimedUnlock"] }], ["https://dln-api.debridge.finance/api/Orders/filteredList", { skip: 0, take: 2 }]] as const) {
  const r = await T(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); show(`DEBRIDGE liste ${u}`, r, 1500);
  const h = JSON.stringify(r.j).match(/"(?:creationTransactionHash|transactionHash|txHash)":\{?"?(?:stringValue"?:"?)?(0x[0-9a-f]{64})/i)?.[1];
  if (h) { show(`DEBRIDGE ordre ${h}`, await T(`https://dln-api.debridge.finance/api/Orders/creationTxHash/${h}`), 3500); break; }
}
// Across : dépôts récents
for (const u of ["https://app.across.to/api/deposits?limit=2", "https://indexer.api.across.to/deposits?limit=2"]) {
  const r = await T(u); show(`ACROSS liste ${u}`, r, 1500);
  const d = (Array.isArray(r.j) ? r.j : J(r)?.deposits ?? J(r)?.data ?? [])[0];
  if (d?.depositTxHash) { show(`ACROSS statut`, await T(`https://app.across.to/api/deposit/status?originChainId=${d.originChainId}&depositTxHash=${d.depositTxHash}`), 2500); break; }
}
// THORChain : plusieurs Midgard publics
for (const m of ["https://midgard.thorchain.network", "https://midgard.thorswap.net", "https://midgard.ninerealms.com", "https://midgard.liquify.com"]) {
  const r = await T(`${m}/v2/actions?type=swap&limit=1`); show(`THORCHAIN ${m}`, r, 2500);
  const id = J(r)?.actions?.[0]?.in?.[0]?.txID;
  if (id) { show(`THORCHAIN txid ${id}`, await T(`${m}/v2/actions?txid=${id}`), 600); break; }
}
// Wormhole : une opération terminée, puis recherche par hash de départ
const wl = await T(`https://api.wormholescan.io/api/v1/operations?page=0&pageSize=5&sortOrder=DESC`);
const op = (J(wl)?.operations ?? []).find((o: any) => o.targetChain?.transaction?.txHash) ?? J(wl)?.operations?.[0];
if (op) {
  console.log("--- WORMHOLE champs", JSON.stringify({ sourceChain: op.sourceChain, targetChain: op.targetChain, standardized: op.content?.standarizedProperties ?? op.content?.standardizedProperties, data: op.data }).slice(0, 2500));
  const h = op.sourceChain?.transaction?.txHash;
  if (h) show(`WORMHOLE par hash ${h}`, await T(`https://api.wormholescan.io/api/v1/operations?txHash=${h}`), 400);
}
// Chainflip : structure d'un échange (champs disponibles)
show("CHAINFLIP schéma", await T(`https://explorer-service-processor.chainflip.io/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ __type(name: \"SwapRequest\") { fields { name } } }" }) }), 2500);
// Relay : routes publiques
for (const u of ["https://api.relay.link/requests?limit=1", "https://api.relay.link/requests/v1?limit=1"]) show(`RELAY ${u}`, await T(u), 1500);
