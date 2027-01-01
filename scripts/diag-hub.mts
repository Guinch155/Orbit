// Lecture anonyme : ce qu'il faut pour un vote par petit envoi (détenteurs d'un token, envois reçus avec mémo). Compte au hasard, jamais affiché.
const O = process.env.ORBIT; const { MOONKITT_FACTORIES, moonkittTokens } = await import(`${O}/src/blockchain/cosmos/lst.ts`), { CosmwasmVaultClient } = await import(`${O}/src/blockchain/cosmos/vaults.ts`), { COSMOS_CHAINS } = await import(`${O}/src/blockchain/cosmos/chains.ts`);
const EP: string[] = [...new Set([...COSMOS_CHAINS.cosmoshub.restEndpoints, "https://api.cosmoshub-4-archive.citizenweb3.com", "https://cosmos-rest.publicnode.com", "https://rest.cosmos.directory/cosmoshub"])];
const hide = (x: string) => x.replace(/cosmos(valoper)?1[0-9a-z]{38,}/g, "‹adresse›").slice(0, 150), T0 = Date.now();
const get = async (u: string) => { const t = Date.now(); try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }), b = await r.text(); let j: any = null; try { j = JSON.parse(b); } catch {} return { ok: r.ok, s: r.status, j, b, ms: Date.now() - t }; } catch (e) { return { ok: false, s: 0, j: null, b: String(e), ms: Date.now() - t }; } };
const log = (...a: unknown[]) => console.log(`[${Math.round((Date.now() - T0) / 1000)} s]`, ...a);
const cl = new CosmwasmVaultClient(fetch as never, COSMOS_CHAINS.cosmoshub.restEndpoints); const toks = await moonkittTokens((c: string, m: unknown) => cl.smart(c, m), MOONKITT_FACTORIES[0]!), gg = toks.find((t: any) => t.denom.endsWith("/ggatom"))!;
log("tokens", toks.length, "ggatom trouvé", !!gg);
for (const e of EP) { const h = new URL(e).host;
  const a = await get(`${e}/cosmos/bank/v1beta1/denom_owners_by_query?denom=${encodeURIComponent(gg.denom)}&pagination.limit=200`), c = await get(`${e}/cosmos/bank/v1beta1/denom_owners/${encodeURIComponent(gg.denom)}?pagination.limit=200`);
  for (const [n, r] of [["by_query", a], ["chemin", c]] as const) { const o = r.j?.denom_owners; log(h, "détenteurs", n, r.s, r.ms + " ms", o ? `n=${o.length} suite=${!!r.j.pagination?.next_key} total=${(o.reduce((s: number, x: any) => s + Number(x.balance.amount), 0) / 1e6).toFixed(2)}` : hide(r.b)); } }
// compte au hasard qui vient de recevoir un envoi
let who = "", tip = 0; for (const e of EP) { const l = await get(`${e}/cosmos/base/tendermint/v1beta1/blocks/latest`); tip = Number(l.j?.block?.header?.height ?? 0); if (!tip) continue;
  for (let k = 0; k < 40 && !who; k++) { const r = await get(`${e}/cosmos/tx/v1beta1/txs/block/${tip - 1 - k}`); for (const t of r.j?.txs ?? []) for (const m of t.body?.messages ?? []) if (m["@type"] === "/cosmos.bank.v1beta1.MsgSend" && m.amount?.[0]?.denom === "uatom") who ||= m.to_address; } if (who) break; }
log("bloc", tip > 0, "compte trouvé", !!who);
for (const e of EP) { const h = new URL(e).host; for (const span of [5_000, 10_000, 100_000, 220_000]) { const q = `transfer.recipient='${who}' AND tx.height>=${tip - span}`, r = await get(`${e}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(q)}&order_by=2&limit=50&page=1`);
  const tx = r.j?.txs, rs = r.j?.tx_responses; log(h, "reçus sur", span, r.s, r.ms + " ms", tx ? `n=${tx.length} total=${r.j.total ?? "?"} mémo lisible=${tx.every((t: any) => typeof t.body?.memo === "string")} date=${!!rs?.[0]?.timestamp} échecs signalés=${typeof rs?.[0]?.code === "number"}` : hide(r.b)); } }
process.exit(0);
