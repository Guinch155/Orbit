// Lecture anonyme : réglages publics des tokens Moonkitt (frais, stock). Aucun compte affiché.
const O = process.env.ORBIT; const { MOONKITT_FACTORIES, moonkittTokens } = await import(`${O}/src/blockchain/cosmos/lst.ts`), { CosmwasmVaultClient } = await import(`${O}/src/blockchain/cosmos/vaults.ts`), { COSMOS_CHAINS } = await import(`${O}/src/blockchain/cosmos/chains.ts`);
const cl = new CosmwasmVaultClient(fetch as never, COSMOS_CHAINS.cosmoshub.restEndpoints), hide = (x: unknown) => JSON.stringify(x)?.replace(/cosmos(valoper)?1[0-9a-z]{38,}/g, "‹adresse›").slice(0, 1600);
const F = MOONKITT_FACTORIES[0]!; for (const q of ["config", "fees", "params", "state"]) { const r = await cl.smart(F, { [q]: {} }); console.log("#### usine", q, hide(r.ok ? r.data : r.error)); }
for (const t of await moonkittTokens((c: string, m: unknown) => cl.smart(c, m), F)) { const n = t.denom.split("/")[2]; console.log("####", n);
  for (const q of ["config", "rate", "fees", "state"]) { const r = await cl.smart(t.token, { [q]: {} }); if (r.ok || (n === "ggatom" && q === "fees")) console.log("#### token", q, hide(r.ok ? r.data : r.error)); }
  if (t.econ) { const r = await cl.smart(t.econ, { economics: {} }); console.log("#### econ", hide(r.ok ? r.data : r.error)); } }
process.exit(0);
