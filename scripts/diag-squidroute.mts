import { squidRoute } from "../src/blockchain/squid";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
const r = await squidRoute(((u: string, i?: RequestInit) => fetch(u, i)) as never, COSMOS_CHAINS.cosmoshub!.restEndpoints, (p) => Object.values(COSMOS_CHAINS).find((c) => c.prefix === p)?.restEndpoints ?? null, process.argv[2]!, (m) => console.log("LOG", m));
console.log("ROUTE", JSON.stringify(r));
