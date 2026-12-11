// Diagnostic REStake : autorisations (authz) données par une adresse, lues sur plusieurs nœuds.
const addrs = (process.argv[2] ?? "").split(",");
const eps = ["https://rest.cosmos.directory/cosmoshub", "https://cosmos-rest.publicnode.com", "https://api-cosmoshub-ia.cosmosia.notional.ventures", "https://cosmoshub-api.lavenderfive.com", "https://lcd-cosmoshub.blockapsis.com"];
for (const a of addrs) for (const ep of eps) {
  try {
    const r = await fetch(`${ep}/cosmos/authz/v1beta1/grants/granter/${a}?pagination.limit=200`);
    const t = await r.text();
    if (!r.ok) { console.log(a.slice(0, 12), ep, r.status); continue; }
    const j = JSON.parse(t) as { grants?: { grantee: string; expiration: string | null; authorization: Record<string, unknown> }[] };
    console.log(a.slice(0, 12), ep, "grants:", j.grants?.length);
    for (const g of j.grants ?? []) console.log("   ", g.grantee, g.expiration, JSON.stringify(g.authorization).slice(0, 160));
  } catch (e) { console.log(a.slice(0, 12), ep, "ERR", (e as Error).message); }
}
