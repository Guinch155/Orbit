/**
 * CONTRÔLE APRÈS IMPORT — ce qu'un premier utilisateur ne peut pas deviner seul : son fichier
 * couvre-t-il toute la période ? Manque-t-il des achats ou des dépôts plus anciens ? Les soldes
 * calculés correspondent-ils à ceux affichés par la plateforme ?
 *
 * Calcul pur (aucune lecture de données ici) : la liste des transactions du compte, les soldes
 * déclarés par la plateforme, et la date du jour. Chaque point est « ok » (vert) ou « warn »
 * (orange, avec quoi faire) — jamais une correction silencieuse.
 */
import { Dec } from "../core/decimal/decimal";
import type { Transaction } from "../domain/types";

export interface CheckItem {
  level: "ok" | "warn";
  title: string;
  detail: string;
}

const IN = new Set(["BUY", "TRANSFER_IN", "DEPOSIT", "STAKING_REWARD", "AIRDROP", "INCOME", "INTEREST"]);
const OUT = new Set(["SELL", "TRANSFER_OUT", "WITHDRAWAL", "SPEND"]);
const day = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

export function checkImport(all: Transaction[], opts: { batchId: string; now: number; declared?: Record<string, string>; accountOpen?: boolean; symbol?: (asset: string) => string }): CheckItem[] {
  const sym = opts.symbol ?? ((a: string) => a.toUpperCase());
  const items: CheckItem[] = [];
  const batch = all.filter((t) => t.importBatchId === opts.batchId);
  if (!batch.length) return [{ level: "warn", title: "Aucune opération importée", detail: "Le fichier ne contenait aucune opération nouvelle (déjà importées, ou fichier vide)." }];

  // 1. période couverte
  const dates = batch.map((t) => t.timestamp).sort();
  const first = dates[0]!, last = dates[dates.length - 1]!;
  const staleDays = Math.floor((opts.now - Date.parse(last)) / 86400000);
  items.push(staleDays > 45 && opts.accountOpen !== false
    ? { level: "warn", title: `Période : du ${day(first)} au ${day(last)}`, detail: `Le fichier s'arrête il y a ${staleDays} jours. Si ce compte est toujours ouvert, refais l'export jusqu'à aujourd'hui (sinon, rien à faire : compte clôturé).` }
    : { level: "ok", title: `Période : du ${day(first)} au ${day(last)}`, detail: "Vérifie que la date de début correspond bien à l'ouverture du compte (un export limité à 1 an oublie les achats plus anciens)." });

  // 2. quantités : plus de sorties que d'entrées = il manque un fichier plus ancien ou un dépôt
  const wallet = batch[0]!.walletId;
  const txs = all.filter((t) => t.walletId === wallet).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const qty = new Map<string, Dec>();
  const short = new Map<string, { at: string; q: Dec }>();
  const move = (asset: string | null | undefined, q: Dec, at: string) => {
    if (!asset || /^(eur|usd|chf|gbp)$/i.test(asset)) return;
    const v = (qty.get(asset) ?? Dec.ZERO).add(q);
    qty.set(asset, v);
    // tolérance : arrondis des plateformes (0,1 % ou poussière)
    if (v.isNeg() && v.abs().gt("0.00000001") && !short.has(asset)) short.set(asset, { at, q: v.abs() });
  };
  for (const t of txs) {
    const q = Dec.tryFrom(t.quantity) ?? Dec.ZERO;
    if (IN.has(t.type)) move(t.asset, q, t.timestamp);
    else if (OUT.has(t.type)) move(t.asset, q.neg(), t.timestamp);
    else if (t.type === "SWAP") { move(t.asset, q.neg(), t.timestamp); move(t.counterAsset, Dec.tryFrom(t.counterQuantity ?? "0") ?? Dec.ZERO, t.timestamp); }
    if (t.feeAsset && t.feeAmount && t.feeAsset === t.asset) move(t.feeAsset, (Dec.tryFrom(t.feeAmount) ?? Dec.ZERO).neg(), t.timestamp);
  }
  if (short.size) {
    for (const [a, s] of short) items.push({ level: "warn", title: `${sym(a)} : plus de sorties que d'entrées`, detail: `Avant le ${day(s.at)}, il sort ${s.q.toFixed(8).replace(/\.?0+$/, "")} ${sym(a)} de plus qu'il n'en est entré. Il manque sans doute un fichier plus ancien (export depuis l'ouverture du compte) ou un dépôt venu d'un wallet ou d'une autre plateforme.` });
  } else {
    items.push({ level: "ok", title: "Entrées et sorties cohérentes", detail: "Aucun token ne sort plus qu'il n'est entré : pas de trou évident dans l'historique." });
  }

  // 3. soldes : calculé par Orbit = affiché par la plateforme ?
  const declared = Object.entries(opts.declared ?? {});
  if (declared.length) {
    const bad: string[] = [];
    for (const [a, d] of declared) {
      const want = Dec.tryFrom(d) ?? Dec.ZERO, got = (qty.get(a) ?? Dec.ZERO);
      const tol = Dec.max(want.abs().mul("0.001"), Dec.from("0.00000001"));
      if (got.sub(want).abs().gt(tol)) bad.push(`${sym(a)} : Orbit ${got.toFixed(8).replace(/\.?0+$/, "") || "0"} / plateforme ${want.toFixed(8).replace(/\.?0+$/, "") || "0"}`);
    }
    items.push(bad.length
      ? { level: "warn", title: `Soldes : ${bad.length} écart(s) avec la plateforme`, detail: `${bad.join(" · ")}. Un écart vient le plus souvent d'un fichier incomplet (période, ou autre export comme « Earn » / « Convert »).` }
      : { level: "ok", title: "Soldes identiques à ceux de la plateforme", detail: `${declared.length} token(s) vérifié(s) : ce qu'Orbit calcule correspond à ce qu'affiche la plateforme.` });
  } else {
    items.push({ level: "warn", title: "Soldes non vérifiés", detail: "Pour être sûr que rien ne manque, compare avec les soldes affichés dans l'appli de la plateforme : Wallets → ce compte → « Contrôler avec le solde affiché »." });
  }

  // 4. doublons avec un AUTRE import ou une saisie (ex. le même achat dans CoinMarketCap et dans le relevé Kraken)
  {
    const kind = (t: Transaction) => t.type === "BUY" || t.type === "SELL" || t.type === "SWAP" ? t.type : IN.has(t.type) ? "IN" : OUT.has(t.type) ? "OUT" : null;
    const others = all.filter((t) => t.importBatchId !== opts.batchId && (t.source === "manual" || (t.source ?? "").startsWith("import:")) && t.type !== "STAKING_REWARD");
    const dups: Transaction[] = [];
    for (const t of batch) {
      const k = kind(t);
      // résultats de futures / perpétuels : jamais le double d'un achat ou d'un dépôt
      if (!k || t.type === "STAKING_REWARD" || (t.source ?? "").startsWith("perp:") || /^(eur|usd|chf|gbp)$/i.test(t.asset)) continue;
      const q = Dec.tryFrom(t.quantity); if (!q || q.isZero()) continue;
      const at = Date.parse(t.timestamp);
      if (others.some((o) => o.asset === t.asset && kind(o) === k && Math.abs(Date.parse(o.timestamp) - at) <= 36 * 3600_000
        && (Dec.tryFrom(o.quantity) ?? Dec.ZERO).sub(q).abs().lte(q.mul("0.005")))) dups.push(t);
    }
    if (dups.length) items.push({ level: "warn", title: `${dups.length} opération(s) ressemblent à un autre import`, detail: `Même token, même quantité, à moins de 36 h d'une opération déjà présente (ex. ${dups.slice(0, 3).map((t) => `${day(t.timestamp)} ${Dec.from(t.quantity).toFixed(8).replace(/\.?0+$/, "")} ${sym(t.asset)}`).join(", ")}). Si c'est la même opération importée deux fois (CoinMarketCap + relevé d'exchange, par exemple), garde une seule source : Importer → « Tes imports » → « Annuler cet import » sur celui en trop.` });
  }

  // 5. à vérifier
  const review = batch.filter((t) => t.status === "NEEDS_REVIEW").length;
  items.push(review
    ? { level: "warn", title: `${review} opération(s) à vérifier`, detail: "Retraits vers une adresse inconnue, opérations inhabituelles… Ouvre Transactions → filtre « À vérifier » : une réponse en un clic suffit le plus souvent." }
    : { level: "ok", title: "Rien à vérifier", detail: "Toutes les opérations ont été classées." });
  return items;
}
