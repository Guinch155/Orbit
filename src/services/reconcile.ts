import { Dec } from "../core/decimal/decimal";
import type { Transaction } from "../domain/types";

/**
 * RAPPROCHEMENT DES TRANSFERTS ENTRE TES WALLETS
 *
 * Un retrait Binance qui arrive sur ton wallet Cosmos apparaît deux fois :
 * une sortie côté Binance, une entrée côté blockchain. Pris séparément, ce
 * seraient une « vente » et un « achat » — faux. On les apparie :
 *   même token, wallets différents, entrée ≤ sortie (frais de retrait),
 *   écart ≤ 3 % (ou ≤ 1 unité pour les petits montants), entrée dans les
 *   72 h qui suivent la sortie.
 * La sortie devient un INTERNAL_TRANSFER (frais = différence), l'entrée est
 * retirée (supprimée logiquement, donc récupérable).
 */
export interface TransferMatch {
  out: Transaction;
  in: Transaction;
  fee: Dec;
}

const OUT_TYPES = new Set(["TRANSFER_OUT", "WITHDRAWAL"]);
const IN_TYPES = new Set(["TRANSFER_IN", "DEPOSIT"]);
/**
 * Résultat de trading de produits dérivés (futures, perpétuels : gain reçu, perte payée) : ce n'est
 * PAS un transfert. Jamais rapproché d'un envoi (un gain de 100 USDT n'est pas l'envoi de 100 USDT).
 */
const isTradingResult = (t: { source: string; type?: string; notes?: string | null }) => t.source === "dydx:pnl" || t.source.startsWith("perp:") || exchangeLoan(t) !== 0;

/** Emprunt (+1) ou remboursement (−1) sur un compte d'exchange, 0 sinon : jamais rapproché d'un transfert. */
export function exchangeLoan(t: { notes?: string | null }): 1 | -1 | 0 {
  const n = t.notes ?? "";
  return n.includes("[emprunt Binance]") ? 1 : n.includes("[remboursement Binance]") ? -1 : 0;
}
/**
 * Prêts d'exchange déjà remboursés : retirés du calcul (l'emprunt comme le remboursement). Un token
 * emprunté puis rendu n'a jamais été à toi : entré à son cours et sorti au prix moyen, il emportait
 * ou laissait une partie de TES euros. Ce qu'il a servi à acheter porte alors le coût de ce qui a
 * réellement payé le remboursement. Reste seulement la part encore due (dette déduite à part).
 */
export function withoutSettledLoans(txs: Transaction[]): Transaction[] {
  if (!txs.some((t) => exchangeLoan(t))) return txs;
  const key = (t: Transaction) => `${t.walletId}|${t.asset}`;
  const sums = new Map<string, { in: Dec; out: Dec }>();
  for (const t of txs) {
    const sign = exchangeLoan(t); if (!sign) continue;
    const e = sums.get(key(t)) ?? { in: Dec.ZERO, out: Dec.ZERO };
    sums.set(key(t), sign > 0 ? { ...e, in: e.in.add(t.quantity) } : { ...e, out: e.out.add(t.quantity) });
  }
  // part soldée, à retirer des emprunts les plus anciens et des premiers remboursements
  const left = new Map([...sums].map(([k, e]) => { const q = e.in.lt(e.out) ? e.in : e.out; return [k, { in: q, out: q }] as [string, { in: Dec; out: Dec }]; }));
  return txs.flatMap((t) => {
    const sign = exchangeLoan(t); if (!sign) return [t];
    const e = left.get(key(t))!, side = sign > 0 ? "in" : "out", q = Dec.from(t.quantity), gone = e[side].lt(q) ? e[side] : q;
    e[side] = e[side].sub(gone);
    const rest = q.sub(gone);
    if (!rest.isPos()) return [];
    if (gone.isZero()) return [t];
    const part = rest.div(q);
    return [{ ...t, quantity: rest.toString(), ...(t.fiatValue ? { fiatValue: Dec.from(t.fiatValue).mul(part).toString() } : {}) }];
  });
}
const H = 3600_000;
/**
 * Tolérance d'horloge : une réception on-chain peut apparaître jusqu'à 3 h AVANT la sortie
 * enregistrée par l'exchange (relevé Binance décalé d'environ 2 h sur l'heure de la blockchain,
 * ex. : retrait noté 09:05, arrivé on-chain à 07:03).
 */
const SKEW = 3 * H;

export function matchTransfers(txs: readonly Transaction[], opts: { windowHours?: number; maxFeeRatio?: string } = {}): TransferMatch[] {
  const window = (opts.windowHours ?? 72) * H;
  const maxRatio = Dec.from(opts.maxFeeRatio ?? "0.03");
  const outs = txs.filter((t) => OUT_TYPES.has(t.type) && !exchangeLoan(t)).sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
  const ins = txs.filter((t) => IN_TYPES.has(t.type) && !isTradingResult(t) && !t.externalId?.startsWith("snapshot:"));
  const used = new Set<string>();
  const matches: TransferMatch[] = [];
  for (const o of outs) {
    const gross = Dec.from(o.quantity).add(o.feeAsset === o.asset && o.feeAmount ? o.feeAmount : "0");
    const tOut = Date.parse(o.timestamp);
    let best: { t: Transaction; score: number } | null = null;
    for (const i of ins) {
      if (used.has(i.id) || i.asset !== o.asset || i.walletId === o.walletId) continue;
      const dt = Date.parse(i.timestamp) - tOut;
      if (dt < -SKEW || dt > window) continue; // l'entrée suit la sortie (tolérance d'horloge : SKEW)
      const q = Dec.from(i.quantity);
      if (q.gt(gross)) continue;
      const diff = gross.sub(q);
      if (diff.gt(Dec.max(gross.mul(maxRatio), Dec.ONE.mul(Dec.min(gross, Dec.ONE))))) continue;
      const score = Math.abs(dt) / H + diff.div(gross.isZero() ? Dec.ONE : gross).toNumber() * 1000;
      if (!best || score < best.score) best = { t: i, score };
    }
    if (best) {
      used.add(best.t.id);
      matches.push({ out: o, in: best.t, fee: gross.sub(best.t.quantity) });
    }
  }
  return matches;
}

/** Transaction de sortie réécrite en transfert interne. */
export function toInternal(m: TransferMatch): Transaction {
  return {
    ...m.out,
    type: "INTERNAL_TRANSFER",
    quantity: m.in.quantity,
    counterWalletId: m.in.walletId,
    feeAsset: m.fee.isPos() ? m.out.asset : null,
    feeAmount: m.fee.isPos() ? m.fee.toString() : null,
    feeKind: m.fee.isPos() ? "NETWORK" : null,
    status: "OK",
    reviewReason: null,
    notes: [m.out.notes, `Rapproché de la réception du ${m.in.timestamp.slice(0, 10)}${m.in.txHash ? ` (${m.in.txHash.slice(0, 10)}…)` : ""}`].filter(Boolean).join(" — "),
  };
}

/**
 * SWAPS CROSS-CHAIN (Keplr / Skip)
 * Un envoi marqué [swap-ibc] (token A part vers un contrat de routage) suivi,
 * dans les 2 heures, de l'arrivée d'un AUTRE token sur un de tes wallets =
 * un swap A → B. On le propose comme SWAP « à vérifier » : quantités exactes,
 * classification à confirmer d'un clic.
 */
export interface CrossSwapMatch {
  out: Transaction;
  in: Transaction;
  /** lien certain (paquet IBC) : rien à vérifier */
  exact?: boolean;
}

export function matchCrossChainSwaps(txs: readonly Transaction[], windowHours = 2, arrivals: ReadonlyMap<string, string> = new Map()): CrossSwapMatch[] {
  const outs = txs.filter((t) => t.type === "TRANSFER_OUT" && t.notes?.includes("[swap-ibc]")).sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
  // Toute réception externe peut être l'arrivée d'un swap (même déjà classée automatiquement)
  const ins = txs.filter((t) => t.type === "TRANSFER_IN" && !isTradingResult(t) && !t.source.startsWith("adjust") && !t.source.startsWith("import:"));
  const used = new Set<string>();
  const res: CrossSwapMatch[] = [];
  // 1) lien EXACT par le paquet IBC : la transaction qui accuse réception de l'envoi livre le token
  //    acheté (numéro de paquet noté à la synchro, ou transaction d'arrivée retrouvée sur la chaîne)
  const seqOf = (o: Transaction) => (/\[ibc-seq:([^\]]+)\]/.exec(o.notes ?? "")?.[1] ?? "").split(",").filter(Boolean);
  const ackOf = (i: Transaction) => (/\[ibc-ack:([^\]]+)\]/.exec(i.notes ?? "")?.[1] ?? "").split(",").filter(Boolean);
  const exact = (o: Transaction): Transaction[] | null => {
    const seqs = seqOf(o);
    const hash = o.txHash ? arrivals.get(o.txHash.toUpperCase()) : undefined;
    if (!seqs.length && !hash) return null;
    return ins.filter((i) => i.asset !== o.asset && i.walletId === o.walletId && ((hash && i.txHash?.toUpperCase() === hash) || (seqs.length && ackOf(i).some((k) => seqs.includes(k)))));
  };
  const reserved = new Set<string>();
  const exactOf = new Map<string, Transaction[]>();
  for (const o of outs) {
    const c = exact(o);
    if (c) { exactOf.set(o.id, c); for (const i of c) reserved.add(i.id); }
  }
  for (const o of outs) {
    const c = exactOf.get(o.id);
    if (c) {
      // l'arrivée = la plus grosse réception d'un autre token dans cette transaction (un petit reste peut l'accompagner)
      const cand = c.filter((i) => !used.has(i.id)).sort((a, b) => Dec.from(b.quantity).cmp(Dec.from(a.quantity)))[0];
      if (cand) { used.add(cand.id); res.push({ out: o, in: cand, exact: true }); }
      continue; // lien connu : jamais d'appariement « à l'heure près » avec l'arrivée d'un autre envoi
    }
    // 2) sinon : la première réception d'un autre token dans les `windowHours` heures (hors arrivées liées à un autre envoi)
    const t0 = Date.parse(o.timestamp);
    const cand = ins
      .filter((i) => !used.has(i.id) && !reserved.has(i.id) && i.asset !== o.asset && Date.parse(i.timestamp) >= t0 - 60_000 && Date.parse(i.timestamp) - t0 <= windowHours * H)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))[0];
    if (cand) {
      used.add(cand.id);
      res.push({ out: o, in: cand });
    }
  }
  return res;
}

export function toCrossSwap(m: CrossSwapMatch): Transaction {
  return {
    ...m.out,
    type: "SWAP",
    counterAsset: m.in.asset,
    counterQuantity: m.in.quantity,
    counterWalletId: m.in.walletId,
    status: m.exact ? "OK" : "NEEDS_REVIEW",
    reviewReason: m.exact ? null : `Swap via Keplr détecté : ${m.out.quantity} ${m.out.asset.toUpperCase()} → ${m.in.quantity} ${m.in.asset.toUpperCase()} (arrivé ${new Date(m.in.timestamp).toISOString().slice(0, 16).replace("T", " ")}). Valide si c'est correct.`,
    notes: (m.out.notes ?? "").replace("[swap-ibc]", "[swap-ibc:apparié]"),
  };
}

/**
 * Réceptions déjà couvertes : après une resynchronisation, une réception
 * on-chain peut réapparaître alors qu'un transfert interne (ex. retrait
 * Binance rapproché) l'explique déjà. Elle ne doit pas être comptée deux fois.
 */
export function coveredReceptions(txs: readonly Transaction[], windowHours = 72): Transaction[] {
  // un échange inter-chaînes déjà enregistré (ex. stETH sur Ethereum → ATOM livrés sur un wallet Cosmos)
  // explique aussi la réception de son résultat : vue comme un transfert du résultat vers ce wallet
  const internals = [
    ...txs.filter((t) => t.type === "INTERNAL_TRANSFER" && t.counterWalletId),
    ...txs.filter((t) => t.type === "SWAP" && t.counterWalletId && t.counterWalletId !== t.walletId && t.counterAsset && t.counterQuantity)
      .map((t) => ({ ...t, asset: t.counterAsset!, quantity: t.counterQuantity! })),
  ];
  const used = new Set<string>();
  const out: Transaction[] = [];
  for (const i of txs.filter((t) => t.type === "TRANSFER_IN" && !isTradingResult(t))) {
    const t = Date.parse(i.timestamp);
    const m = internals.find(
      (x) =>
        !used.has(x.id) &&
        x.counterWalletId === i.walletId &&
        x.asset === i.asset &&
        // reçu ≤ envoyé, écart de frais de relais IBC (ex. quelques millièmes d'écart)
        Dec.from(x.quantity).sub(i.quantity).gte("-0.000001") &&
        Dec.from(x.quantity).sub(i.quantity).lte(Dec.max(Dec.from(x.quantity).mul("0.001"), Dec.from("0.000001"))) &&
        t - Date.parse(x.timestamp) >= -SKEW &&
        t - Date.parse(x.timestamp) <= windowHours * H,
    );
    if (m) {
      used.add(m.id);
      out.push(i);
    }
  }
  return out;
}

/**
 * Retraits « en attente » (transfert interne vers un de tes wallets pas encore
 * identifié) qu'une réception on-chain vient expliquer : on les relie.
 */
export function relinkParked(txs: readonly Transaction[], windowHours = 72): TransferMatch[] {
  const parked = txs.filter((t) => t.type === "INTERNAL_TRANSFER" && !t.counterWalletId && t.walletId).sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
  const ins = txs.filter((t) => t.type === "TRANSFER_IN" && !isTradingResult(t));
  const used = new Set<string>();
  const out: TransferMatch[] = [];
  for (const p of parked) {
    const gross = Dec.from(p.quantity);
    const t0 = Date.parse(p.timestamp);
    const cand = ins.find((i) => {
      if (used.has(i.id) || i.asset !== p.asset || i.walletId === p.walletId) return false;
      const dt = Date.parse(i.timestamp) - t0;
      const q = Dec.from(i.quantity);
      return dt >= -SKEW && dt <= windowHours * H && q.lte(gross) && gross.sub(q).lte(Dec.max(gross.mul("0.03"), Dec.min(gross, Dec.ONE)));
    });
    if (cand) {
      used.add(cand.id);
      out.push({ out: p, in: cand, fee: gross.sub(cand.quantity) });
    }
  }
  return out;
}

/**
 * Swap Keplr / Skip dont l'arrivée n'est pas visible (adresse de destination
 * non suivie) : on l'enregistre quand même comme SWAP, avec la quantité
 * MINIMALE garantie par le mémo, marquée « estimée ». Réception retrouvée plus
 * tard : la quantité réelle remplace l'estimation.
 */
export function estimateSwapFromIntent(o: Transaction, asset: string, exponent: number, destWalletId: string | null): Transaction | null {
  const intent = readIntentLocal(o.notes);
  if (!intent?.minAmount) return null;
  const q = Dec.from(BigInt(intent.minAmount)).div(Dec.from(10n ** BigInt(exponent)));
  if (!q.isPos()) return null;
  return {
    ...o,
    type: "SWAP",
    counterAsset: asset,
    counterQuantity: q.toString(),
    counterWalletId: destWalletId,
    status: "OK",
    reviewReason: null,
    notes: (o.notes ?? "").replace("[swap-ibc]", "[swap-ibc:estimé]") + ` — Swap via Keplr : au moins ${q.toString()} ${asset.toUpperCase()} reçus (quantité minimale garantie ; réception non visible${destWalletId ? "" : ", adresse de destination non suivie"})`,
  };
}
function readIntentLocal(notes: string | null | undefined) {
  const m = /\[swap-out:([^:\]]+):([^:\]]*):([^\]]*)\]/.exec(notes ?? "");
  return m ? { denomOut: m[1]!, minAmount: m[2] || null, to: m[3] || null } : null;
}

/**
 * Achat par carte (MoonPay, Transak, Swaap…) saisi ou importé, ET sa livraison
 * vue sur la blockchain : c'est UNE opération. L'achat garde son prix en euros,
 * la réception est absorbée. Même wallet, même token, quantité à 2 % près
 * (frais de réseau), à 48 h près.
 */
export function matchPurchaseDeliveries(txs: readonly Transaction[]): { buy: Transaction; delivery: Transaction }[] {
  const buys = txs.filter((t) => t.type === "BUY" && t.walletId && !t.txHash && (t.source === "manual" || t.source.startsWith("import:")) && !t.source.startsWith("import:binance"));
  const ins = txs.filter((t) => t.type === "TRANSFER_IN" && !isTradingResult(t) && t.source.startsWith("sync:"));
  const used = new Set<string>();
  const out: { buy: Transaction; delivery: Transaction }[] = [];
  for (const b of buys) {
    const q = Dec.from(b.quantity);
    const hit = ins.find((i) => !used.has(i.id) && i.walletId === b.walletId && i.asset === b.asset && Math.abs(Date.parse(i.timestamp) - Date.parse(b.timestamp)) <= 48 * H && Dec.from(i.quantity).sub(q).abs().lte(q.mul("0.02")));
    if (hit) {
      used.add(hit.id);
      out.push({ buy: b, delivery: hit });
    }
  }
  return out;
}

/**
 * Swap d'une blockchain à l'autre (service d'échange, bridge) : un ENVOI d'un
 * token vers une adresse inconnue, puis l'ARRIVÉE d'un autre token depuis une
 * adresse inconnue, sur un autre de tes wallets, dans l'heure, pour une valeur
 * équivalente (à 15 % près : frais du service et glissement de prix compris). Les deux valeurs doivent
 * être connues et atteindre 5 € (sous 50 €, dans les 10 minutes).
 */
export function matchValueSwaps(txs: readonly Transaction[]): { out: Transaction; in: Transaction }[] {
  const val = (t: Transaction) => (t.fiatValue ? Dec.from(t.fiatValue) : null);
  // dès 5 € ; sous 50 €, la réception doit suivre l'envoi de 10 minutes au plus (moins de coïncidences)
  const outs = txs.filter((t) => t.type === "TRANSFER_OUT" && !exchangeLoan(t) && val(t)?.gte(5));
  const ins = txs.filter((t) => t.type === "TRANSFER_IN" && !isTradingResult(t) && val(t)?.gte(5) && !t.source.startsWith("adjust"));
  const used = new Set<string>();
  const res: { out: Transaction; in: Transaction }[] = [];
  for (const o of outs.sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1))) {
    const t0 = Date.parse(o.timestamp), v = val(o)!;
    // envoi qui démarre un échange entre chaînes (Skip, Squid… : passage par Axelar, jusqu'à quelques
    // heures) : fenêtre de 3 h et 25 % d'écart (frais de pont et de gaz), sinon 1 h (10 min sous 50 €)
    const bridged = (o.notes ?? "").includes("[swap-ibc]");
    const win = bridged ? 3 * H : v.lt(50) ? H / 6 : 1 * H;
    const tol = bridged ? "0.25" : "0.15";
    const cands = ins.filter((i) => !used.has(i.id) && i.asset !== o.asset && i.walletId !== o.walletId && Date.parse(i.timestamp) >= t0 && Date.parse(i.timestamp) - t0 <= win && val(i)!.sub(v).abs().lte(v.mul(tol)));
    const best = cands.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))[0];
    if (best) {
      used.add(best.id);
      res.push({ out: o, in: best });
    }
  }
  return res;
}

/** Swap estimé + réception réelle retrouvée ensuite : la quantité réelle remplace le minimum. */
export function refineEstimatedSwaps(txs: readonly Transaction[], windowHours = 2): { swap: Transaction; in: Transaction }[] {
  // swaps estimés (minimum garanti) ou exacts (paquet IBC lu) dont le token part vers une autre adresse
  const est = txs.filter((t) => t.type === "SWAP" && /\[swap-ibc:(estimé|exact)\]/.test(t.notes ?? ""));
  const ins = txs.filter((t) => t.type === "TRANSFER_IN" && !isTradingResult(t) && !t.source.startsWith("adjust") && !t.source.startsWith("import:"));
  const used = new Set<string>();
  const out: { swap: Transaction; in: Transaction }[] = [];
  for (const s of est) {
    const t0 = Date.parse(s.timestamp);
    const exact = (s.notes ?? "").includes("[swap-ibc:exact]");
    const hit = ins.find(
      (i) =>
        !used.has(i.id) &&
        i.walletId !== s.walletId &&
        (!s.counterWalletId || i.walletId === s.counterWalletId) &&
        i.asset === s.counterAsset &&
        Date.parse(i.timestamp) >= t0 - 60_000 &&
        Date.parse(i.timestamp) - t0 <= windowHours * H &&
        // exact : même quantité (à 1 % près) ; estimé : au moins 98 % du minimum garanti
        (exact ? Dec.from(i.quantity).sub(s.counterQuantity ?? "0").abs().lte(Dec.from(s.counterQuantity ?? "0").mul("0.01")) : Dec.from(i.quantity).gte(Dec.from(s.counterQuantity ?? "0").mul("0.98"))),
    );
    if (hit) {
      used.add(hit.id);
      out.push({ swap: s, in: hit });
    }
  }
  return out;
}

/**
 * Dépôts sur un exchange « depuis un wallet inconnu » (relevé : transfert interne sans wallet
 * d'origine) qu'un envoi on-chain d'un de TES wallets explique : l'envoi devient le transfert vers
 * l'exchange, le dépôt orphelin est retiré. Exemple : des BTC envoyés d'un Ledger et notés « Dépôt »
 * par Binance 2 h plus tard.
 */
export function matchOrphanDeposits(txs: readonly Transaction[], windowHours = 72): { out: Transaction; deposit: Transaction }[] {
  const orphans = txs.filter((t) => t.type === "INTERNAL_TRANSFER" && !t.walletId && t.counterWalletId);
  const outs = txs.filter((t) => t.type === "TRANSFER_OUT" && !exchangeLoan(t) && t.walletId && !t.counterWalletId).sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
  const used = new Set<string>();
  const res: { out: Transaction; deposit: Transaction }[] = [];
  for (const o of outs) {
    const q = Dec.from(o.quantity);
    const t0 = Date.parse(o.timestamp);
    const d = orphans.find((x) => {
      if (used.has(x.id) || x.asset !== o.asset || x.counterWalletId === o.walletId) return false;
      const dt = Date.parse(x.timestamp) - t0;
      const xq = Dec.from(x.quantity);
      return dt >= -SKEW && dt <= windowHours * H && xq.lte(q.add("0.00000001")) && q.sub(xq).lte(Dec.max(q.mul("0.03"), Dec.from("0.00000001")));
    });
    if (d) { used.add(d.id); res.push({ out: o, deposit: d }); }
  }
  return res;
}

/**
 * Lignes synchronisées déjà présentes dans un fichier importé : même wallet, même transaction, même type, mêmes tokens,
 * mêmes quantités. Une ligne importée n'en couvre qu'une seule (deux réceptions identiques dans une transaction restent deux).
 */
export function readTwice(txs: readonly Transaction[]): Transaction[] {
  const key = (t: Transaction) => [t.walletId, t.txHash, t.type, t.asset, Dec.from(t.quantity).toString(), t.counterAsset ?? "", Dec.from(t.counterQuantity ?? "0").toString()].join("|");
  const imported = new Map<string, number>(), hashes = new Set<string>();
  for (const t of txs) if (t.txHash && t.walletId && t.source.startsWith("import:")) hashes.add(t.txHash.toLowerCase());
  if (!hashes.size) return [];
  // Solana : majuscules et minuscules comptent ; ailleurs la même signature peut être écrite des deux façons
  const norm = (t: Transaction) => (/^(0x)?[0-9a-f]{64}$/i.test(t.txHash!) ? { ...t, txHash: t.txHash!.toLowerCase() } : t);
  const near = txs.filter((t) => t.txHash && t.walletId && hashes.has(t.txHash.toLowerCase()));
  for (const t of near) if (t.source.startsWith("import:")) { const k = key(norm(t)); imported.set(k, (imported.get(k) ?? 0) + 1); }
  return near.filter((t) => { if (!t.source.startsWith("sync:")) return false; const k = key(norm(t)), left = imported.get(k) ?? 0; if (!left) return false; imported.set(k, left - 1); return true; });
}

/** Dans Cosmos, une transaction signée peut produire plusieurs mouvements.
 * Consommer chaque correspondance une seule fois, uniquement dans le wallet concerné. */
export function unmatchedCosmosEvents(fresh: Transaction[], imported: Transaction[]): Transaction[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of imported) {
    if (!t.txHash) continue;
    const key = t.txHash.toLowerCase();
    const events = groups.get(key) ?? [];
    events.push(t);
    groups.set(key, events);
  }
  // Sens d'une ligne : une sortie importée (Ledger « OUT ») couvre une sortie synchronisée, etc.
  const OUT = new Set(["TRANSFER_OUT", "WITHDRAWAL"]), IN = new Set(["TRANSFER_IN", "DEPOSIT", "STAKING_REWARD", "AIRDROP"]);
  const family = (t: Transaction) => (OUT.has(t.type) ? "out" : IN.has(t.type) ? "in" : t.type);
  const exact = (i: Transaction, t: Transaction) =>
    i.walletId === t.walletId && i.asset === t.asset && i.type === t.type &&
    Dec.from(i.quantity).eq(t.quantity) && (i.counterAsset ?? null) === (t.counterAsset ?? null) &&
    Dec.from(i.counterQuantity ?? "0").eq(t.counterQuantity ?? "0");
  // Même opération décrite autrement : Ledger Live compte les frais dans le montant d'un envoi
  // (10,005 contre 10 + 0,005 de frais), ou arrondit au millième près.
  const close = (i: Transaction, t: Transaction) => {
    if (i.walletId !== t.walletId || i.asset !== t.asset || family(i) !== family(t)) return false;
    if ((i.counterAsset ?? null) !== (t.counterAsset ?? null)) return false;
    const q = Dec.from(t.quantity).abs(), iq = Dec.from(i.quantity).abs();
    const withFee = t.feeAsset === t.asset && t.feeAmount ? q.add(Dec.from(t.feeAmount)) : q;
    const near = (a: Dec, b: Dec) => a.sub(b).abs().lte(Dec.max(a, b).mul("0.001"));
    return near(iq, q) || near(iq, withFee);
  };
  const dropped = new Set<string>();
  const byHash = new Map<string, Transaction[]>();
  for (const t of fresh) if (t.txHash && groups.has(t.txHash.toLowerCase())) (byHash.get(t.txHash.toLowerCase()) ?? byHash.set(t.txHash.toLowerCase(), []).get(t.txHash.toLowerCase())!).push(t);
  for (const [key, events] of byHash) {
    const group = [...groups.get(key)!];
    const take = (match: (i: Transaction, t: Transaction) => boolean, t: Transaction) => {
      const idx = group.findIndex((i) => match(i, t));
      if (idx === -1) return false;
      group.splice(idx, 1); dropped.add(t.id); return true;
    };
    for (const t of events) take(exact, t);
    for (const t of events) if (!dropped.has(t.id)) take(close, t);
    const importedFee = groups.get(key)!.some((i) => i.type === "FEE" || !!i.feeAmount);
    const matched = events.some((t) => dropped.has(t.id));
    for (const t of events) {
      if (dropped.has(t.id)) continue;
      // frais déjà portés par une ligne importée : la ligne « FEE » synchronisée ferait double compte
      if (t.type === "FEE" && importedFee) dropped.add(t.id);
      // aucune ligne du hash ne se reconnaît : l'import décrit l'opération à sa façon et fait foi
      // pour tout le hash (règle d'avant), plutôt que de compter l'opération deux fois
      else if (!matched) dropped.add(t.id);
    }
  }
  return fresh.filter((t) => !dropped.has(t.id));
}

/**
 * Décalage d'horloge d'un relevé d'exchange dont le fuseau n'est pas écrit : comparaison des retraits et
 * dépôts avec les mêmes mouvements sur la blockchain (heure sûre). Appliqué seulement s'il est
 * flagrant : au moins 5 mouvements retrouvés, dont 80 % au même décalage.
 */
export function detectClockShift(statement: readonly Transaction[], all: readonly Transaction[]): { hours: number; matched: number } | null {
  const chain = new Map<string, { t: number; q: number }[]>();
  for (const t of all) if (t.source.startsWith("sync:") && !t.excluded && (IN_TYPES.has(t.type) || OUT_TYPES.has(t.type) || t.type === "INTERNAL_TRANSFER")) (chain.get(t.asset) ?? chain.set(t.asset, []).get(t.asset)!).push({ t: Date.parse(t.timestamp), q: Number(t.quantity) });
  const votes = new Map<number, number>();
  let found = 0;
  for (const t of statement) {
    if (exchangeLoan(t) || !(IN_TYPES.has(t.type) || OUT_TYPES.has(t.type) || t.type === "INTERNAL_TRANSFER")) continue;
    const at = Date.parse(t.timestamp), q = Number(t.quantity);
    if (!(q > 0)) continue;
    // un seul candidat à ± 14 h : sans ambiguïté
    const near = (chain.get(t.asset) ?? []).filter((c) => Math.abs(c.t - at) <= 14 * H && Math.abs(c.q - q) <= q * 0.02);
    if (near.length !== 1) continue;
    found++;
    // l'exchange note l'opération jusqu'à 45 min avant ou après la blockchain : arrondi à l'heure
    const hours = Math.round((at - near[0]!.t) / H) || 0;
    votes.set(hours, (votes.get(hours) ?? 0) + 1);
  }
  const best = [...votes].sort((a, b) => b[1] - a[1])[0];
  return best && best[0] !== 0 && best[1] >= 5 && best[1] >= found * 0.8 ? { hours: best[0], matched: best[1] } : null;
}
