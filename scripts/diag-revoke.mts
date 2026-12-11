// Diagnostic : révocations authz (MsgRevoke) et derniers compounds du robot pour une adresse.
const a = process.argv[2]!;
const ep = "https://cosmos-rest.publicnode.com";
for (const q of [`message.sender='${a}' AND message.action='/cosmos.authz.v1beta1.MsgRevoke'`, `message.sender='${a}' AND message.action='/cosmos.authz.v1beta1.MsgGrant'`, `delegate.delegator='${a}'`]) {
  try {
    const r = await fetch(`${ep}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(q)}&order_by=ORDER_BY_DESC&limit=6&page=1`);
    const t = await r.text();
    console.log("REQ", q, r.status);
    if (!r.ok) { console.log(t.slice(0, 200)); continue; }
    const j = JSON.parse(t) as { tx_responses?: { txhash: string; timestamp: string; code: number; tx: { body: { messages: Record<string, unknown>[] } } }[] };
    for (const x of j.tx_responses ?? []) console.log("  ", x.timestamp, x.code, x.txhash.slice(0, 12), JSON.stringify(x.tx.body.messages).slice(0, 260));
  } catch (e) { console.log("ERR", (e as Error).message); }
}
const d = await fetch(`${ep}/cosmos/staking/v1beta1/delegations/${a}`).then((r) => r.json()).catch(() => null) as { delegation_responses?: { delegation: { validator_address: string }; balance: { amount: string } }[] } | null;
for (const x of d?.delegation_responses ?? []) console.log("DELEG", x.delegation.validator_address, x.balance.amount);
const v = await fetch(`${ep}/cosmos/staking/v1beta1/validators/cosmosvaloper1hkqejlyrj9h8knms9hwvrnp9xhqvjqlseh06vq`).then((r) => r.json()).catch(() => null) as { validator?: { description?: { moniker?: string } } } | null;
console.log("VAL hkqejly", v?.validator?.description?.moniker);
