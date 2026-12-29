// Lecture anonyme : fiches publiques des tokens Moonkitt (logo). Aucune adresse de compte affichée.
const S = "https://prelaunch.moonkitt.com", hide = (x: string) => x.replace(/cosmos1[0-9a-z]{38}(?![0-9a-z])/g, "‹compte›");
const see = async (u: string, n = 3500, h: Record<string, string> = {}) => { try { const r = await fetch(u, { headers: h, signal: AbortSignal.timeout(20000) }); const b = Buffer.from(await r.arrayBuffer()); const ty = r.headers.get("content-type") ?? ""; console.log("####", hide(u), r.status, ty, b.length, "cors:", r.headers.get("access-control-allow-origin"), "corp:", r.headers.get("cross-origin-resource-policy"), "cache:", r.headers.get("cache-control")); if (/json|text|javascript|html/.test(ty)) console.log(hide(b.toString("utf8").slice(0, n))); return /json|text|javascript/.test(ty) ? b.toString("utf8") : null; } catch (e) { console.log("####", u, String(e)); return null; } };
for (const H of [S, "https://app.moonkitt.com", "https://moonkitt.com"]) for (const p of ["/api/profiles/cosmoshub-4", "/api/lsts/cosmoshub-4"]) await see(H + p, 5000, { Origin: "https://tauri.localhost" });
await see(S + "/assets/LsdAvatar-U3sTD1MT.js", 6000);
const mk = await (await fetch(S + "/assets/mkultra-DCOtq-bN.js")).text(); for (const m of mk.matchAll(/api\/(profiles|lsts)\//g)) console.log("#### mkultra", mk.slice(Math.max(0, m.index! - 1200), m.index! + 1600));
await see(S + "/robots.txt");
process.exit(0);
