// Lecture anonyme : anciens taux publics avec le code d'Orbit. Aucun compte.
const O = process.env.ORBIT; const { MOONKITT_FACTORIES, moonkittTokens, KNOWN_LST_CONTRACTS } = await import(`${O}/src/blockchain/cosmos/lst.ts`), { CosmwasmVaultClient } = await import(`${O}/src/blockchain/cosmos/vaults.ts`), { COSMOS_CHAINS } = await import(`${O}/src/blockchain/cosmos/chains.ts`), { pastRates } = await import(`${O}/src/blockchain/cosmos/lst-history.ts`);
const cl = new CosmwasmVaultClient(fetch as never, COSMOS_CHAINS.cosmoshub.restEndpoints); const toks = [...await moonkittTokens((c: string, m: unknown) => cl.smart(c, m), MOONKITT_FACTORIES[0]!), ...KNOWN_LST_CONTRACTS];
for (const t of toks) { const q = await cl.quote(t.denom.split("/")[1], t.denom, 1000000n), name = t.denom.split("/")[2]; if (!q) { console.log("####", name, "illisible", cl.lastDiagnostic.slice(0, 150)); continue; }
  const now = Number(q.assetsBase) / 1e6, t0 = Date.now(); let n = 0; const r = await pastRates(((u: string, i: unknown) => { n++; return fetch(u, i as never); }) as never, q.contract, /^([a-z_]+) \(/.exec(q.method)![1], Date.now());
  const p = r.points[0], days = p ? (Date.now() - Date.parse(p[0])) / 864e5 : 0, a = p ? ((now / (Number(p[1]) / 1e18)) ** (365 / days) - 1) * 100 : 0;
  console.log("####", name, q.method, "taux", now, "points", r.points.length, "fini", r.done, "jours", days.toFixed(2), "par an %", a.toFixed(1), "demandes", n, "ms", Date.now() - t0, r.points.map((x: any) => (Number(x[1]) / 1e18).toFixed(6)).join(" ")); }
process.exit(0);
