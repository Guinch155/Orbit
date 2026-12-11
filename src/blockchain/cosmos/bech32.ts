/**
 * Bech32 (BIP-173) — décodage/encodage d'adresses Cosmos.
 *
 * Utile pour :
 *  - valider une adresse saisie ;
 *  - reconnaître qu'une adresse osmo1… et une adresse cosmos1… sont le MÊME
 *    compte (même clé) → transfert IBC interne, pas un retrait ;
 *  - dériver les adresses des comptes de module (bonded pool, fee collector…)
 *    pour n'importe quelle chaîne Cosmos SDK.
 */
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const b = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((b >>> i) & 1) chk ^= GEN[i]!;
  }
  return chk >>> 0;
}
const hrpExpand = (hrp: string) => [
  ...[...hrp].map((c) => c.charCodeAt(0) >> 5),
  0,
  ...[...hrp].map((c) => c.charCodeAt(0) & 31),
];

function convertBits(data: ArrayLike<number>, from: number, to: number, pad: boolean): number[] | null {
  let acc = 0,
    bits = 0;
  const out: number[] = [];
  const maxv = (1 << to) - 1;
  for (let i = 0; i < data.length; i++) {
    const v = data[i]!;
    if (v < 0 || v >> from) return null;
    acc = (acc << from) | v;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & maxv);
    }
  }
  if (pad) {
    if (bits > 0) out.push((acc << (to - bits)) & maxv);
  } else if (bits >= from || ((acc << (to - bits)) & maxv)) return null;
  return out;
}

export function bech32Decode(addr: string): { prefix: string; bytes: Uint8Array } | null {
  if (addr.length < 8 || addr.length > 90) return null;
  if (addr !== addr.toLowerCase() && addr !== addr.toUpperCase()) return null;
  const s = addr.toLowerCase();
  const pos = s.lastIndexOf("1");
  if (pos < 1 || pos + 7 > s.length) return null;
  const prefix = s.slice(0, pos);
  const data: number[] = [];
  for (const c of s.slice(pos + 1)) {
    const d = CHARSET.indexOf(c);
    if (d === -1) return null;
    data.push(d);
  }
  if (polymod([...hrpExpand(prefix), ...data]) !== 1) return null;
  const bytes = convertBits(data.slice(0, -6), 5, 8, false);
  return bytes ? { prefix, bytes: Uint8Array.from(bytes) } : null;
}

export function bech32Encode(prefix: string, bytes: ArrayLike<number>): string {
  const data = convertBits(bytes, 8, 5, true)!;
  const values = [...hrpExpand(prefix), ...data, 0, 0, 0, 0, 0, 0];
  const mod = polymod(values) ^ 1;
  const checksum = Array.from({ length: 6 }, (_, i) => (mod >> (5 * (5 - i))) & 31);
  return prefix + "1" + [...data, ...checksum].map((d) => CHARSET[d]).join("");
}

/** Convertit une adresse vers un autre préfixe (même compte). */
export function convertPrefix(addr: string, prefix: string): string | null {
  const d = bech32Decode(addr);
  return d ? bech32Encode(prefix, d.bytes) : null;
}

/** Clé de compte indépendante de la chaîne (hex des octets). */
export function accountKey(addr: string): string | null {
  const d = bech32Decode(addr);
  return d ? [...d.bytes].map((b) => b.toString(16).padStart(2, "0")).join("") : null;
}

export function isValidCosmosAddress(addr: string, prefix?: string): boolean {
  const d = bech32Decode(addr);
  return !!d && (prefix === undefined || d.prefix === prefix) && (d.bytes.length === 20 || d.bytes.length === 32);
}

/** Adresse d'un compte de module Cosmos SDK : sha256(nom)[0:20]. */
export async function moduleAddress(prefix: string, moduleName: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(moduleName));
  return bech32Encode(prefix, new Uint8Array(digest).slice(0, 20));
}
