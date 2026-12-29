// Lecture anonyme : format et poids des logos publics Moonkitt. Aucune adresse de compte affichée.
for (const H of ["https://prelaunch.moonkitt.com", "https://app.moonkitt.com"]) { const p = (await (await fetch(H + "/api/profiles/cosmoshub-4")).json() as any).profiles; console.log("####", H, Object.keys(p).length);
  for (const [a, x] of Object.entries(p) as any) for (const u of [x.logo_url, x.logo_url?.split("?")[0]]) if (u) { const r = await fetch(new URL(u, H)), b = Buffer.from(await r.arrayBuffer()); console.log(x.name, a.slice(-6), r.status, r.headers.get("content-type"), b.length, "corp", r.headers.get("cross-origin-resource-policy"), "cache", r.headers.get("cache-control")); if (/ggat0m$/.test(a) && u.includes("?")) console.log("IMG" + b.toString("base64")); } }
process.exit(0);
