import { Dec } from "../../core/decimal/decimal";
import type { FiatCurrency, Transaction, TxType } from "../../domain/types";
import { accountKey } from "./bech32";
import { parseCoins, BASE_DENOMS, type Coin } from "./chains";
import { isStakeShare, KNOWN_LST_CONTRACTS, lstOfDenom, MOONKITT_FACTORIES, type MoonkittToken } from "./lst";

/**
 * Parseur de transactions Cosmos SDK (format REST /cosmos/tx/v1beta1/txs).
 *
 * Stratégie : on part des mouvements de solde RÉELS de l'adresse (événements
 * coin_spent / coin_received), puis on « explique » ce delta :
 *   delta = rewards + frais + délégations + résiduel
 * Le résiduel est classé selon les messages (envoi, IBC, swap). Tout ce qui
 * ne peut pas être expliqué avec certitude est marqué NEEDS_REVIEW — on
 * n'invente jamais une classification financière.
 */

export interface TxResponse {
  height: string;
  txhash: string;
  code: number;
  timestamp: string;
  tx?: {
    body?: { messages?: Array<Record<string, unknown> & { "@type": string }>; memo?: string };
    auth_info?: { fee?: { amount?: Coin[]; payer?: string } };
  };
  events?: Array<{ type: string; attributes: Array<{ key: string; value?: string }> }>;
}

export interface DenomInfo {
  assetId: string;
  exponent: number;
  /** Symbole lisible (métadonnées on-chain ou déduit). */
  symbol?: string;
  /** Nombre de décimales deviné faute de métadonnées. */
  uncertain?: boolean;
  /** Imitation d'un token connu (ex. faux ATOM venu d'une autre chaîne). */
  fakeReason?: string;
  /** Se présente comme un token connu, origine pas encore vérifiable : provisoire, jamais mémorisé. */
  unverified?: boolean;
}

export interface ParseContext {
  network: string;
  walletId: string;
  address: string;
  currency: FiatCurrency;
  resolveDenom: (denom: string) => DenomInfo | null;
  /** adresse exacte → walletId des wallets possédés (tous réseaux) */
  ownedAccounts: ReadonlyMap<string, string>;
  /** Contrats des tokens Moonkitt cités (denom → token, engagement) : ce que le créateur y bloque reste à lui. */
  moonkitt?: ReadonlyMap<string, MoonkittToken>;
}

type Attr = Record<string, string>;

const PLAIN_KEYS = new Set([
  "sender",
  "recipient",
  "receiver",
  "spender",
  "amount",
  "action",
  "module",
  "fee",
  "fee_payer",
  "delegator",
  "validator",
  "acc_seq",
]);

export function decodeEvents(ev: TxResponse["events"]): Array<{ type: string; attrs: Attr[] }> {
  if (!ev) return [];
  // SDK < 0.47 : clés/valeurs encodées en base64 dans certaines réponses.
  const looksB64 = ev.some((e) => e.attributes.some((a) => !PLAIN_KEYS.has(a.key) && /^[A-Za-z0-9+/]+=*$/.test(a.key)))
    && !ev.some((e) => e.attributes.some((a) => PLAIN_KEYS.has(a.key)));
  const dec = (s: string | undefined) => {
    if (s === undefined) return "";
    if (!looksB64) return s;
    try {
      return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
    } catch {
      return s;
    }
  };
  return ev.map((e) => {
    // Un événement peut contenir plusieurs groupes d'attributs répétés
    // (ex. plusieurs "transfer" fusionnés) : on les regroupe par clé répétée.
    const groups: Attr[] = [];
    let cur: Attr = {};
    for (const a of e.attributes) {
      const k = dec(a.key);
      if (k in cur && k !== "msg_index") {
        groups.push(cur);
        cur = {};
      }
      cur[k] = dec(a.value);
    }
    groups.push(cur);
    return { type: e.type, attrs: groups };
  });
}

const MSG = {
  send: "/cosmos.bank.v1beta1.MsgSend",
  multiSend: "/cosmos.bank.v1beta1.MsgMultiSend",
  delegate: "/cosmos.staking.v1beta1.MsgDelegate",
  undelegate: "/cosmos.staking.v1beta1.MsgUndelegate",
  redelegate: "/cosmos.staking.v1beta1.MsgBeginRedelegate",
  cancelUnbond: "/cosmos.staking.v1beta1.MsgCancelUnbondingDelegation",
  withdraw: "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward",
  ibcTransfer: "/ibc.applications.transfer.v1.MsgTransfer",
  recvPacket: "/ibc.core.channel.v1.MsgRecvPacket",
  exec: "/cosmos.authz.v1beta1.MsgExec",
};

const SIGNER_FIELDS = ["from_address", "delegator_address", "sender", "signer", "grantee", "voter", "depositor"];

function signers(msgs: Array<Record<string, unknown>>): Set<string> {
  const s = new Set<string>();
  for (const m of msgs) for (const f of SIGNER_FIELDS) if (typeof m[f] === "string") s.add(m[f] as string);
  return s;
}

function addTo(map: Map<string, bigint>, denom: string, amount: bigint) {
  map.set(denom, (map.get(denom) ?? 0n) + amount);
}

/**
 * Intention de swap lue dans le mémo IBC (Skip « swap_and_action », routeur
 * Osmosis « osmosis_swap », IBC hooks) : token visé, quantité minimale garantie
 * (en unités de base), adresse de destination.
 */
export interface SwapIntent {
  denomOut: string;
  minAmount: string | null;
  to: string | null;
}

export function swapIntent(msgs: Array<Record<string, unknown>>): SwapIntent | null {
  for (const m of msgs) {
    const raw = String(m.memo ?? "");
    if (!raw.trim().startsWith("{")) continue;
    let memo: unknown;
    try {
      memo = JSON.parse(raw);
    } catch {
      continue;
    }
    let denomOut: string | null = null;
    let minAmount: string | null = null;
    let to: string | null = null;
    const walk = (x: unknown, key = ""): void => {
      if (!x || typeof x !== "object") return;
      const o = x as Record<string, unknown>;
      // Skip : min_asset.native { denom, amount }
      if (key === "min_asset") {
        const n = (o.native ?? o) as Record<string, unknown>;
        if (typeof n.denom === "string") denomOut = n.denom;
        if (typeof n.amount === "string") minAmount = n.amount;
      }
      // Osmosis : output_denom ; opérations : denom_out (la dernière gagne)
      if (typeof o.output_denom === "string") denomOut = o.output_denom;
      if (typeof o.denom_out === "string" && !denomOut) denomOut = o.denom_out;
      if (typeof o.token_out_min_amount === "string") minAmount = o.token_out_min_amount;
      for (const k of ["to_address", "receiver", "recipient"]) if (typeof o[k] === "string" && /^[a-z]+1[02-9ac-hj-np-z]{20,}$/.test(o[k] as string)) to = o[k] as string;
      for (const [k, v] of Object.entries(o)) walk(v, k);
    };
    walk(memo);
    if (denomOut) return { denomOut, minAmount, to };
  }
  return null;
}

/**
 * Sortie d'un swap expédiée par IBC dans la même transaction : lue dans
 * l'événement send_packet (packet_data JSON), en suivant un éventuel
 * relais (« forward ») jusqu'au destinataire final.
 */
export function forwardedSwapOutput(
  events: Array<{ type: string; attrs: Record<string, string | undefined>[] }>,
  me: string,
  msgs: Array<Record<string, unknown>>,
): { asset: string; quantity: string; receiver: string } | null {
  const swapped =
    events.some((e) => /token_swapped|swap/.test(e.type) || e.attrs.some((a) => Object.keys(a).some((k) => /swap|amount_out|tokens_out/.test(k)))) ||
    msgs.some((m) => /swap|poolmanager|gamm/i.test(String(m["@type"])) || /swap/i.test(JSON.stringify(m.msg ?? "")));
  if (!swapped) return null;
  for (const e of events.filter((x) => x.type === "send_packet")) {
    for (const a of e.attrs) {
      const raw = a.packet_data ?? (a.packet_data_hex ? hexToString(a.packet_data_hex) : undefined);
      if (!raw) continue;
      let pd: { amount?: string; denom?: string; receiver?: string; sender?: string; memo?: string };
      try {
        pd = JSON.parse(raw);
      } catch {
        continue;
      }
      if (!pd.amount || !pd.denom || !pd.receiver || pd.sender === me) continue; // un simple envoi IBC de ta part n'est pas une sortie de swap
      // denom vu par la chaîne d'arrivée : on retire les chemins « transfer/channel-N/ »
      const baseDenom = pd.denom.replace(/^(transfer\/channel-\d+\/)+/, "");
      const info = BASE_DENOMS[baseDenom];
      if (!info) continue;
      let receiver = pd.receiver;
      try {
        const memo = pd.memo ? JSON.parse(pd.memo) : null;
        for (let f = memo?.forward; f; f = f.next?.forward ?? (typeof f.next === "string" ? JSON.parse(f.next).forward : null)) if (f.receiver) receiver = f.receiver;
      } catch {
        /* mémo non JSON : destinataire direct */
      }
      const q = Dec.from(BigInt(pd.amount)).div(Dec.from(10n ** BigInt(info.exponent)));
      return { asset: info.assetId, quantity: q.toString(), receiver };
    }
  }
  return null;
}
function hexToString(h: string): string {
  let s = "";
  for (let i = 0; i < h.length; i += 2) s += String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
  return s;
}

/** Intention encodée dans les notes : [swap-out:denom:min:dest] */
export function intentTag(i: SwapIntent | null): string {
  return i ? `[swap-out:${i.denomOut}:${i.minAmount ?? ""}:${i.to ?? ""}] ` : "";
}
export function readIntent(notes: string | null | undefined): SwapIntent | null {
  const m = /\[swap-out:([^:\]]+):([^:\]]*):([^\]]*)\]/.exec(notes ?? "");
  return m ? { denomOut: m[1]!, minAmount: m[2] || null, to: m[3] || null } : null;
}

/** Marqueur posé dans les notes des envois qui démarrent un swap cross-chain. */
export const SWAP_ROUTE_TAG = "[swap-ibc]";

/**
 * Envoi IBC qui déclenche un swap : destinataire = contrat (adresse de 32
 * octets) ou mémo contenant une instruction wasm / swap (IBC hooks, Skip).
 */
function isSwapRoute(to: string | null, msgs: Array<Record<string, unknown>>): boolean {
  const memo = msgs.map((m) => String(m.memo ?? "")).join(" ");
  if (/"wasm"|swap|"forward".*"next"|osmosis_swap|skip/i.test(memo)) return true;
  if (!to) return false;
  const data = to.slice(to.lastIndexOf("1") + 1);
  return data.length > 50; // bech32 d'une adresse de contrat (32 octets) ≈ 59 caractères
}

export interface ParsedCosmosTx {
  transactions: Transaction[];
  unknownDenoms: string[];
}

export function parseCosmosTx(r: TxResponse, ctx: ParseContext): ParsedCosmosTx {
  const out: Transaction[] = [];
  const unknown = new Set<string>();
  const uncertain = new Set<string>();
  // Messages exécutés via une autorisation (authz, ex. robot REStake qui compound) :
  // ils sont imbriqués dans MsgExec — on les lit comme s'ils étaient à toi.
  const flat = (list: Array<Record<string, unknown>>): Array<Record<string, unknown>> =>
    list.flatMap((m) => (m["@type"] === MSG.exec && Array.isArray(m.msgs) ? [m, ...flat(m.msgs as Array<Record<string, unknown>>)] : [m]));
  const rawMsgs = r.tx?.body?.messages ?? [];
  const msgs = flat(rawMsgs as Array<Record<string, unknown>>) as typeof rawMsgs;
  const types = new Set(msgs.map((m) => m["@type"]));
  const events = decodeEvents(r.events);
  const me = ctx.address;
  const isSigner = signers(msgs).has(me);

  const toDisplay = (c: Coin): { asset: string; qty: string } => {
    const info = ctx.resolveDenom(c.denom);
    if (!info) {
      unknown.add(c.denom);
      return { asset: `unknown:${c.denom}`, qty: c.amount };
    }
    if (info.uncertain) uncertain.add(info.assetId);
    return { asset: info.assetId, qty: Dec.from(BigInt(c.amount)).div(Dec.from(10n ** BigInt(info.exponent))).toString() };
  };

  let n = 0;
  const base = (type: TxType, c: Coin, extra: Partial<Transaction> = {}): Transaction => {
    const d = toDisplay(c);
    const id = `${ctx.network}:${r.txhash}:${n}`;
    return {
      id,
      walletId: ctx.walletId,
      timestamp: new Date(r.timestamp).toISOString(),
      type,
      asset: d.asset,
      quantity: d.qty,
      currency: ctx.currency,
      txHash: r.txhash,
      source: `sync:${ctx.network}`,
      externalId: `${r.txhash}:${ctx.walletId}:${n++}`,
      status: d.asset.startsWith("unknown:") ? "NEEDS_REVIEW" : "OK",
      reviewReason: d.asset.startsWith("unknown:") ? `Dénomination inconnue ${c.denom}` : null,
      ...extra,
    };
  };

  // ── Frais ──────────────────────────────────────────────────────────────
  const txEvent = events.find((e) => e.type === "tx" && e.attrs.some((a) => a.fee !== undefined));
  const feePayer = txEvent?.attrs.find((a) => a.fee_payer)?.fee_payer || r.tx?.auth_info?.fee?.payer || null;
  const feeCoins = parseCoins(txEvent?.attrs.find((a) => a.fee)?.fee) ?? [];
  const fees = feeCoins.length ? feeCoins : (r.tx?.auth_info?.fee?.amount ?? []);
  // Sans « fee_payer » : celui qui signe la transaction paie. Dans un MsgExec (robot REStake),
  // c'est le robot (grantee) qui signe et paie, même si les messages imbriqués sont à toi.
  const outerSigners = signers((rawMsgs as Array<Record<string, unknown>>).map((m) => (m["@type"] === MSG.exec ? { grantee: m.grantee } : m)));
  const iPayFee = feePayer ? feePayer === me : outerSigners.has(me);
  const myFee = iPayFee ? fees.filter((f) => f.amount !== "0") : [];

  if (r.code !== 0) {
    // Transaction échouée : seuls les frais ont été prélevés.
    for (const f of myFee) out.push(base("FEE", f, { feeKind: "GAS", notes: "Transaction échouée on-chain" }));
    // Réception livrée par un routeur de swap (contrat, adresse longue) : c'est
  // l'arrivée d'un swap — reliée à son départ si celui-ci est suivi.
  const recvFromContract = events.some((e) => e.type === "recv_packet" && e.attrs.some((a) => {
    try {
      const pd = JSON.parse(a.packet_data ?? "{}") as { sender?: string };
      return !!pd.sender && pd.sender.length > 50;
    } catch {
      return false;
    }
  }));
  if (recvFromContract) for (const t of out) if (t.type === "TRANSFER_IN") t.notes = `[swap-arrival] Arrivée d'un swap${t.notes ? ` — ${t.notes}` : ""}`;
  return { transactions: out, unknownDenoms: [...unknown] };
  }

  // ── Delta réel du solde bancaire ─────────────────────────────────────
  const delta = new Map<string, bigint>();
  for (const e of events) {
    for (const a of e.attrs) {
      if (e.type === "coin_received" && a.receiver === me) for (const c of parseCoins(a.amount)) addTo(delta, c.denom, BigInt(c.amount));
      if (e.type === "coin_spent" && a.spender === me) for (const c of parseCoins(a.amount)) addTo(delta, c.denom, -BigInt(c.amount));
    }
  }
  // Les frais sont traités à part — seulement s'ils apparaissent bien dans
  // les mouvements observés (certaines versions du SDK n'émettent pas les
  // événements de l'ante-handler).
  for (const f of myFee) {
    const fs = `${f.amount}${f.denom}`;
    const observed = events.some(
      (e) => e.type === "coin_spent" && e.attrs.some((a) => a.spender === me && parseCoins(a.amount).some((c) => `${c.amount}${c.denom}` === fs)),
    );
    if (observed) addTo(delta, f.denom, BigInt(f.amount));
  }

  // ── Rewards de staking ─────────────────────────────────────────────────
  const rewards = new Map<string, bigint>();
  for (const e of events.filter((x) => x.type === "withdraw_rewards")) {
    for (const a of e.attrs) {
      const mine = a.delegator ? a.delegator === me : isSigner;
      if (!mine) continue;
      for (const c of parseCoins(a.amount)) addTo(rewards, c.denom, BigInt(c.amount));
    }
  }
  for (const [denom, amt] of rewards) {
    if (amt <= 0n) continue;
    out.push(base("STAKING_REWARD", { denom, amount: amt.toString() }, { notes: "Rewards réclamés" }));
    addTo(delta, denom, -amt);
  }

  // rewards d'une part de staking tokenisée, versés quand elle est déposée dans un LST
  for (const e of events.filter((x) => x.type === "withdraw_tokenize_share_reward")) for (const a of e.attrs) {
    if (a.withdraw_address !== me) continue;
    for (const c of parseCoins(a.amount)) if (c.amount !== "0") { out.push(base("STAKING_REWARD", c, { notes: "Rewards réclamés" })); addTo(delta, c.denom, -BigInt(c.amount)); }
  }

  // ── Opérations de staking (informatives) ─────────────────────────────
  for (const m of msgs) {
    const t = m["@type"];
    if ((t === MSG.delegate || t === MSG.undelegate || t === MSG.redelegate || t === MSG.cancelUnbond) && m.delegator_address === me) {
      const amount = m.amount as Coin;
      // annuler un déstaking = remettre en staking : une délégation, jamais un second déstaking
      const type: TxType = t === MSG.delegate || t === MSG.cancelUnbond ? "DELEGATE" : t === MSG.redelegate ? "REDELEGATE" : "UNDELEGATE";
      out.push(
        base(type, amount, {
          notes: `${t.split(".").pop()} → ${(m.validator_address ?? m.validator_dst_address ?? "") as string}`,
        }),
      );
      // La délégation sort du solde « liquide » mais reste détenue.
      if (t === MSG.delegate) addTo(delta, amount.denom, BigInt(amount.amount));
      // Annulation d'un déstaking : les tokens passent d'un compte du staking à l'autre, sans jamais
      // toucher ton solde liquide — rien à compenser (avant : comptés comme une sortie du même montant).
    }
  }

  const hadLst = [...delta].some(([d, v]) => v !== 0n && lstOfDenom(d));
  liquidStaking();

  // ── Résiduel : transferts, IBC, swaps ─────────────────────────────────
  const residual = [...delta.entries()].filter(([, v]) => v !== 0n);
  const outs = residual.filter(([, v]) => v < 0n);
  const ins = residual.filter(([, v]) => v > 0n);

  const counterparty = (dir: "in" | "out", denom: string): string | null => {
    for (const m of msgs) {
      if (m["@type"] === MSG.send) {
        if (dir === "out" && m.from_address === me) return m.to_address as string;
        if (dir === "in" && m.to_address === me) return m.from_address as string;
      }
      if (m["@type"] === MSG.ibcTransfer && dir === "out" && m.sender === me) return m.receiver as string;
    }
    // réception IBC : le vrai expéditeur est dans le paquet (fungible_token_packet), pas dans
    // l'événement transfer, dont l'émetteur est le compte d'escrow du canal (cas réel :
    // des ATOM « depuis cosmos1x54lt… », en fait envoyés depuis Osmosis)
    if (dir === "in") for (const e of events) for (const a of e.attrs) if (e.type === "fungible_token_packet" && a.receiver === me && a.sender) return a.sender;
    for (const e of events) {
      for (const a of e.attrs) {
        if (e.type === "transfer" && parseCoins(a.amount).some((c) => c.denom === denom)) {
          if (dir === "out" && a.sender === me && a.recipient) return a.recipient;
          if (dir === "in" && a.recipient === me && a.sender) return a.sender;
        }
      }
    }
    return null;
  };

  // Correspondance par adresse EXACTE : cosmos1X et osmo1X partagent la même
  // clé mais sont deux wallets distincts (un IBC entre eux est un transfert
  // interne, pas un envoi à soi-même).
  const owned = (addr: string | null) => (addr ? (ctx.ownedAccounts.get(addr) ?? null) : null);
  const myKey = accountKey(me);
  const sameKeyHint = (addr: string | null) =>
    addr && myKey && accountKey(addr) === myKey ? " Cette adresse utilise la même clé que ce wallet : ajoute-la dans Wallets pour que le transfert soit reconnu comme interne." : "";

  // plusieurs messages et un token de staking liquide : l'échange a été cherché message par message, le reste n'en est pas un
  const looksLikeSwap =
    !(hadLst && msgs.length > 1) &&
    outs.length === 1 &&
    ins.length === 1 &&
    msgs.some((m) => /swap|MsgSwap|poolmanager|gamm|execute_contract|MsgExecuteContract/i.test(m["@type"]));

  // ── Swap dont le token obtenu part directement vers une AUTRE blockchain ──
  // (Keplr / Skip / routeur Osmosis) : ton adresse dépense un token et ne reçoit
  // rien ici ; le paquet IBC émis dans la même transaction dit quel token,
  // combien, et à quelle adresse il est livré.
  const forwarded = outs.length === 1 && ins.length === 0 ? forwardedSwapOutput(events, me, msgs) : null;
  if (forwarded) {
    const [od, ov] = outs[0]!;
    const dest = forwarded.receiver;
    const destWallet = owned(dest);
    out.push(
      base("SWAP", { denom: od, amount: (-ov).toString() }, {
        counterAsset: forwarded.asset,
        counterQuantity: forwarded.quantity,
        counterWalletId: destWallet && destWallet !== ctx.walletId ? destWallet : null,
        notes: `[swap-ibc:exact] Swap : ${forwarded.quantity} ${forwarded.asset.toUpperCase()} livrés à ${dest}${destWallet ? "" : " (adresse non suivie)"}`,
      }),
    );
  } else if (looksLikeSwap) {
    const [od, ov] = outs[0]!;
    const [idn, iv] = ins[0]!;
    const r2 = toDisplay({ denom: idn, amount: iv.toString() });
    out.push(
      base("SWAP", { denom: od, amount: (-ov).toString() }, {
        counterAsset: r2.asset,
        counterQuantity: r2.qty,
        notes: `Swap ${[...types].map((t) => t.split(".").pop()).join(", ")}`,
      }),
    );
  } else {
    for (const [denom, v] of outs) {
      const to = counterparty("out", denom);
      const ownerWallet = owned(to);
      const isIbc = types.has(MSG.ibcTransfer);
      if (ownerWallet && ownerWallet !== ctx.walletId) {
        out.push(
          base("INTERNAL_TRANSFER", { denom, amount: (-v).toString() }, {
            counterWalletId: ownerWallet,
            feeKind: isIbc ? "IBC" : "NETWORK",
            notes: `Vers ${to}`,
          }),
        );
      } else if (ownerWallet === ctx.walletId) {
        // envoi à soi-même : aucun effet
      } else if (isIbc && isSwapRoute(to, msgs)) {
        // Swap via Keplr / Skip : l'ATOM part vers un contrat de routage (souvent
        // sur Osmosis) et le token acheté arrive plus tard, parfois sur une autre
        // chaîne. Marqué pour être apparié à cette arrivée (services/reconcile).
        out.push(
          base("TRANSFER_OUT", { denom, amount: (-v).toString() }, {
            status: "NEEDS_REVIEW",
            reviewReason: "Swap cross-chain probable (Keplr / Skip) : en attente du token reçu.",
            notes: `${SWAP_ROUTE_TAG} ${intentTag(swapIntent(msgs))}Vers ${to}`,
          }),
        );
      } else {
        const known = types.has(MSG.send) || isIbc;
        out.push(
          base("TRANSFER_OUT", { denom, amount: (-v).toString() }, {
            status: "NEEDS_REVIEW",
            reviewReason: known
              ? `Envoi vers ${to ?? "adresse inconnue"} : vente, paiement, ou wallet personnel non déclaré ?${sameKeyHint(to)}`
              : `Sortie non expliquée (${[...types].join(", ")})`,
            notes: to ? `Vers ${to}` : null,
          }),
        );
      }
    }
    for (const [denom, v] of ins) {
      const from = counterparty("in", denom);
      const ownerWallet = owned(from);
      if (ownerWallet) {
        // Jambe réceptrice d'un transfert interne : déjà représentée par la
        // jambe émettrice (sync de l'autre wallet). On ne la duplique pas.
        continue;
      }
      out.push(
        base("TRANSFER_IN", { denom, amount: v.toString() }, {
          status: "NEEDS_REVIEW",
          reviewReason: `Réception depuis ${from ?? "source inconnue"} : achat sur exchange, dépôt, airdrop ? Indique le coût d'acquisition.${sameKeyHint(from)}`,
          notes: from ? `Depuis ${from}` : null,
        }),
      );
    }
  }

  /**
   * Staking liquide du Hub (Moonkitt, hATOM…), message par message : une transaction peut contenir un dépôt ET un envoi sans
   * rapport. Un dépôt ou une sortie passe par des parts de staking, parfois de plusieurs validateurs : dans SON message, tout ce
   * qui est ATOM est additionné, et l'opération devient UN échange. Ce qui n'est pas prouvé reste aux règles générales.
   */
  function liquidStaking() {
    // aucun contrat appelé (envoi, rewards, vote…) : rien à chercher ici, la lecture reste aussi rapide
    if (ctx.network !== "cosmoshub" || !rawMsgs.some((m) => /MsgExec(uteContract)?$/.test(String((m as { "@type"?: string })["@type"])))) return;
    type Msg = Record<string, unknown> & { "@type": string; msg?: Record<string, unknown>; contract?: string; sender?: string };
    const WASM = "/cosmwasm.wasm.v1.MsgExecuteContract", isShareMsg = (m: Msg) => /\.Msg(TokenizeShares|RedeemTokensForShares)$/.test(m["@type"]);
    // un message = ses événements (msg_index, et authz_msg_index dans une exécution par autorisation)
    const parts: { m: Msg; ev: typeof events }[] = [];
    const pick = (i: number, k?: number) => events.map((e) => ({ type: e.type, attrs: e.attrs.filter((a) => a.msg_index === String(i) && (k === undefined || a.authz_msg_index === String(k))) })).filter((e) => e.attrs.length);
    const top = rawMsgs as unknown as Msg[], indexed = events.some((e) => e.attrs.some((a) => a.msg_index !== undefined));
    for (const [i, m] of top.entries()) {
      const inner = m["@type"] === MSG.exec && Array.isArray(m.msgs) ? (m.msgs as Msg[]) : null;
      if (inner && inner.length > 1) for (const [k, x] of inner.entries()) parts.push({ m: x, ev: pick(i, k) });
      else parts.push({ m: inner?.[0] ?? m, ev: indexed ? pick(i) : top.length === 1 ? events.filter((e) => e.type !== "tx") : [] });
    }
    const feeOf = (ev: typeof events) => (indexed || !iPayFee ? [] : myFee).filter((f) => ev.some((e) => e.type === "coin_spent" && e.attrs.some((a) => a.spender === me && a.amount === `${f.amount}${f.denom}`)));
    /** Variation de ton solde due à ce seul message, frais et rewards déjà comptés mis à part. */
    const own = (ev: typeof events) => {
      const d = new Map<string, bigint>();
      for (const e of ev) for (const a of e.attrs) {
        if (e.type === "coin_received" && a.receiver === me) for (const c of parseCoins(a.amount)) addTo(d, c.denom, BigInt(c.amount));
        if (e.type === "coin_spent" && a.spender === me) for (const c of parseCoins(a.amount)) addTo(d, c.denom, -BigInt(c.amount));
        if (e.type === "withdraw_rewards" && (a.delegator ? a.delegator === me : isSigner)) for (const c of parseCoins(a.amount)) addTo(d, c.denom, -BigInt(c.amount));
        if (e.type === "withdraw_tokenize_share_reward" && a.withdraw_address === me) for (const c of parseCoins(a.amount)) addTo(d, c.denom, -BigInt(c.amount));
      }
      for (const f of feeOf(ev)) addTo(d, f.denom, BigInt(f.amount));
      return d;
    };
    const take = (d: string, v: bigint) => { const left = (delta.get(d) ?? 0n) - v; if (left === 0n) delta.delete(d); else delta.set(d, left); };
    const abs = (v: bigint) => (v < 0n ? -v : v).toString();
    const registry = [...(ctx.moonkitt?.values() ?? [])];
    let converted = false;

    for (const { m, ev } of parts) {
      if (m["@type"] !== WASM || !ev.length) continue;
      const mine = own(ev), wasm = ev.filter((e) => e.type === "wasm").flatMap((e) => e.attrs), moved = ev.filter((e) => e.type === "transfer").flatMap((e) => e.attrs);
      const call = m.sender === me && m.msg && typeof m.msg === "object" ? m.msg : null;
      const from = (d: string) => moved.filter((a) => a.recipient === me && parseCoins(a.amount).some((c) => c.denom === d)).map((a) => a.sender!);
      const atomLeft = mine.get("uatom") ?? 0n, lsts = [...mine].filter(([d, v]) => v !== 0n && lstOfDenom(d));

      // création d'un token : frais de création et abonnement payés d'avance
      if (call?.create_lsd && MOONKITT_FACTORIES.includes(m.contract ?? "") && atomLeft < 0n && !lsts.length) {
        const order = call.create_lsd as { symbol?: unknown; bond?: unknown }, symbol = String(order.symbol ?? "").slice(0, 24);
        // engagement versé dès la création : ces ATOM deviennent des tokens bloqués, toujours à lui — pas des frais
        const int = (x: unknown) => (/^\d+$/.test(String(x ?? "")) ? BigInt(String(x)) : 0n);
        const bonded = int(order.bond), units = int(wasm.find((a) => a.action === "initial_commit")?.bond_units), denom = wasm.find((a) => a.action === "create_lsd" && a._contract_address === m.contract)?.denom ?? "";
        const kept = bonded > 0n && units > 0n && bonded <= -atomLeft && lstOfDenom(denom) ? bonded : 0n;
        if (kept) { const g = toDisplay({ denom, amount: units.toString() }); out.push(base("SWAP", { denom: "uatom", amount: kept.toString() }, { counterAsset: g.asset, counterQuantity: g.qty, notes: "Staking liquide : engagement versé à la création, bloqué dans le contrat, toujours à toi" })); }
        if (-atomLeft > kept) out.push(base("FEE", { denom: "uatom", amount: (-atomLeft - kept).toString() }, { feeKind: "OTHER", notes: `Création du token ${symbol} sur Moonkitt (frais et abonnement)` }));
        take("uatom", atomLeft);
        continue;
      }
      // engagement du créateur : bloqué dans le contrat de CE token, toujours à lui (comme une délégation)
      let bond = false;
      for (const [d, v] of lsts) {
        const econ = ctx.moonkitt?.get(d)?.econ;
        const lock = v < 0n && !!econ && !!call?.add_bond && m.contract === econ, back = v > 0n && !!econ && from(d).length > 0 && from(d).every((a) => a === econ) && !wasm.some((a) => a.action === "compound");
        if (!lock && !back) continue;
        out.push(base(lock ? "DELEGATE" : "UNDELEGATE", { denom: d, amount: abs(v) }, { notes: lock ? "Engagement Moonkitt : bloqués dans le contrat, toujours à toi" : "Engagement Moonkitt : débloqués" }));
        take(d, v); bond = true;
      }
      if (bond) continue;
      // abonnement réglé au contrat d'engagement
      if (atomLeft < 0n && !lsts.length && (call?.fund_subscription || call?.set_subscription) && registry.some((t) => t.econ === m.contract)) {
        out.push(base("FEE", { denom: "uatom", amount: abs(atomLeft) }, { feeKind: "OTHER", notes: "Abonnement Moonkitt" }));
        take("uatom", atomLeft);
        continue;
      }
      // réinvestissement des rewards d'un LST reconnu : prime de celui qui l'a lancé, ou part du créateur
      const by = new Set(wasm.filter((a) => a.action === "compound").map((a) => a._contract_address));
      const known = [...registry, ...KNOWN_LST_CONTRACTS].filter((t) => by.has(t.token));
      if (known.length && ![...mine.values()].some((v) => v < 0n)) {
        for (const [d, v] of mine) {
          const sources = known.filter((t) => d === "uatom" || d === t.denom);
          // la part du créateur est fabriquée directement sur son adresse (tf_mint) : l'expéditeur est alors un module de la chaîne
          const minted = sources.some((t) => t.denom === d) && ev.some((e) => e.type === "tf_mint" && e.attrs.some((a) => a.mint_to_address === me && parseCoins(a.amount).some((c) => c.denom === d)));
          if (v <= 0n || !(minted || (from(d).length && from(d).every((a) => sources.some((t) => a === t.token || a === t.econ))))) continue;
          out.push(base("STAKING_REWARD", { denom: d, amount: v.toString() }, { notes: isSigner ? "Prime de réinvestissement (staking liquide)" : "Part du créateur (staking liquide)" }));
          take(d, v);
        }
        continue;
      }
      // dépôt, sortie, conversion : seulement si ce message te prend l'un et te rend l'autre
      if (!lsts.length || lsts.length > 2) continue;
      const family = [...mine].filter(([d]) => d === "uatom" || isStakeShare(d));
      if (mine.size && [...mine].some(([d, v]) => v !== 0n && !lstOfDenom(d) && d !== "uatom" && !isStakeShare(d))) continue; // autre token en jeu
      let atom = family.reduce((a, [, v]) => a + v, 0n);
      const shares = stakeShares(ev); atom += shares;
      const swap = (give: Coin, get: Coin) => { const g = toDisplay(get); out.push(base("SWAP", give, { counterAsset: g.asset, counterQuantity: g.qty, notes: "Staking liquide" })); };
      if (lsts.length === 1) {
        const [d, v] = lsts[0]!;
        if (atom === 0n || atom < 0n === v < 0n) continue;
        if (v > 0n) swap({ denom: "uatom", amount: abs(atom) }, { denom: d, amount: abs(v) }); else swap({ denom: d, amount: abs(v) }, { denom: "uatom", amount: abs(atom) });
        atom = 0n;
      } else {
        const [give, get] = lsts[0]![1] < 0n ? [lsts[0]!, lsts[1]!] : [lsts[1]!, lsts[0]!];
        // contrepartie supplémentaire en ATOM : pas un échange simple (miettes rendues par la conversion admises)
        if (give[1] > 0n || get[1] < 0n || atom < 0n || atom > 10_000n) continue;
        swap({ denom: give[0], amount: abs(give[1]) }, { denom: get[0], amount: abs(get[1]) });
      }
      for (const [d, v] of [...lsts, ...family]) take(d, v);
      if (atom !== 0n) addTo(delta, "uatom", atom); // miettes : expliquées plus bas
      converted = true;
    }
    // parts de staking créées ou rendues à côté d'un dépôt ou d'une sortie : tes ATOM changent de forme, rien de plus
    if (converted) for (const { m, ev } of parts) if (isShareMsg(m)) {
      const d = own(ev), net = [...d].filter(([x]) => isStakeShare(x)).reduce((a, [, v]) => a + v, 0n) + stakeShares(ev);
      if (net === 0n) for (const [x, v] of d) if (isStakeShare(x)) take(x, v);
    }
  }
  /** Parts créées depuis TON staking (−) ou rendues à ton staking (+) : elles étaient, ou restent, à toi. */
  function stakeShares(ev: typeof events): bigint {
    let n = 0n;
    for (const e of ev) for (const a of e.attrs) if (a.delegator === me) {
      if (e.type === "tokenize_shares") for (const c of parseCoins(a.tokenized_shares)) if (isStakeShare(c.denom)) n -= BigInt(c.amount);
      if (e.type === "redeem_shares") for (const c of parseCoins(a.amount)) if (isStakeShare(c.denom)) n += BigInt(c.amount);
    }
    return n;
  }

  // ── Rattachement des frais ────────────────────────────────────────────
  if (myFee.length) {
    const f = myFee[0]!;
    const d = toDisplay(f);
    const carrier = out.find((t) => t.type !== "STAKING_REWARD" && t.type !== "FEE") ?? null;
    if (carrier) {
      carrier.feeAsset = d.asset;
      carrier.feeAmount = d.qty;
      carrier.feeKind = carrier.feeKind ?? "GAS";
      for (const extra of myFee.slice(1)) out.push(base("FEE", extra, { feeKind: "GAS" }));
    } else {
      for (const fc of myFee) out.push(base("FEE", fc, { feeKind: "GAS", notes: "Frais de transaction" }));
    }
  }

  // Opération faite pour toi par un robot (REStake : MsgExec) qui paie lui-même les frais :
  // affichés pour information (« payés par le validateur »), jamais comptés pour toi
  if (!iPayFee && types.has(MSG.exec) && fees.some((f) => f.amount !== "0")) {
    const shown = out.find((t) => t.type !== "STAKING_REWARD") ?? out[0];
    const f = toDisplay(fees.find((x) => x.amount !== "0")!);
    if (shown && !f.asset.startsWith("unknown:")) shown.notes = [shown.notes, `[frais-tiers:${f.qty} ${f.asset}]`].filter(Boolean).join(" ");
  }

  // Réception livrée par un routeur de swap (contrat, adresse longue) : c'est
  // l'arrivée d'un swap — reliée à son départ si celui-ci est suivi.
  const recvFromContract = events.some((e) => e.type === "recv_packet" && e.attrs.some((a) => {
    try {
      const pd = JSON.parse(a.packet_data ?? "{}") as { sender?: string };
      return !!pd.sender && pd.sender.length > 50;
    } catch {
      return false;
    }
  }));
  if (recvFromContract) for (const t of out) if (t.type === "TRANSFER_IN") t.notes = `[swap-arrival] Arrivée d'un swap${t.notes ? ` — ${t.notes}` : ""}`;
  tagIbcPackets(out, events);
  return { transactions: out, unknownDenoms: [...unknown] };
}

/** Clés « canal/séquence » des paquets IBC d'un type d'événement (send_packet, acknowledge_packet). */
function ibcKeys(events: Array<{ type: string; attrs: Attr[] }>, type: string): string[] {
  const keys = new Set<string>();
  for (const e of events) if (e.type === type) for (const a of e.attrs) if (a.packet_src_channel && a.packet_sequence) keys.add(`${a.packet_src_channel}/${a.packet_sequence}`);
  return [...keys];
}

/**
 * Lien EXACT entre un envoi de swap (Skip, Keplr) et son arrivée : l'envoi note le numéro de son
 * paquet IBC ; la transaction qui rapporte l'accusé de réception de ce paquet livre aussi le token
 * acheté (swap Osmosis via IBC hooks). Sans ce lien, deux swaps proches étaient croisés (ex. :
 * un petit envoi apparié à l'arrivée du gros swap suivant).
 */
export function tagIbcPackets(out: Transaction[], events: Array<{ type: string; attrs: Attr[] }>) {
  const sent = ibcKeys(events, "send_packet");
  const acked = ibcKeys(events, "acknowledge_packet");
  for (const t of out) {
    if (t.type === "TRANSFER_OUT" && sent.length && (t.notes ?? "").includes(SWAP_ROUTE_TAG)) t.notes = `${t.notes} [ibc-seq:${sent.join(",")}]`;
    // un relais peut rapporter beaucoup d'accusés d'un coup : au-delà de 30, rien de fiable à noter
    if (t.type === "TRANSFER_IN" && acked.length && acked.length <= 30) t.notes = [t.notes, `[ibc-ack:${acked.join(",")}]`].filter(Boolean).join(" ");
  }
}

/** Clés de paquets notées par `tagIbcPackets` (vide si absentes). */
export function ibcTag(notes: string | null | undefined, kind: "seq" | "ack"): string[] {
  const m = new RegExp(`\\[ibc-${kind}:([^\\]]+)\\]`).exec(notes ?? "");
  return m ? m[1]!.split(",") : [];
}
