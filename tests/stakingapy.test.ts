import { test } from "node:test";
import assert from "node:assert/strict";
import { readNetworkApy } from "../src/blockchain/cosmos/staking-apy";

const j = (o: unknown) => new Response(JSON.stringify(o));

test("rendement comme REStake : inflation, part stakée, taxe, vitesse des blocs, commission de mes validateurs, réinvesti chaque jour", async () => {
  const T = Date.parse("2026-11-24T12:00:00Z");
  const fetchFn = async (url: string) => {
    const p = new URL(url).pathname;
    if (p === "/cosmos/mint/v1beta1/inflation") return j({ inflation: "0.100000000000000000" });
    if (p === "/cosmos/staking/v1beta1/pool") return j({ pool: { bonded_tokens: "650", not_bonded_tokens: "10" } });
    if (p === "/cosmos/bank/v1beta1/supply/by_denom") return j({ amount: { denom: "uatom", amount: "1000" } });
    if (p === "/cosmos/distribution/v1beta1/params") return j({ params: { community_tax: "0.020000000000000000" } });
    if (p === "/cosmos/mint/v1beta1/params") return j({ params: { blocks_per_year: "5256000" } }); // 6 s par bloc prévus
    if (p === "/cosmos/base/tendermint/v1beta1/blocks/latest") return j({ block: { header: { height: "20000", time: new Date(T).toISOString() } } });
    if (p === "/cosmos/base/tendermint/v1beta1/blocks/10000") return j({ block: { header: { time: new Date(T - 66000 * 1000).toISOString() } } }); // 6,6 s réels
    if (p.startsWith("/cosmos/staking/v1beta1/delegations/")) return j({ delegation_responses: [{ delegation: { validator_address: "valA" }, balance: { amount: "750" } }, { delegation: { validator_address: "valB" }, balance: { amount: "250" } }] });
    if (p === "/cosmos/staking/v1beta1/validators/valA") return j({ validator: { description: { moniker: "Silk Nodes" }, commission: { commission_rates: { rate: "0.050000000000000000" } } } });
    if (p === "/cosmos/staking/v1beta1/validators/valB") return j({ validator: { description: { moniker: "Autre" }, commission: { commission_rates: { rate: "0.100000000000000000" } } } });
    return new Response("", { status: 404 });
  };
  const r = (await readNetworkApy(fetchFn, ["https://hub.test"], "uatom", ["cosmos1moi"]))!;
  const commission = 0.05 * 0.75 + 0.1 * 0.25;
  const blockFactor = 6 / 6.6;
  const apr = (0.1 * 0.98 / 0.65) * blockFactor * (1 - commission);
  assert.ok(Math.abs(r.commission - commission) < 1e-9);
  assert.ok(Math.abs(r.blockFactor - blockFactor) < 0.002, `vitesse des blocs ${r.blockFactor}`);
  assert.ok(Math.abs(r.apr - apr) < 0.0005, `APR ${r.apr} ≈ ${apr}`);
  assert.ok(Math.abs(r.apy - (Math.pow(1 + apr / 365, 365) - 1)) < 0.0006);
  assert.deepEqual(r.validators.map((v) => v.moniker), ["Silk Nodes", "Autre"]);
});

test("chaîne sans module « mint » standard : pas de rendement inventé", async () => {
  assert.equal(await readNetworkApy(async () => new Response("", { status: 501 }), ["https://x.test"], "uosmo", []), null);
});
