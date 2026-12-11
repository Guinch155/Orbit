import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";

test("échange ATOM → stETH dont l'arrivée contient aussi un reste d'USDC : l'échange vise le stETH", async () => {
  const app = new PortfolioApp({ repos: createMemoryRepositories(), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
  const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
  const eth = await app.addWallet({ name: "ETH keplr", network: "ethereum", address: "0xD8B12b5E1407Bac1c81A6ACCB58B440b4721C18b" });
  const H = "991EB29FC70E770A3F0735130F1606ADFFE6590DC042DD321F60DF0DE71BDB82", R = "0x30FCD0BB9F0056552FB7E882FA3CB3E6A1359D01FC4A0A3441392998FA0B16CB";
  const base = { currency: "EUR" as const, status: "OK" as const };
  await app.repos.transactions.insertMany([
    { ...base, id: "o", walletId: hub.id, timestamp: "2026-12-02T21:21:03Z", source: "sync:cosmoshub", type: "TRANSFER_OUT", asset: "atom", quantity: "7", txHash: H },
    { ...base, id: "s", walletId: eth.id, timestamp: "2026-12-02T21:23:00Z", source: "sync:ethereum", type: "TRANSFER_IN", asset: "steth", quantity: "0.004412638255644191", txHash: R },
    { ...base, id: "zu", walletId: eth.id, timestamp: "2026-12-02T21:23:00Z", source: "sync:ethereum", type: "TRANSFER_IN", asset: "erc20:usdc:06eb48", quantity: "0.000526", txHash: R },
  ] as never);
  await app.repos.settings.set(`skip_route:${H}`, JSON.stringify({ v: 2, receiveTxHashes: ["5229A61A", R], destChainId: "1", destDenom: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", state: "success", release: { chainId: "1", denom: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", amount: "4412638255644191" }, releaseTo: "0xD8B12b5E1407Bac1c81A6ACCB58B440b4721C18b", releaseNetwork: "ethereum", releaseDecimals: 18, releaseSymbol: "STETH" }));
  await (app as unknown as { rebuildReconciliation(): Promise<void> }).rebuildReconciliation();
  const all = await app.activeTransactions();
  const o = all.find((t) => t.id === "o")!;
  assert.equal(o.type, "SWAP"); assert.equal(o.counterAsset, "steth"); assert.equal(o.counterQuantity, "0.004412638255644191"); assert.equal(o.counterWalletId, eth.id);
  assert.ok(!all.some((t) => t.id === "s"), "la réception du stETH fait partie de l'échange");
  const u = all.find((t) => t.id === "zu")!;
  assert.equal(u.type, "TRANSFER_IN"); assert.match(u.notes ?? "", /\[reste-échange\]/);
});

test("même échange sans hash d'arrivée dans le trajet : le reste est quand même marqué", async () => {
  const app = new PortfolioApp({ repos: createMemoryRepositories(), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
  const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
  const eth = await app.addWallet({ name: "ETH keplr", network: "ethereum", address: "0xD8B12b5E1407Bac1c81A6ACCB58B440b4721C18b" });
  const H = "991EB29FC70E770A3F0735130F1606ADFFE6590DC042DD321F60DF0DE71BDB82", R = "0x30fcd0bb9f0056552fb7e882fa3cb3e6a1359d01fc4a0a3441392998fa0b16cb";
  const base = { currency: "EUR" as const, status: "OK" as const };
  await app.repos.transactions.insertMany([
    { ...base, id: "o", walletId: hub.id, timestamp: "2026-12-02T21:21:03Z", source: "sync:cosmoshub", type: "TRANSFER_OUT", asset: "atom", quantity: "7", txHash: H },
    { ...base, id: "s", walletId: eth.id, timestamp: "2026-12-02T21:23:00Z", source: "sync:ethereum", type: "TRANSFER_IN", asset: "steth", quantity: "0.004412638255644191", txHash: R },
    { ...base, id: "zu", walletId: eth.id, timestamp: "2026-12-02T21:23:00Z", source: "sync:ethereum", type: "TRANSFER_IN", asset: "erc20:usdc:06eb48", quantity: "0.000526", txHash: R },
  ] as never);
  await app.repos.settings.set(`skip_route:${H}`, JSON.stringify({ v: 2, receiveTxHashes: ["5229A61A"], destChainId: "1", destDenom: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", state: "success", release: { chainId: "1", denom: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", amount: "4412638255644191" }, releaseTo: "0xD8B12b5E1407Bac1c81A6ACCB58B440b4721C18b", releaseNetwork: "ethereum", releaseDecimals: 18, releaseSymbol: "STETH" }));
  await (app as unknown as { rebuildReconciliation(): Promise<void> }).rebuildReconciliation();
  const all = await app.activeTransactions();
  assert.equal(all.find((t) => t.id === "o")!.counterAsset, "steth");
  assert.match(all.find((t) => t.id === "zu")!.notes ?? "", /\[reste-échange\]/);
});
