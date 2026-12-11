import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { computePortfolio, Dec, computeHistory, timeWeightedReturn, type Transaction } from "../src/core/index";
import { tx, day, eqDec, prices } from "./helpers";

const pos = (r: ReturnType<typeof computePortfolio>, asset: string) => {
  const p = r.positions.find((x) => x.asset === asset);
  assert.ok(p, `position ${asset} absente`);
  return p!;
};

describe("Decimal", () => {
  test("0.1 + 0.2 = 0.3 exactement", () => {
    eqDec(Dec.from("0.1").add("0.2"), "0.3", undefined, 18);
  });
  test("division arrondie, notation exponentielle", () => {
    assert.equal(Dec.from(20000).div(4300).toFixed(4), "4.6512");
    assert.equal(Dec.from("1e-7").toString(), "0.0000001");
    assert.equal(Dec.from(1.5e21).toString(), "1500000000000000000000");
    assert.equal(Dec.from("-2.5").toFixed(0), "-2");
  });
});

describe("Achats", () => {
  test("100 ATOM @ 5 € → cost basis 500, moyenne 5", () => {
    const r = computePortfolio([tx("BUY", "atom", 100, { priceAtTransaction: "5", timestamp: day(0) })], prices({ atom: 5 }));
    const p = pos(r, "atom");
    eqDec(p.quantity, 100);
    eqDec(p.costBasis, 500);
    eqDec(p.averageCost, 5);
    eqDec(r.summary.netInvested, 500);
  });

  test("100 @ 5 + 100 @ 10 → cost basis 1500, moyenne 7,50", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 100, { priceAtTransaction: "5", timestamp: day(0) }),
        tx("BUY", "atom", 100, { priceAtTransaction: "10", timestamp: day(1) }),
      ],
      prices({ atom: 8 }),
    );
    const p = pos(r, "atom");
    eqDec(p.quantity, 200);
    eqDec(p.costBasis, 1500);
    eqDec(p.averageCost, "7.5");
    eqDec(p.unrealizedPnl, 100);
  });

  test("fiatValue prioritaire sur prix × quantité ; frais fiat intégrés au coût", () => {
    const r = computePortfolio(
      [tx("BUY", "atom", 500, { fiatValue: "2000", priceAtTransaction: "4", feeAsset: "EUR", feeAmount: "10" })],
      prices({ atom: 4 }),
    );
    eqDec(pos(r, "atom").costBasis, 2010);
    eqDec(r.summary.capitalIn, 2010);
    eqDec(pos(r, "atom").averageCost, "4.02");
  });
});

describe("RÈGLE ABSOLUE — staking reward = cost basis 0 €", () => {
  const base = (): Transaction[] => [
    tx("BUY", "atom", 4000, { fiatValue: "20000", timestamp: day(0) }),
    tx("STAKING_REWARD", "atom", 300, { fiatValue: "1200", timestamp: day(30) }),
  ];

  test("4 000 ATOM / 20 000 € + 300 ATOM de staking", () => {
    const r = computePortfolio(base(), prices({ atom: 3.8 }));
    const p = pos(r, "atom");
    eqDec(p.quantity, 4300, "holdings");
    eqDec(p.costBasis, 20000, "cost basis inchangé");
    assert.equal(p.averageCost!.toFixed(5), "4.65116");
    assert.equal(p.averageCost!.toFixed(4), "4.6512");
    eqDec(r.summary.capitalIn, 20000, "capital investi inchangé");
    eqDec(r.summary.netInvested, 20000);
    eqDec(r.summary.staking.totalQuantity, 300);
    eqDec(r.summary.staking.totalValueAtReceipt, 1200, "valeur à réception conservée");
    eqDec(p.currentValue, 4300 * 3.8);
  });

  test("reward : valeur à réception enregistrée, cost basis 0", () => {
    const t = tx("STAKING_REWARD", "atom", 10, { priceAtTransaction: "4" });
    const r = computePortfolio([t], prices({ atom: 3 }));
    const e = r.effects.get(t.id)!;
    eqDec(e.valueAtReceipt, 40);
    eqDec(e.costBasisDelta, 0);
    eqDec(e.investedDelta, 0);
    // Performance depuis réception : 30 − 40 = −10
    eqDec(r.summary.staking.heldCurrentValue, 30);
    eqDec(r.summary.staking.performanceSinceReceipt, -10);
    eqDec(pos(r, "atom").costBasis, 0);
    assert.equal(pos(r, "atom").averageCost?.toFixed(2), "0.00");
  });

  test("décomposition : prix + staking = performance globale, sans double comptage", () => {
    const r = computePortfolio(base(), prices({ atom: 4 }));
    const s = r.summary;
    // Valeur = 4300 × 4 = 17 200 ; P&L total = −2 800
    eqDec(s.totalPnl, -2800);
    eqDec(s.currentValue.sub(s.netInvested), -2800);
    // Staking : 300 × 4 = 1 200 ; prix : 4000 × (4 − 5) = −4 000
    eqDec(s.staking.contribution, 1200);
    eqDec(s.priceContribution, -4000);
    eqDec(s.priceContribution.add(s.staking.contribution!), s.totalPnl.toString());
  });

  test("reward sans prix : quantité ajoutée, application continue", () => {
    const r = computePortfolio([tx("STAKING_REWARD", "atom", 5)], prices({ atom: 4 }));
    eqDec(pos(r, "atom").quantity, 5);
    assert.equal(r.summary.staking.unpricedCount, 1);
    assert.ok(r.warnings.some((w) => w.code === "REWARD_WITHOUT_VALUE"));
  });
});

describe("Ventes", () => {
  test("100 ATOM vendus 500 € avec moyenne 4 € → P&L réalisé +100", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 200, { fiatValue: "800", timestamp: day(0) }),
        tx("SELL", "atom", 100, { fiatValue: "500", timestamp: day(1) }),
      ],
      prices({ atom: 5 }),
    );
    const p = pos(r, "atom");
    eqDec(p.realizedPnl, 100);
    eqDec(p.quantity, 100);
    eqDec(p.costBasis, 400);
    eqDec(p.averageCost, 4, "la vente ne change pas le prix moyen");
    eqDec(r.summary.capitalOut, 500);
    eqDec(r.summary.netInvested, 300);
  });

  test("frais de vente fiat déduits du produit", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 100, { fiatValue: "400", timestamp: day(0) }),
        tx("SELL", "atom", 100, { fiatValue: "500", feeAsset: "EUR", feeAmount: "5", timestamp: day(1) }),
      ],
      prices({ atom: 5 }),
    );
    eqDec(pos(r, "atom").realizedPnl, 95);
  });

  test("vente partielle après staking : la part staking du produit est attribuée au prorata", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 900, { fiatValue: "4500", timestamp: day(0) }),
        tx("STAKING_REWARD", "atom", 100, { fiatValue: "500", timestamp: day(1) }),
        tx("SELL", "atom", 500, { fiatValue: "3000", timestamp: day(2) }),
      ],
      prices({ atom: 6 }),
    );
    const s = r.summary;
    eqDec(s.staking.heldQuantity, 50);
    eqDec(s.staking.realizedProceeds, 300); // 10 % de 3000
    eqDec(s.staking.contribution, 50 * 6 + 300);
    eqDec(s.currentValue.sub(s.netInvested), s.totalPnl.toString());
  });
});

describe("Transferts internes", () => {
  test("Wallet A → Wallet B : capital et P&L inchangés, répartition déplacée", () => {
    const txs = [
      tx("BUY", "atom", 1000, { fiatValue: "5000", walletId: "A", timestamp: day(0) }),
      tx("INTERNAL_TRANSFER", "atom", 400, { walletId: "A", counterWalletId: "B", timestamp: day(1) }),
    ];
    const before = computePortfolio(txs.slice(0, 1), prices({ atom: 6 }));
    const after = computePortfolio(txs, prices({ atom: 6 }));
    eqDec(after.summary.netInvested, before.summary.netInvested.toString());
    eqDec(after.summary.totalPnl, before.summary.totalPnl.toString());
    eqDec(after.summary.realizedPnl, 0);
    const w = Object.fromEntries(pos(after, "atom").byWallet.map((x) => [x.walletId, x.quantity.toString()]));
    assert.deepEqual(w, { A: "600", B: "400" });
  });

  test("frais réseau d'un transfert : consomment des tokens, comptés en frais", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 1000, { fiatValue: "5000", walletId: "A", timestamp: day(0) }),
        tx("INTERNAL_TRANSFER", "atom", 400, {
          walletId: "A",
          counterWalletId: "B",
          feeAsset: "atom",
          feeAmount: "0.01",
          feeKind: "NETWORK",
          timestamp: day(1),
        }),
      ],
      prices({ atom: 5 }),
    );
    const p = pos(r, "atom");
    eqDec(p.quantity, "999.99");
    eqDec(p.feeCost, "0.05");
    eqDec(r.summary.capitalIn, 5000);
    eqDec(r.summary.currentValue.sub(r.summary.netInvested), r.summary.totalPnl.toString());
  });
});

describe("Swaps", () => {
  test("100 ATOM → 380 USDC : aucun apport de capital artificiel", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 1000, { fiatValue: "5000", timestamp: day(0) }),
        tx("SWAP", "atom", 100, { counterAsset: "usdc", counterQuantity: "380", fiatValue: "380", timestamp: day(1) }),
      ],
      prices({ atom: 3.8, usdc: 1 }),
    );
    eqDec(r.summary.capitalIn, 5000, "capital injecté inchangé");
    eqDec(r.summary.netInvested, 5000);
    eqDec(pos(r, "atom").quantity, 900);
    eqDec(pos(r, "usdc").quantity, 380);
    eqDec(pos(r, "usdc").costBasis, 380);
    eqDec(pos(r, "atom").realizedPnl, -120); // 380 − 100 × 5
    eqDec(r.summary.currentValue.sub(r.summary.netInvested), r.summary.totalPnl.toString());
  });

  test("swap sans valeur : report du cost basis, avertissement", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 100, { fiatValue: "500", timestamp: day(0) }),
        tx("SWAP", "atom", 100, { counterAsset: "osmo", counterQuantity: "900", timestamp: day(1) }),
      ],
      prices({ atom: 4, osmo: 0.5 }),
    );
    eqDec(pos(r, "osmo").costBasis, 500);
    eqDec(r.summary.realizedPnl, 0);
    assert.ok(r.warnings.some((w) => w.code === "SWAP_WITHOUT_VALUE"));
  });
});

describe("Airdrops, frais, prix manquants", () => {
  test("airdrop : catégorie distincte du staking, pas de capital", () => {
    const r = computePortfolio([tx("AIRDROP", "tia", 50, { fiatValue: "400" })], prices({ tia: 10 }));
    eqDec(r.summary.capitalIn, 0);
    eqDec(r.summary.airdrop.totalValueAtReceipt, 400);
    eqDec(r.summary.staking.totalQuantity, 0);
    eqDec(r.summary.airdrop.contribution, 500);
  });

  test("délégation : holdings inchangés, seuls les frais comptent", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 100, { fiatValue: "500", timestamp: day(0) }),
        tx("DELEGATE", "atom", 100, { feeAsset: "atom", feeAmount: "0.005", timestamp: day(1) }),
      ],
      prices({ atom: 5 }),
    );
    eqDec(pos(r, "atom").quantity, "99.995");
    eqDec(r.summary.feeCost, "0.025");
  });

  test("prix manquant : l'application continue, résultat marqué incomplet", () => {
    const r = computePortfolio(
      [tx("BUY", "atom", 10, { fiatValue: "50" }), tx("BUY", "obscure", 1000, { fiatValue: "100" })],
      prices({ atom: 5 }),
    );
    assert.equal(r.summary.complete, false);
    assert.deepEqual(r.summary.missingPrices, ["obscure"]);
    eqDec(r.summary.currentValue, 50);
    assert.equal(pos(r, "obscure").currentValue, null);
    eqDec(pos(r, "obscure").totalPnl, 0, "actif non valorisé compté au coût");
  });

  test("vente supérieure au stock : avertissement, pas de crash", () => {
    const r = computePortfolio([tx("SELL", "atom", 10, { fiatValue: "50" })], prices({ atom: 5 }));
    assert.ok(r.warnings.some((w) => w.code === "INSUFFICIENT_BALANCE"));
  });

  test("transaction NEEDS_REVIEW signalée", () => {
    const r = computePortfolio(
      [tx("TRANSFER_IN", "atom", 10, { status: "NEEDS_REVIEW", reviewReason: "Origine inconnue" })],
      prices({ atom: 5 }),
    );
    assert.ok(r.warnings.some((w) => w.code === "NEEDS_REVIEW"));
    assert.ok(r.warnings.some((w) => w.code === "TRANSFER_WITHOUT_BASIS"));
  });
});

describe("Multi-wallets", () => {
  test("agrégation d'un même actif sur plusieurs wallets et chaînes", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 100, { fiatValue: "500", walletId: "cosmos-main", timestamp: day(0) }),
        tx("BUY", "atom", 100, { fiatValue: "1000", walletId: "osmo-main", timestamp: day(1) }),
        tx("BUY", "btc", "0.1", { fiatValue: "6000", walletId: "ledger-btc", timestamp: day(2) }),
      ],
      prices({ atom: 8, btc: 70000 }),
    );
    eqDec(pos(r, "atom").quantity, 200);
    eqDec(pos(r, "atom").averageCost, "7.5");
    assert.equal(pos(r, "atom").byWallet.length, 2);
    eqDec(r.summary.currentValue, 200 * 8 + 7000);
    eqDec(pos(r, "btc").allocation, Dec.from(7000).div(8600).toString());
  });
});

describe("Exemple final (§53)", () => {
  test("4 300 ATOM, capital 20 000 €, moyenne 4,6512 €, staking 300 ATOM / 1 200 €", () => {
    const txs: Transaction[] = [tx("BUY", "atom", 4000, { fiatValue: "20000", timestamp: day(0) })];
    for (let i = 0; i < 30; i++) {
      txs.push(tx("STAKING_REWARD", "atom", 10, { fiatValue: "40", timestamp: day(10 + i) }));
    }
    const r = computePortfolio(txs, prices({ atom: 3.82 }));
    const p = pos(r, "atom");
    eqDec(p.quantity, 4300);
    eqDec(r.summary.capitalIn, 20000);
    eqDec(p.costBasis, 20000);
    assert.equal(p.averageCost!.toFixed(4), "4.6512");
    eqDec(r.summary.staking.totalQuantity, 300);
    eqDec(r.summary.staking.totalValueAtReceipt, 1200);
    eqDec(p.currentValue, "16426");
  });
});

describe("Méthodes de cost basis", () => {
  test("FIFO / LIFO disponibles", () => {
    const txs = [
      tx("BUY", "atom", 100, { fiatValue: "500", timestamp: day(0) }),
      tx("BUY", "atom", 100, { fiatValue: "1000", timestamp: day(1) }),
      tx("SELL", "atom", 100, { fiatValue: "800", timestamp: day(2) }),
    ];
    eqDec(computePortfolio(txs, prices({ atom: 8 }), { method: "FIFO" }).summary.realizedPnl, 300);
    eqDec(computePortfolio(txs, prices({ atom: 8 }), { method: "LIFO" }).summary.realizedPnl, -200);
    eqDec(computePortfolio(txs, prices({ atom: 8 }), { method: "AVERAGE_COST" }).summary.realizedPnl, 50);
  });
});

describe("Invariant comptable (test aléatoire)", () => {
  test("valeur − capital net = réalisé + latent − frais, sur 300 scénarios", () => {
    let seed = 42;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const assets = ["atom", "osmo", "btc"];
    let checked = 0;
    for (let s = 0; s < 300; s++) {
      const txs: Transaction[] = [];
      const held: Record<string, number> = { atom: 0, osmo: 0, btc: 0 };
      for (let i = 0; i < 40; i++) {
        const a = assets[Math.floor(rnd() * 3)]!;
        const v = (1 + Math.floor(rnd() * 500)).toString();
        const ts = day(i);
        const k = rnd();
        const inflowQ = 1 + Math.floor(rnd() * 100);
        // sorties toujours ≤ stock (moins une marge pour les frais)
        const outQ = Math.floor(held[a]! * rnd() * 0.9);
        const fee = rnd() < 0.3 ? { feeAsset: a, feeAmount: "0.1" } : rnd() < 0.2 ? { feeAsset: "EUR", feeAmount: "1" } : {};
        const feeQ = "feeAsset" in fee && fee.feeAsset === a ? 0.1 : 0;
        if (k < 0.3 || outQ < 1) {
          txs.push(tx("BUY", a, inflowQ, { fiatValue: v, timestamp: ts, ...fee }));
          held[a]! += inflowQ - feeQ;
        } else if (k < 0.45) {
          txs.push(tx("STAKING_REWARD", a, inflowQ, { fiatValue: v, timestamp: ts }));
          held[a]! += inflowQ;
        } else if (k < 0.52) {
          txs.push(tx("AIRDROP", a, inflowQ, { fiatValue: v, timestamp: ts }));
          held[a]! += inflowQ;
        } else if (k < 0.58) {
          txs.push(tx("DEPOSIT", a, inflowQ, { costBasisOverride: v, timestamp: ts }));
          held[a]! += inflowQ;
        } else if (k < 0.72) {
          txs.push(tx("SELL", a, outQ, { fiatValue: v, timestamp: ts, ...fee }));
          held[a]! -= outQ + feeQ;
        } else if (k < 0.84) {
          const b = assets[(assets.indexOf(a) + 1) % 3]!;
          const recv = 1 + Math.floor(rnd() * 200);
          txs.push(tx("SWAP", a, outQ, { counterAsset: b, counterQuantity: String(recv), fiatValue: v, timestamp: ts, ...fee }));
          held[a]! -= outQ + feeQ;
          held[b]! += recv;
        } else if (k < 0.92) {
          txs.push(tx("INTERNAL_TRANSFER", a, outQ, { counterWalletId: "w2", timestamp: ts, ...fee }));
          held[a]! -= feeQ;
        } else {
          txs.push(tx("TRANSFER_OUT", a, outQ, { fiatValue: v, timestamp: ts }));
          held[a]! -= outQ;
        }
      }
      const r = computePortfolio(txs, prices({ atom: 4.2, osmo: 0.37, btc: 61000 }));
      assert.ok(!r.warnings.some((w) => w.code === "INSUFFICIENT_BALANCE"), `scénario ${s} : stock négatif inattendu`);
      const S = r.summary;
      assert.equal(S.currentValue.sub(S.netInvested).toFixed(8), S.totalPnl.toFixed(8), `scénario ${s}`);
      assert.equal(
        S.priceContribution.add(S.staking.contribution!).add(S.airdrop.contribution!).toFixed(8),
        S.totalPnl.toFixed(8),
      );
      // Le staking ne crée jamais de capital investi
      const noIncome = computePortfolio(
        txs.filter((t) => t.type !== "STAKING_REWARD" && t.type !== "AIRDROP"),
        prices({ atom: 4.2, osmo: 0.37, btc: 61000 }),
      );
      if (!noIncome.warnings.some((w) => w.code === "INSUFFICIENT_BALANCE")) {
        eqDec(S.capitalIn, noIncome.summary.capitalIn.toString(), `scénario ${s} capital`);
      }
      checked++;
    }
    assert.equal(checked, 300);
  });
});

describe("Historique & TWR", () => {
  test("l'historique rejoue les transactions dans le temps", () => {
    const txs = [
      tx("BUY", "atom", 100, { fiatValue: "500", timestamp: "2026-01-01T10:00:00.000Z" }),
      tx("BUY", "atom", 100, { fiatValue: "600", timestamp: "2026-01-03T10:00:00.000Z" }),
    ];
    const pts = ["2026-01-01T23:59:59.999Z", "2026-01-02T23:59:59.999Z", "2026-01-03T23:59:59.999Z"];
    const px: Record<string, number> = { "2026-01-01": 5, "2026-01-02": 6, "2026-01-03": 6 };
    const h = computeHistory(txs, pts, (_a, ts) => Dec.from(px[ts.slice(0, 10)]!));
    eqDec(h[0]!.value, 500);
    eqDec(h[1]!.value, 600);
    eqDec(h[2]!.value, 1200);
    eqDec(h[2]!.netInvested, 1100);
    // Rendement : +20 % le jour 2, 0 % le jour 3 (l'apport de 600 n'est pas une perf)
    eqDec(timeWeightedReturn(h), "0.2");
  });
});

describe("Positions à découvert (marge, historique incomplet)", () => {
  test("le coût d'un rachat qui referme un découvert n'est jamais perdu", () => {
    // vente de 10 BTC non détenus (empruntés) 100 €, rachat 80 € : +20 € réalisés
    const r = computePortfolio(
      [tx("SELL", "btc", 10, { fiatValue: "100", timestamp: day(0) }), tx("BUY", "btc", 10, { fiatValue: "80", timestamp: day(1) })],
      prices({ btc: 9 }),
    );
    eqDec(r.summary.realizedPnl, 20);
    eqDec(r.summary.currentValue.sub(r.summary.netInvested), r.summary.totalPnl.toString(), "identité comptable");
  });
  test("swap sans valeur après découvert : les euros restent traçables", () => {
    const r = computePortfolio(
      [
        tx("BUY", "atom", 100, { fiatValue: "500", timestamp: day(0) }),
        tx("SWAP", "usdc", 300, { counterAsset: "atom", counterQuantity: "50", timestamp: day(1) }), // USDC emprunté
        tx("BUY", "usdc", 300, { fiatValue: "280", timestamp: day(2) }), // remboursement
      ],
      prices({ atom: 5, usdc: 0.9 }),
    );
    const S = r.summary;
    eqDec(S.costBasis.add(S.feeCost).sub(S.realizedPnl), S.capitalIn.toString(), "coût + frais − réalisé = euros versés");
  });
});

describe("Marge en mode « euros suivis »", () => {
  test("achat d'ATOM avec des USDC empruntés, remboursés avec des BTC : pas de fausse perte, l'ATOM porte le coût", () => {
    const txs = [
      tx("BUY", "btc", 1, { fiatValue: "30000", timestamp: day(0) }),
      tx("SWAP", "usdc", 10000, { counterAsset: "atom", counterQuantity: "1000", timestamp: day(1) }), // USDC empruntés
      tx("SWAP", "btc", "0.5", { counterAsset: "usdc", counterQuantity: "10000", timestamp: day(2) }), // remboursement
    ];
    const r = computePortfolio(txs, prices({ btc: 30000, atom: 10 }), { swapMode: "carryover" });
    eqDec(r.summary.realizedPnl, 0, "aucune perte encaissée inventée");
    eqDec(r.positions.find((p) => p.asset === "atom")!.costBasis, 15000, "l'ATOM coûte le demi-BTC qui a remboursé l'emprunt");
    eqDec(r.positions.find((p) => p.asset === "btc")!.costBasis, 15000);
    eqDec(r.summary.currentValue.sub(r.summary.netInvested), r.summary.totalPnl.toString(), "identité comptable");
  });
});

describe("Mode « euros suivis »", () => {
  test("le coût en euros du TIA passe intégralement aux ATOM reçus", () => {
    const txs = [
      tx("BUY", "tia", 100, { fiatValue: "400", timestamp: day(0) }),
      tx("SWAP", "tia", 100, { counterAsset: "atom", counterQuantity: "50", fiatValue: "900", timestamp: day(1) }),
    ];
    const m = computePortfolio(txs, prices({ atom: 10 }));
    const c = computePortfolio(txs, prices({ atom: 10 }), { swapMode: "carryover" });
    eqDec(m.positions.find((p) => p.asset === "atom")!.costBasis, 900, "marché : coût = valeur du jour");
    eqDec(m.summary.realizedPnl, 500);
    eqDec(c.positions.find((p) => p.asset === "atom")!.costBasis, 400, "euros suivis : coût = euros payés pour les TIA");
    eqDec(c.summary.realizedPnl, 0);
    assert.ok(!c.warnings.some((w) => w.code === "SWAP_WITHOUT_VALUE"));
    eqDec(c.summary.totalPnl, m.summary.totalPnl.toString(), "même P&L total : seule la répartition change");
  });
});

describe("Historique avec actif non coté", () => {
  test("un actif sans prix est compté au coût, la courbe reste continue", () => {
    const txs = [
      tx("BUY", "atom", 100, { fiatValue: "500", timestamp: "2026-01-01T10:00:00.000Z" }),
      tx("BUY", "obscure", 10, { fiatValue: "200", timestamp: "2026-01-01T11:00:00.000Z" }),
    ];
    const h = computeHistory(txs, ["2026-01-02T00:00:00.000Z"], (a) => (a === "atom" ? Dec.from(6) : null));
    eqDec(h[0]!.value, 800);
    assert.equal(h[0]!.complete, false);
  });
});
