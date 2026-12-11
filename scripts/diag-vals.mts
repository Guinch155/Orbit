const ep = "https://cosmos-rest.publicnode.com";
for (const v of (process.argv[2] ?? "").split(",")) {
  const j = await fetch(`${ep}/cosmos/staking/v1beta1/validators/${v}`).then((r) => r.json()).catch(() => null) as { validator?: { description?: Record<string, string>; status?: string; jailed?: boolean } } | null;
  console.log("VAL", v, JSON.stringify(j?.validator?.description), j?.validator?.status, j?.validator?.jailed);
}
