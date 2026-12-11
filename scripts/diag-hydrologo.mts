// Logo officiel de Hydro : contenu des fichiers candidats (base64), pour vérification visuelle.
for (const u of ["https://hydro.cosmos.network/images/logo.svg", "https://hydro.cosmos.network/favicon.ico", "https://raw.githubusercontent.com/cosmos/chain-registry/master/cosmoshub/images/hatom.svg", "https://raw.githubusercontent.com/cosmos/chain-registry/master/cosmoshub/images/hatom.png"]) {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); const b = Buffer.from(await r.arrayBuffer()); console.log(`FICHIER ${u} ${r.status} ${r.headers.get("content-type")} ${b.length}`); console.log("B64 " + b.toString("base64")); } catch (e) { console.log(u, (e as Error).message); }
}
