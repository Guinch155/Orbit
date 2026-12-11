import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { HyperliquidConnector } from "../src/blockchain/hyperliquid/connector";
import { isPerpPnl, perpPlatform } from "../src/services/app";
import { Dec } from "../src/core/index";

const ME = "0x212b6fdfb216e7b5563f1b0ec224e0c5a248be8d";
const t = (iso: string) => Date.parse(iso);
const api = async (_url: string, init?: RequestInit) => {
  const b = JSON.parse(String(init?.body ?? "{}"));
  const j = (o: unknown) => new Response(JSON.stringify(o));
  if (b.type === "clearinghouseState") return j({ marginSummary: { accountValue: "812.40" } });
  if (b.type === "userFillsByTime") return j(b.startTime > 0 ? [] : [
    { time: t("2026-03-02T10:00:00Z"), coin: "BTC", closedPnl: "-120.5", fee: "3.2", feeToken: "USDC" },
    { time: t("2026-03-02T15:00:00Z"), coin: "ETH", closedPnl: "20", fee: "1.1", feeToken: "USDC" },
    { time: t("2026-03-05T09:00:00Z"), coin: "ATOM", closedPnl: "300", fee: "2", feeToken: "USDC" },
  ]);
  if (b.type === "userFunding") return j(b.startTime > 0 ? [] : [{ time: t("2026-03-05T12:00:00Z"), delta: { type: "funding", usdc: "-4.5" } }]);
  if (b.type === "userNonFundingLedgerUpdates") return j(b.startTime > 0 ? [] : [
    { time: t("2026-03-01T08:00:00Z"), hash: "0xdep", delta: { type: "deposit", usdc: "1000" } },
    { time: t("2026-04-01T08:00:00Z"), hash: "0xwd", delta: { type: "withdraw", usdc: "380" } },
  ]);
  return new Response("", { status: 400 });
};

describe("Hyperliquid (contrats perpétuels)", () => {
  test("résultat jour par jour (positions − frais + financement), dépôts et retraits, valeur du compte", async () => {
    const r = await new HyperliquidConnector(api as never).sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map(), currency: "EUR" });
    assert.equal(Dec.from(r.balances[0]!.liquid).toFixed(2), "812.40");
    const pnl = r.transactions.filter(isPerpPnl);
    const d1 = pnl.find((x) => x.timestamp.startsWith("2026-03-02"))!;
    assert.equal(d1.type, "SELL", "perte le 2 mars");
    assert.equal(Dec.from(d1.quantity).toFixed(2), (120.5 + 3.2 - 20 + 1.1).toFixed(2));
    const d2 = pnl.find((x) => x.timestamp.startsWith("2026-03-05"))!;
    assert.equal(d2.type, "TRANSFER_IN", "gain le 5 mars");
    assert.equal(Dec.from(d2.quantity).toFixed(2), (300 - 2 - 4.5).toFixed(2));
    assert.equal(perpPlatform(d2), "Hyperliquid");
    assert.ok(r.transactions.some((x) => x.type === "TRANSFER_IN" && x.notes === "Dépôt sur Hyperliquid" && x.quantity === "1000"));
    assert.ok(r.transactions.some((x) => x.type === "TRANSFER_OUT" && x.quantity === "380"));
  });
});
