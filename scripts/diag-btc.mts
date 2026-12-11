// Diagnostic : compte Bitcoin HD (clé publique étendue) lu comme dans l'app. Usage : tsx scripts/diag-btc.mts <xpub>
import { BitcoinConnector } from "../src/blockchain/bitcoin/connector";
import { parseExtendedKey } from "../src/blockchain/bitcoin/xpub";
const key = process.argv[2] ?? "";
try { await parseExtendedKey(key); console.log("clé valide"); } catch (e) { console.log("clé INVALIDE :", (e as Error).message); process.exit(0); }
const c = new BitcoinConnector(((u: string, i?: RequestInit) => fetch(u, i)) as never);
const t0 = Date.now();
const used = await c.discover(key, undefined, (m) => console.log("  ", m));
console.log(`adresses utilisées : ${used.length} (${Math.round((Date.now() - t0) / 1000)} s)`, used.map((a) => a.slice(0, 10) + "…").join(" "));
const r = await c.sync({ walletId: "w", address: key, cursor: null, ownedAddresses: new Map(), currency: "EUR" } as never);
console.log("solde :", r.balances[0]?.liquid, "BTC ; transactions :", r.transactions.length);
for (const t of r.transactions) console.log("  ", t.timestamp.slice(0, 10), t.type.padEnd(14), t.quantity, "frais", t.feeAmount ?? "-");
process.exit(0);
