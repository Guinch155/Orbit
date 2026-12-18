/**
 * Fichiers de référence de chaque plateforme (opérations INVENTÉES), écrits au format réel de l'export,
 * et ce qu'Orbit doit en lire. Utilisé par tests/import-platforms.test.ts.
 */
export type Expect = { type: string; asset: string; qty: string; total?: string; toAsset?: string; toQty?: string; fee?: string; day: string };
export type Fixture = { name: string; rows: string[][]; expect: Expect[]; currency: "EUR" | "USD" };

const coinbaseNew: Fixture = {
  name: "Coinbase (2024+)", currency: "EUR",
  rows: [
    ["Transactions"], ["User", "Jean Exemple", "00000000-0000-0000-0000-000000000000"],
    ["ID", "Timestamp", "Transaction Type", "Asset", "Quantity Transacted", "Price Currency", "Price at Transaction", "Subtotal", "Total (inclusive of fees and/or spread)", "Fees and/or Spread", "Notes"],
    ["aa01", "2024-03-05 10:15:00 UTC", "Buy", "BTC", "0.0125", "EUR", "€58123.45", "€726.54", "€728.04", "€1.50", "Bought 0.0125 BTC for €728.04 EUR"],
    ["aa02", "2024-04-11 08:00:00 UTC", "Sell", "ETH", "-0.5", "EUR", "€3210.70", "€1605.35", "€1604.55", "€0.80", "Sold 0.5 ETH for €1604.55 EUR"],
    ["aa03", "2024-07-14 23:59:00 UTC", "Staking Income", "ATOM", "0.123456", "EUR", "€8.10", "€1.00", "€1.00", "€0.00", ""],
    ["aa04", "2024-09-01 12:00:00 UTC", "Convert", "ETH", "-0.1", "EUR", "€2300.00", "€230.00", "€231.00", "€1.00", "Converted 0.1 ETH to 230.5 USDC"],
    ["aa05", "2024-10-02 09:30:00 UTC", "Advanced Trade Buy", "SOL", "2", "EUR", "€130.00", "€260.00", "€261.04", "€1.04", ""],
    ["aa06", "2025-01-31 12:00:00 UTC", "Receive", "USDC", "1000", "EUR", "€0.92", "€920.00", "€920.00", "€0.00", "Received 1000 USDC from an external account"],
    ["aa07", "2025-02-03 17:45:00 UTC", "Send", "ETH", "-0.00001", "EUR", "€2500", "€0.03", "€0.03", "€0.00", "Sent 0.00001 ETH to 0x1234567890abcdef1234567890abcdef12345678"],
    ["aa08", "2025-03-01 08:00:00 UTC", "Deposit", "EUR", "500", "EUR", "€1.00", "€500.00", "€500.00", "€0.00", "Deposit from bank"],
  ],
  expect: [
    { type: "BUY", asset: "btc", qty: "0.0125", total: "728.04", fee: "1.5", day: "2024-03-05" },
    { type: "SELL", asset: "eth", qty: "0.5", total: "1605.35", fee: "0.8", day: "2024-04-11" },
    { type: "STAKING_REWARD", asset: "atom", qty: "0.123456", total: "1", day: "2024-07-14" },
    { type: "SWAP", asset: "eth", qty: "0.1", toAsset: "usdc", toQty: "230.5", day: "2024-09-01" },
    { type: "BUY", asset: "sol", qty: "2", total: "261.04", fee: "1.04", day: "2024-10-02" },
    { type: "DEPOSIT", asset: "usdc", qty: "1000", day: "2025-01-31" },
    { type: "WITHDRAWAL", asset: "eth", qty: "0.00001", day: "2025-02-03" },
  ],
};

const coinbaseOld: Fixture = {
  name: "Coinbase (ancien)", currency: "USD",
  rows: [
    ["You can use this transaction report to inform your likely tax obligations. For US customers, Sells, Converts, and Rewards Income, and Coinbase Earn transactions are taxable events."],
    [], ["Transactions"], ["User", "jean@example.com", "abc123"], [],
    ["Timestamp", "Transaction Type", "Asset", "Quantity Transacted", "Spot Price Currency", "Spot Price at Transaction", "Subtotal", "Total (inclusive of fees)", "Fees", "Notes"],
    ["2021-03-05T10:15:00Z", "Buy", "BTC", "0.0125", "USD", "48000.00", "600.00", "609.99", "9.99", "Bought 0.0125 BTC for $609.99 USD"],
    ["2021-06-01T08:00:00Z", "Rewards Income", "XTZ", "0.5", "USD", "3.00", "1.50", "1.50", "", "Received 0.5 XTZ from Coinbase Rewards"],
    ["2021-07-14T10:00:00Z", "Coinbase Earn", "GRT", "4.2", "USD", "0.60", "2.52", "2.52", "", ""],
  ],
  expect: [
    { type: "BUY", asset: "btc", qty: "0.0125", total: "609.99", fee: "9.99", day: "2021-03-05" },
    { type: "STAKING_REWARD", asset: "xtz", qty: "0.5", total: "1.5", day: "2021-06-01" },
    { type: "STAKING_REWARD", asset: "grt", qty: "4.2", total: "2.52", day: "2021-07-14" },
  ],
};

const cryptoCom: Fixture = {
  name: "Crypto.com App", currency: "EUR",
  rows: [
    ["Timestamp (UTC)", "Transaction Description", "Currency", "Amount", "To Currency", "To Amount", "Native Currency", "Native Amount", "Native Amount (in USD)", "Transaction Kind", "Transaction Hash"],
    ["2024-03-05 10:15:00", "Buy BTC", "EUR", "-728.04", "BTC", "0.0125", "EUR", "728.04", "790.00", "viban_purchase", ""],
    ["2024-04-11 08:00:00", "Sell ETH", "ETH", "-0.5", "EUR", "1604.55", "EUR", "1604.55", "1740.00", "crypto_viban_exchange", ""],
    ["2024-07-14 23:59:00", "Crypto Earn", "ATOM", "0.123456", "", "", "EUR", "1.00", "1.08", "crypto_earn_interest_paid", ""],
    ["2024-09-01 12:00:00", "ETH -> USDC", "ETH", "-0.1", "USDC", "230.5", "EUR", "231.00", "250.00", "crypto_exchange", ""],
    ["2024-09-02 12:00:00", "Crypto Earn Deposit", "USDC", "-200", "", "", "EUR", "184.00", "200.00", "crypto_earn_program_created", ""],
    ["2024-10-02 09:30:00", "Card Cashback", "CRO", "1.5", "", "", "EUR", "0.12", "0.13", "referral_card_cashback", ""],
    ["2025-01-31 12:00:00", "Deposit USDC", "USDC", "1000", "", "", "EUR", "920.00", "1000.00", "crypto_deposit", "0xabc"],
    ["2025-02-03 17:45:00", "Withdraw ETH", "ETH", "-0.00001", "", "", "EUR", "0.03", "0.03", "crypto_withdrawal", "0xdef"],
    ["2025-03-01 08:00:00", "EUR Deposit", "EUR", "500", "", "", "EUR", "500", "540", "viban_deposit", ""],
  ],
  expect: [
    { type: "BUY", asset: "btc", qty: "0.0125", total: "728.04", day: "2024-03-05" },
    { type: "SELL", asset: "eth", qty: "0.5", total: "1604.55", day: "2024-04-11" },
    { type: "STAKING_REWARD", asset: "atom", qty: "0.123456", total: "1", day: "2024-07-14" },
    { type: "SWAP", asset: "eth", qty: "0.1", toAsset: "usdc", toQty: "230.5", day: "2024-09-01" },
    { type: "STAKING_REWARD", asset: "cro", qty: "1.5", total: "0.12", day: "2024-10-02" },
    { type: "DEPOSIT", asset: "usdc", qty: "1000", day: "2025-01-31" },
    { type: "WITHDRAWAL", asset: "eth", qty: "0.00001", day: "2025-02-03" },
  ],
};

const bitpanda: Fixture = {
  name: "Bitpanda", currency: "EUR",
  rows: [
    ["Disclaimer: All data is without guarantee, errors and changes are reserved."],
    ["Account opened at:", "2021-01-01T00:00:00+01:00"], ["Account User ID:", "00000000-0000-0000-0000-000000000000"], ["Export date:", "2026-01-01"],
    ["Transaction ID", "Timestamp", "Transaction Type", "In/Out", "Amount Fiat", "Fiat", "Amount Asset", "Asset", "Asset market price", "Asset market price currency", "Asset class", "Product ID", "Fee", "Fee asset", "Spread", "Spread Currency", "Tax Fiat"],
    ["T1", "2024-03-05T11:15:00+01:00", "deposit", "incoming", "1000.00", "EUR", "-", "EUR", "-", "-", "Fiat", "-", "0.00", "EUR", "-", "-", "0.00"],
    ["T2", "2024-03-05T11:16:00+01:00", "buy", "incoming", "728.04", "EUR", "0.0125", "BTC", "58123.45", "EUR", "Cryptocurrency", "1", "1.50", "EUR", "0.00", "EUR", "0.00"],
    ["T3", "2024-04-11T10:00:00+02:00", "sell", "outgoing", "1605.35", "EUR", "0.5", "ETH", "3210.70", "EUR", "Cryptocurrency", "5", "0.80", "EUR", "0.00", "EUR", "0.00"],
    ["T4", "2024-07-15T01:59:00+02:00", "reward", "incoming", "1.00", "EUR", "0.123456", "ATOM", "8.10", "EUR", "Cryptocurrency", "33", "0.00", "ATOM", "-", "-", "0.00"],
    ["T5", "2025-01-31T13:00:00+01:00", "deposit", "incoming", "920.00", "EUR", "1000", "USDC", "0.92", "EUR", "Cryptocurrency", "50", "0.00", "USDC", "-", "-", "0.00"],
    ["T6", "2025-02-03T18:45:00+01:00", "withdrawal", "outgoing", "0.03", "EUR", "0.00001", "ETH", "2500", "EUR", "Cryptocurrency", "5", "0.000001", "ETH", "-", "-", "0.00"],
  ],
  expect: [
    { type: "BUY", asset: "btc", qty: "0.0125", total: "728.04", fee: "1.5", day: "2024-03-05" },
    { type: "SELL", asset: "eth", qty: "0.5", total: "1605.35", fee: "0.8", day: "2024-04-11" },
    { type: "STAKING_REWARD", asset: "atom", qty: "0.123456", total: "1", day: "2024-07-14" },
    { type: "DEPOSIT", asset: "usdc", qty: "1000", day: "2025-01-31" },
    { type: "WITHDRAWAL", asset: "eth", qty: "0.00001", fee: "0.000001", day: "2025-02-03" },
  ],
};

// Exports « par paire »
const trades = (h: string[], rows: string[][]): string[][] => [h, ...rows];
const PAIR_EXPECT: Expect[] = [
  { type: "SWAP", asset: "usdt", qty: "726.54", toAsset: "btc", toQty: "0.0125", day: "2024-03-05" },
  { type: "SWAP", asset: "eth", qty: "0.5", toAsset: "usdt", toQty: "1605.35", day: "2024-04-11" },
  { type: "BUY", asset: "sol", qty: "2", total: "260", day: "2024-10-02" },
];
const bybit: Fixture = {
  name: "Bybit (spot)", currency: "EUR", expect: PAIR_EXPECT,
  rows: trades(["Spot Pairs", "Order Type", "Direction", "Filled Value", "Filled Price", "Filled Quantity", "Fees", "Transaction ID", "Order No.", "Timestamp (UTC)"], [
    ["BTCUSDT", "LIMIT", "BUY", "726.54", "58123.2", "0.0125", "0.0000125", "t1", "o1", "2024-03-05 10:15:00"],
    ["ETHUSDT", "MARKET", "SELL", "1605.35", "3210.7", "0.5", "1.60535", "t2", "o2", "2024-04-11 08:00:00"],
    ["SOLEUR", "MARKET", "BUY", "260", "130", "2", "0.002", "t3", "o3", "2024-10-02 09:30:00"],
  ]),
};
const okx: Fixture = {
  name: "OKX", currency: "EUR", expect: PAIR_EXPECT,
  rows: trades(["Order ID", "Trade ID", "Trade Time", "Instrument", "Side", "Filled Price", "Filled Amount", "Filled Total", "Fee", "Fee Currency"], [
    ["o1", "t1", "2024-03-05 10:15:00", "BTC-USDT", "buy", "58123.2", "0.0125", "726.54", "-0.0000125", "BTC"],
    ["o2", "t2", "2024-04-11 08:00:00", "ETH-USDT", "sell", "3210.7", "0.5", "1605.35", "-1.60535", "USDT"],
    ["o3", "t3", "2024-10-02 09:30:00", "SOL-EUR", "buy", "130", "2", "260", "-0.002", "SOL"],
  ]),
};
const binanceTrades: Fixture = {
  name: "Binance (Trade History)", currency: "EUR", expect: PAIR_EXPECT,
  rows: trades(["Date(UTC)", "Pair", "Side", "Price", "Executed", "Amount", "Fee"], [
    ["2024-03-05 10:15:00", "BTCUSDT", "BUY", "58123.2", "0.0125BTC", "726.54USDT", "0.0000125BTC"],
    ["2024-04-11 08:00:00", "ETHUSDT", "SELL", "3210.7", "0.5ETH", "1605.35USDT", "1.60535USDT"],
    ["2024-10-02 09:30:00", "SOLEUR", "BUY", "130", "2SOL", "260EUR", "0.002SOL"],
  ]),
};
const kucoin: Fixture = {
  name: "KuCoin", currency: "EUR", expect: PAIR_EXPECT,
  rows: trades(["UID", "Account Type", "Order ID", "Symbol", "Side", "Order Type", "Avg. Filled Price", "Filled Amount", "Filled Volume", "Filled Volume (USDT)", "Filled Time(UTC+08:00)", "Fee", "Fee Currency", "Tax"], [
    ["1", "mainAccount", "o1", "BTC-USDT", "BUY", "LIMIT", "58123.2", "0.0125", "726.54", "726.54", "2024-03-05 18:15:00", "0.72654", "USDT", "0"],
    ["1", "mainAccount", "o2", "ETH-USDT", "SELL", "LIMIT", "3210.7", "0.5", "1605.35", "1605.35", "2024-04-11 16:00:00", "1.60535", "USDT", "0"],
    ["1", "mainAccount", "o3", "SOL-EUR", "BUY", "MARKET", "130", "2", "260", "280", "2024-10-02 17:30:00", "0.26", "EUR", "0"],
  ]),
};
const bitget: Fixture = {
  name: "Bitget", currency: "EUR", expect: PAIR_EXPECT,
  rows: trades(["Date", "Trading pair", "Direction", "Price", "Amount", "Total", "Fee"], [
    ["2024-03-05 10:15:00", "BTCUSDT_SPBL", "Buy", "58123.2", "0.0125", "726.54", "0.0000125 BTC"],
    ["2024-04-11 08:00:00", "ETHUSDT_SPBL", "Sell", "3210.7", "0.5", "1605.35", "1.60535 USDT"],
    ["2024-10-02 09:30:00", "SOLEUR_SPBL", "Buy", "130", "2", "260", "0.002 SOL"],
  ]),
};

export const FIXTURES: Fixture[] = [coinbaseNew, coinbaseOld, cryptoCom, bitpanda, bybit, okx, binanceTrades, kucoin, bitget];
