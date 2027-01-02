// Pastille des prix : jamais coupée ni collée au logo, à toutes les largeurs de téléphone, en français et en anglais.
import { chromium } from "playwright";
const b = await chromium.launch(); let ok = true;
for (const locale of ["fr-FR", "en-US"]) for (const width of [320, 360, 393, 411, 430, 480, 540, 760]) {
  const c = await b.newContext({ locale, viewport: { width, height: 850 } }); await c.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const p = await c.newPage(); await p.goto(new URL("../../dist-single/Orbit.html", import.meta.url).href); await p.waitForTimeout(1200);
  await p.evaluate(async () => { const a = window.__portfoliox.app; for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await a.setSetting(k, v);
    await a.addTransaction({ type: "BUY", asset: "atom", quantity: "5", currency: "EUR", timestamp: "2026-01-05T10:00:00Z", walletId: (await a.addWallet({ name: "Exemple", network: "manual", address: "" })).id, fiatValue: "10" });
    await a.repos.prices.save([{ asset_id: "atom", currency: "EUR", timestamp: new Date(Date.now() - 47 * 60000).toISOString(), price: "4", source: "test" }]); await window.__portfoliox.flush?.(); });
  await p.reload(); await p.waitForTimeout(1800);
  const r = await p.evaluate(() => { const d = document.querySelector(".price-dot"), l = d.querySelector(".lbl"), x = d.getBoundingClientRect(), g = document.querySelector(".sidebar .brand").getBoundingClientRect(), h = l.offsetWidth === 0; return { h, cut: !h && (l.scrollWidth > l.clientWidth + 1 || l.getClientRects().length > 1 || d.scrollWidth > d.clientWidth + 1), logo: g.right <= x.left + 1, screen: x.right <= innerWidth, text: l.textContent }; });
  const good = !r.cut && r.logo && r.screen; if (!good) ok = false; console.log(good ? "✓" : "✗", locale, width, JSON.stringify(r)); await c.close();
}
await b.close(); process.exit(ok ? 0 : 1);
