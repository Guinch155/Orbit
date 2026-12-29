// Lecture anonyme : logos publics Moonkitt avec le code d'Orbit. Aucune adresse affichée.
const O = process.env.ORBIT; const { CosmwasmVaultClient } = await import(`${O}/src/blockchain/cosmos/vaults.ts`), { MOONKITT_FACTORIES, moonkittTokens, lstOfDenom } = await import(`${O}/src/blockchain/cosmos/lst.ts`), { moonkittLogos } = await import(`${O}/src/services/lst-logo.ts`), { COSMOS_CHAINS } = await import(`${O}/src/blockchain/cosmos/chains.ts`);
const cl = new CosmwasmVaultClient(fetch as never, COSMOS_CHAINS.cosmoshub!.restEndpoints); const t = await moonkittTokens((c: string, m: unknown) => cl.smart(c, m), MOONKITT_FACTORIES[0]!); const l = await moonkittLogos((u: string) => fetch(u), t.map((x: any) => x.token));
for (const x of t) { const u = l?.get(x.token), r = u ? await fetch(u) : null; console.log("####", lstOfDenom(x.denom)?.symbol, u ? `${r!.status} ${r!.headers.get("content-type")}` : "aucun logo"); }
process.exit(0);
