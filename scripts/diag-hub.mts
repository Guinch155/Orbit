// Lecture anonyme : Orbit reconnaît-il la part du créateur dans les vrais compounds des tokens de staking liquide ? Aucune adresse affichée.
const O = process.env.ORBIT; const { COSMOS_CHAINS } = await import(`${O}/src/blockchain/cosmos/chains.ts`), lst = await import(`${O}/src/blockchain/cosmos/lst.ts`), { parseCosmosTx, decodeEvents } = await import(`${O}/src/blockchain/cosmos/tx-parser.ts`);
const H = COSMOS_CHAINS.cosmoshub, T0 = Date.now(), hide = (x: unknown) => String(x).replace(/cosmos(valoper)?1[0-9a-z]{38,}/g, "‹adr›"), log = (...a: unknown[]) => console.log(`[${Math.round((Date.now() - T0) / 1000)} s]`, ...a.map(hide));
const get = async (path: string) => { for (const e of H.restEndpoints) { try { const r = await fetch(e + path, { signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); } catch {} } return null; };
const smart = async (c: string, q: unknown) => { const r: any = await get(`/cosmwasm/wasm/v1/contract/${c}/smart/${encodeURIComponent(Buffer.from(JSON.stringify(q)).toString("base64"))}`); if (!r) throw new Error("illisible"); return r.data; };
const F = lst.MOONKITT_FACTORIES[0], all = await lst.moonkittTokens(smart, F).catch((e: unknown) => (log("registre", String(e).slice(0, 200)), [])); log("tokens", all.length);
const reg = new Map(all.map((t: any) => [t.denom, t])); let n = 0, ok = 0; const seen: string[] = [];
for (const t of all.slice(0, 30) as any[]) {
  let txs: any[] = []; for (const e of H.restEndpoints) { for (const key of ["query", "events"]) { try { const r = await fetch(`${e}/cosmos/tx/v1beta1/txs?${key}=${encodeURIComponent(`wasm._contract_address='${t.token}'`)}&order_by=2&limit=12&page=1`, { signal: AbortSignal.timeout(20000) }); const j: any = await r.json(); if (j.tx_responses?.length) { txs = j.tx_responses; break; } } catch {} } if (txs.length) break; }
  const sub = t.denom.split("/").pop(); let line = "";
  for (const x of txs) { const ev = decodeEvents(x.events); if (!ev.some((e: any) => e.type === "wasm" && e.attrs.some((a: any) => a.action === "compound"))) continue; n++;
    const mint = ev.filter((e: any) => e.type === "tf_mint").map((e: any) => e.attrs.find((a: any) => a.mint_to_address)?.mint_to_address), fee = ev.flatMap((e: any) => e.type === "wasm" ? e.attrs : []).find((a: any) => a.creator_fee)?.creator_fee;
    const recv = ev.filter((e: any) => e.type === "transfer").flatMap((e: any) => e.attrs).filter((a: any) => a.recipient && String(a.amount).includes(t.denom)).map((a: any) => a.recipient), who = [...new Set([...mint, ...recv])].filter((a: any) => a && a !== t.token && a !== t.econ);
    const res = who.map((me: any) => { const p = parseCosmosTx(x, { walletId: "w", address: me, network: "cosmoshub", ownedAddresses: new Map(), currency: "EUR", moonkitt: reg, toAsset: undefined } as never); return p.transactions.map((q: any) => `${q.type} ${q.asset.split(":").slice(0, 2).join(":")} ${q.quantity} « ${q.notes ?? q.reviewReason ?? ""} »`).join(" + ") || "RIEN"; });
    if (res.some((r: string) => /Part du créateur|Prime/.test(r))) ok++; if (!line) line = `${x.timestamp.slice(0, 10)} creator_fee ${fee} uatom | tf_mint ${mint.length} transfer ${recv.length} destinataires ${who.length} → ${res.join(" || ").slice(0, 260)}`;
    if (who[0] && seen.length < 3) { let found = 0; for (const e of H.restEndpoints) { try { const r = await fetch(`${e}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`transfer.recipient='${who[0]}' AND tx.height>=${x.height} AND tx.height<=${x.height}`)}&limit=5`, { signal: AbortSignal.timeout(20000) }); const j: any = await r.json(); if (j.tx_responses?.some((y: any) => y.txhash === x.txhash)) { found = 1; break; } } catch {} } seen.push(found ? "retrouvé" : "NON retrouvé"); }
  }
  if (line) log(sub, "|", line);
}
log("compounds lus", n, "reconnus", ok, "| recherche par destinataire :", seen.join(", ")); process.exit(0);
