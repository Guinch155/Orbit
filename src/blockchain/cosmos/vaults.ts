import { orRecord } from "../../services/errors";
import type { FetchFn } from "../common/connector";
import { moonkittDenom } from "./lst";

/**
 * Valorisation des parts de vaults CosmWasm (ex. vaults Inflow de Hydro sur
 * le Cosmos Hub). Une part est un token « factory/{contrat}/{nom} » créé par
 * le contrat du vault ; sa valeur = ce que le vault rendrait si on la
 * rachetait, exprimée dans le token déposé (USDC, ATOM…).
 *
 * Les noms exacts des requêtes varient d'un contrat à l'autre. Plutôt que de
 * les supposer, on les DÉCOUVRE : un contrat CosmWasm qui reçoit une requête
 * inconnue répond « unknown variant `x`, expected one of `a`, `b`… ». On
 * essaie ensuite, dans l'ordre, les requêtes standard de conversion
 * parts → actifs, puis le ratio actifs totaux / parts totales.
 */

export interface VaultQuote {
  contract: string;
  label: string | null;
  /** Dénomination du token déposé (si trouvée dans la config du contrat). */
  depositDenom: string | null;
  /** Montant du token déposé, en unités de base, pour `sharesBase` parts. */
  assetsBase: bigint;
  sharesBase: bigint;
  method: string;
}

const SHARE_TO_ASSET = [/shares?_equivalent_value/, /convert_to_assets/, /preview_redeem/, /shares?_value/, /redeem_value/, /assets?_for_shares/];
const POOL_INFO = [/pool_info/, /vault_info/, /^state$/, /total_assets/, /^info$/];
const CONFIG = [/^config$/, /^vault_config$/, /^params$/];

const b64 = (o: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))));

export class CosmwasmVaultClient {
  /** Explication du dernier échec de valorisation (affichée dans l'interface). */
  lastDiagnostic = "";
  constructor(
    private fetchFn: FetchFn,
    private endpoints: string[],
  ) {}

  /** Requête « smart » ; renvoie { ok, data } ou { ok:false, error } sans lever. */
  async smart(contract: string, msg: unknown): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
    let last = "aucun nœud joignable";
    for (const base of this.endpoints) {
      try {
        // 10 s au plus par nœud : une chaîne en pause (nœuds qui ne répondent plus) ne bloque rien
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10_000);
        let res: Response, text: string;
        try {
          res = await this.fetchFn(`${base.replace(/\/$/, "")}/cosmwasm/wasm/v1/contract/${contract}/smart/${b64(msg)}`, { signal: ctrl.signal } as never);
          text = await res.text();
        } finally { clearTimeout(timer); }
        let body: { data?: unknown; message?: string } = {};
        try {
          body = JSON.parse(text);
        } catch {
          /* corps non JSON */
        }
        if (res.ok) return { ok: true, data: body.data };
        last = body.message ?? text.slice(0, 300);
        // Erreur du contrat (requête refusée) : inutile d'essayer un autre nœud
        if (/unknown variant|parsing|missing field|query wasm contract failed|not found/i.test(last)) return { ok: false, error: last };
      } catch (e) {
        last = (e as Error).message;
      }
    }
    return { ok: false, error: last };
  }

  async label(contract: string): Promise<string | null> {
    for (const base of this.endpoints) {
      try {
        const res = await this.fetchFn(`${base.replace(/\/$/, "")}/cosmwasm/wasm/v1/contract/${contract}`);
        if (!res.ok) continue;
        const j = (await res.json()) as { contract_info?: { label?: string } };
        return j.contract_info?.label ?? null;
      } catch {
        /* nœud suivant */
      }
    }
    return null;
  }

  /** Liste des requêtes acceptées par le contrat (via le message d'erreur). */
  async discover(contract: string): Promise<string[]> {
    const r = await this.smart(contract, { portfoliox_probe: {} });
    if (r.ok) return [];
    this.lastDiagnostic = `Réponse du contrat : ${r.error.slice(0, 300)}`;
    const m = /expected (?:one of )?(.+?)(?::|$)/.exec(r.error);
    return m ? [...m[1]!.matchAll(/`([a-z0-9_]+)`/g)].map((x) => x[1]!) : [];
  }

  async quote(contract: string, shareDenom: string, sharesBase: bigint): Promise<VaultQuote | null> {
    // Moonkitt : le créateur du denom est l'USINE ; le taux se lit sur le contrat du token, qu'elle indique
    const mk = moonkittDenom(shareDenom);
    if (mk) {
      const rec = await this.smart(mk.factory, { lsd: { subdenom: mk.sub } });
      const d = rec.ok ? (rec.data as { address?: string; denom?: string } | null) : null;
      if (!d?.address || d.denom !== shareDenom) { this.lastDiagnostic = rec.ok ? "Token absent du registre Moonkitt" : `Registre Moonkitt : ${rec.error.slice(0, 200)}`; return null; }
      const r = await this.smart(d.address, { rate: {} }), rate = r.ok ? pickRate(r.data) : null;
      if (rate === null) { this.lastDiagnostic = r.ok ? "Taux Moonkitt illisible" : `Taux Moonkitt : ${r.error.slice(0, 200)}`; return null; }
      return { contract: d.address, label: null, depositDenom: "uatom", assetsBase: (rate * sharesBase) / 10n ** 18n, sharesBase, method: "rate (taux de change)" };
    }
    const variants = await this.discover(contract);
    const label = await this.label(contract).catch(orRecord("vaults.ts:90", null));
    const depositDenom = await this.findDepositDenom(contract, variants, shareDenom);
    const shares = sharesBase.toString();

    // 1) conversion directe parts → actifs
    const direct = [
      ...variants.filter((v) => SHARE_TO_ASSET.some((re) => re.test(v))),
      ...(variants.length === 0 ? ["shares_equivalent_value", "convert_to_assets", "preview_redeem"] : []),
    ];
    for (const v of direct) {
      for (const arg of [{ shares }, { amount: shares }, { shares_amount: shares }]) {
        const r = await this.smart(contract, { [v]: arg });
        if (!r.ok) {
          if (/missing field|unknown field/i.test(r.error)) continue;
          break;
        }
        const n = pickAmount(r.data, ["amount", "value", "assets", "equivalent"]);
        if (n !== null) return { contract, label, depositDenom, assetsBase: n, sharesBase, method: v };
      }
    }

    // 1 bis) LST à taux de change (ex. hATOM de Hydro : requête `state` → exchange_rate = ATOM par hATOM)
    for (const v of [...variants.filter((x) => /^rate$|exchange_rate|redemption_rate|^state$/.test(x)), ...(variants.length === 0 ? ["state"] : [])]) {
      const r = await this.smart(contract, { [v]: {} });
      if (!r.ok) continue;
      const rate = pickRate(r.data);
      if (rate !== null) return { contract, label, depositDenom: depositDenom ?? findString(r.data, /bond_denom|underlying_denom/, shareDenom), assetsBase: (rate * sharesBase) / 10n ** 18n, sharesBase, method: `${v} (taux de change)` };
    }

    // 2) ratio actifs totaux / parts totales
    for (const v of [...variants.filter((x) => POOL_INFO.some((re) => re.test(x))), ...(variants.length === 0 ? ["pool_info"] : [])]) {
      const r = await this.smart(contract, { [v]: {} });
      if (!r.ok) continue;
      const total = pickKey(r.data, /total_(pool_)?(value|assets)|tvl|total_deposit/);
      const supply = pickKey(r.data, /total_shares|shares_issued|share_supply|total_supply/);
      if (total !== null && supply !== null && supply > 0n) {
        return { contract, label, depositDenom, assetsBase: (total * sharesBase) / supply, sharesBase, method: `${v} (ratio)` };
      }
    }
    this.lastDiagnostic = variants.length
      ? `Requêtes proposées par le contrat : ${variants.join(", ")} — aucune ne donne la valeur d'une part`
      : this.lastDiagnostic || "Le contrat n'a pas répondu";
    return null;
  }

  private async findDepositDenom(contract: string, variants: string[], shareDenom: string): Promise<string | null> {
    for (const v of [...variants.filter((x) => CONFIG.some((re) => re.test(x))), ...(variants.length === 0 ? ["config"] : [])]) {
      const r = await this.smart(contract, { [v]: {} });
      if (!r.ok) continue;
      const d = findString(r.data, /deposit_denom|deposit_token|underlying|base_denom|bond_denom|atom_denom|^denom$/, shareDenom);
      if (d) return d;
    }
    return null;
  }
}

// ─────────────────────────── extraction JSON ─────────────────────────────

const num = (x: unknown): bigint | null => {
  if (typeof x === "number" && Number.isFinite(x) && x >= 0) return BigInt(Math.floor(x));
  if (typeof x === "string" && /^\d+$/.test(x)) return BigInt(x);
  return null;
};

/** Montant dans une réponse : nombre/chaîne direct, ou champ préféré. */
export function pickAmount(data: unknown, preferred: string[]): bigint | null {
  const direct = num(data);
  if (direct !== null) return direct;
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    for (const k of Object.keys(o)) if (preferred.some((p) => k.includes(p))) {
      const n = num(o[k]) ?? (o[k] && typeof o[k] === "object" ? pickAmount(o[k], preferred) : null);
      if (n !== null) return n;
    }
    const nums = Object.values(o).map(num).filter((x): x is bigint => x !== null);
    if (nums.length === 1) return nums[0]!;
  }
  return null;
}

/** Taux de change décimal (« 1.002072… ») d'un LST, en 18 décimales ; null si absent ou aberrant. */
export function pickRate(data: unknown): bigint | null {
  const dec = (x: unknown): bigint | null => {
    if (typeof x !== "string" || !/^\d+(\.\d+)?$/.test(x)) return null;
    const [i, f = ""] = x.split(".");
    const v = BigInt(i!) * 10n ** 18n + BigInt((f + "0".repeat(18)).slice(0, 18));
    // un taux de LST reste proche de 1 (0,5 à 5) : sinon ce n'est pas un taux
    return v >= 5n * 10n ** 17n && v <= 5n * 10n ** 18n ? v : null;
  };
  if (typeof data === "string") return dec(data);
  if (!data || typeof data !== "object") return null;
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (/^(exchange_|redemption_)?rate$|^atom_per_[a-z]+$/.test(k)) { const r = dec(v); if (r !== null) return r; }
    if (v && typeof v === "object" && !Array.isArray(v)) { const r = pickRate(v); if (r !== null) return r; }
  }
  return null;
}

function pickKey(data: unknown, re: RegExp): bigint | null {
  if (!data || typeof data !== "object") return null;
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (re.test(k)) {
      const n = num(v) ?? (v && typeof v === "object" ? pickAmount(v, ["amount", "value"]) : null);
      if (n !== null) return n;
    }
    if (v && typeof v === "object") {
      const n = pickKey(v, re);
      if (n !== null) return n;
    }
  }
  return null;
}

function findString(data: unknown, re: RegExp, exclude: string): string | null {
  if (!data || typeof data !== "object") return null;
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (re.test(k) && typeof v === "string" && v !== exclude && !/^cosmos1|^neutron1/.test(v)) return v;
    if (v && typeof v === "object") {
      const s = findString(v, re, exclude);
      if (s) return s;
    }
  }
  return null;
}

/** Déduit le contrat créateur d'un denom factory/{contrat}/{nom}. */
export function factoryCreator(denom: string): string | null {
  const m = /^factory\/([a-z0-9]+1[a-z0-9]{38,})\//.exec(denom);
  return m ? m[1]! : null;
}
