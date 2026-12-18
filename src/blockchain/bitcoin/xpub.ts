/**
 * Clé publique étendue Bitcoin (xpub / ypub / zpub d'un compte Ledger, Electrum…) : dérivation
 * des adresses du compte, en lecture seule. Aucune dépendance : secp256k1, RIPEMD-160, base58 et
 * bech32 écrits ici, SHA-256 et HMAC-SHA512 par Web Crypto (navigateur, WebView, Node).
 *
 * Une clé étendue de COMPTE (m/84'/0'/0' pour du native segwit) donne les adresses de réception
 * (…/0/i) et de rendu de monnaie (…/1/i) sans aucune clé privée.
 */

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export type AddressKind = "p2wpkh" | "p2sh-p2wpkh" | "p2pkh" | "p2tr";

export function isExtendedKey(s: string): boolean {
  return /^[xyzXYZ]pub[1-9A-HJ-NP-Za-km-z]{100,112}$/.test(s.trim());
}

/** Type d'adresse suggéré par le préfixe (zpub : native segwit, ypub : segwit imbriqué). xpub : à deviner. */
export function kindsFor(key: string): AddressKind[] {
  const p = key.trim().slice(0, 4).toLowerCase();
  if (p === "zpub") return ["p2wpkh"];
  if (p === "ypub") return ["p2sh-p2wpkh"];
  // Ledger Live affiche « xpub » même pour un compte native segwit (cas réel) : essayé en premier ;
  // puis Taproot (bc1p…, comptes « Taproot » de Ledger Live), puis les anciens formats
  return ["p2wpkh", "p2tr", "p2pkh", "p2sh-p2wpkh"];
}

// ── utilitaires octets ───────────────────────────────────────────────────
const concat = (...a: Uint8Array[]) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
const toBig = (b: Uint8Array) => b.reduce((n, x) => (n << 8n) | BigInt(x), 0n);
const fromBig = (n: bigint, len: number) => { const out = new Uint8Array(len); for (let i = len - 1; i >= 0; i--) { out[i] = Number(n & 0xffn); n >>= 8n; } return out; };

async function sha256(b: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", b as unknown as ArrayBuffer));
}
async function hmac512(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key as unknown as ArrayBuffer, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data as unknown as ArrayBuffer));
}

// ── base58check ──────────────────────────────────────────────────────────
function b58decode(s: string): Uint8Array {
  let n = 0n;
  for (const c of s) { const v = B58.indexOf(c); if (v < 0) throw new Error("caractère base58 invalide"); n = n * 58n + BigInt(v); }
  const bytes: number[] = [];
  while (n > 0n) { bytes.unshift(Number(n & 0xffn)); n >>= 8n; }
  for (const c of s) { if (c !== "1") break; bytes.unshift(0); }
  return new Uint8Array(bytes);
}
function b58encode(b: Uint8Array): string {
  let n = toBig(b), s = "";
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const x of b) { if (x !== 0) break; s = "1" + s; }
  return s;
}
async function b58check(payload: Uint8Array): Promise<string> {
  const c = (await sha256(await sha256(payload))).slice(0, 4);
  return b58encode(concat(payload, c));
}

// ── RIPEMD-160 ───────────────────────────────────────────────────────────
const RL = [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,7,4,13,1,10,6,15,3,12,0,9,5,2,14,11,8,3,10,14,4,9,15,8,1,2,7,0,6,13,11,5,12,1,9,11,10,0,8,12,4,13,3,7,15,14,5,6,2,4,0,5,9,7,12,2,10,14,1,3,8,11,6,15,13];
const RR = [5,14,7,0,9,2,11,4,13,6,15,8,1,10,3,12,6,11,3,7,0,13,5,10,14,15,8,12,4,9,1,2,15,5,1,3,7,14,6,9,11,8,12,2,10,0,4,13,8,6,4,1,3,11,15,0,5,12,2,13,9,7,10,14,12,15,10,4,1,5,8,7,6,2,13,14,0,3,9,11];
const SL = [11,14,15,12,5,8,7,9,11,13,14,15,6,7,9,8,7,6,8,13,11,9,7,15,7,12,15,9,11,7,13,12,11,13,6,7,14,9,13,15,14,8,13,6,5,12,7,5,11,12,14,15,14,15,9,8,9,14,5,6,8,6,5,12,9,15,5,11,6,8,13,12,5,12,13,14,11,8,5,6];
const SR = [8,9,9,11,13,15,15,5,7,7,8,11,14,14,12,6,9,13,15,7,12,8,9,11,7,7,12,7,6,15,13,11,9,7,15,11,8,6,6,14,12,13,5,14,13,13,7,5,15,5,8,11,14,14,6,14,6,9,12,9,12,5,15,8,8,5,12,9,12,5,14,6,8,13,6,5,15,13,11,11];
const KL = [0x00000000, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xa953fd4e];
const KR = [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0x7a6d76e9, 0x00000000];
const rotl = (x: number, n: number) => ((x << n) | (x >>> (32 - n))) >>> 0;
const fr = (j: number, x: number, y: number, z: number) =>
  j < 16 ? x ^ y ^ z : j < 32 ? (x & y) | (~x & z) : j < 48 ? (x | ~y) ^ z : j < 64 ? (x & z) | (y & ~z) : x ^ (y | ~z);

export function ripemd160(msg: Uint8Array): Uint8Array {
  const ml = msg.length;
  const padLen = ((ml + 8) >> 6) * 64 + 64;
  const m = new Uint8Array(padLen);
  m.set(msg); m[ml] = 0x80;
  const bits = BigInt(ml) * 8n;
  for (let i = 0; i < 8; i++) m[padLen - 8 + i] = Number((bits >> BigInt(8 * i)) & 0xffn);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const X = new Array<number>(16);
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) X[i] = (m[off + 4 * i]! | (m[off + 4 * i + 1]! << 8) | (m[off + 4 * i + 2]! << 16) | (m[off + 4 * i + 3]! << 24)) >>> 0;
    let al = h0, bl = h1, cl = h2, dl = h3, el = h4, ar = h0, br = h1, cr = h2, dr = h3, er = h4;
    for (let j = 0; j < 80; j++) {
      const r = j >> 4;
      let t = (rotl((al + fr(j, bl, cl, dl) + X[RL[j]!]! + KL[r]!) >>> 0, SL[j]!) + el) >>> 0;
      al = el; el = dl; dl = rotl(cl, 10); cl = bl; bl = t;
      t = (rotl((ar + fr(79 - j, br, cr, dr) + X[RR[j]!]! + KR[r]!) >>> 0, SR[j]!) + er) >>> 0;
      ar = er; er = dr; dr = rotl(cr, 10); cr = br; br = t;
    }
    const t = (h1 + cl + dr) >>> 0;
    h1 = (h2 + dl + er) >>> 0; h2 = (h3 + el + ar) >>> 0; h3 = (h4 + al + br) >>> 0; h4 = (h0 + bl + cr) >>> 0; h0 = t;
  }
  const out = new Uint8Array(20);
  [h0, h1, h2, h3, h4].forEach((h, i) => { for (let k = 0; k < 4; k++) out[4 * i + k] = (h >>> (8 * k)) & 0xff; });
  return out;
}

const hash160 = async (b: Uint8Array) => ripemd160(await sha256(b));

// ── secp256k1 (points publics seulement) ─────────────────────────────────
const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G: Pt = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];
type Pt = [bigint, bigint] | null;
const mod = (a: bigint, m = P) => ((a % m) + m) % m;
function inv(a: bigint, m = P): bigint {
  let [lo, hi] = [mod(a, m), m], [x0, x1] = [1n, 0n];
  while (lo > 1n) { const q = hi / lo; [lo, hi] = [hi - q * lo, lo]; [x0, x1] = [x1 - q * x0, x0]; }
  return mod(x0, m);
}
function add(a: Pt, b: Pt): Pt {
  if (!a) return b; if (!b) return a;
  if (a[0] === b[0]) { if (mod(a[1] + b[1]) === 0n) return null; const l = mod(3n * a[0] * a[0] * inv(2n * a[1])); const x = mod(l * l - 2n * a[0]); return [x, mod(l * (a[0] - x) - a[1])]; }
  const l = mod((b[1] - a[1]) * inv(b[0] - a[0])); const x = mod(l * l - a[0] - b[0]);
  return [x, mod(l * (a[0] - x) - a[1])];
}
function mul(k: bigint, p: Pt): Pt { let r: Pt = null, q = p; while (k > 0n) { if (k & 1n) r = add(r, q); q = add(q, q); k >>= 1n; } return r; }
function powmod(b: bigint, e: bigint, m = P): bigint { let r = 1n; b = mod(b, m); while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
function decompress(b: Uint8Array): Pt {
  const x = toBig(b.slice(1));
  let y = powmod(mod(x * x * x + 7n), (P + 1n) / 4n);
  if ((y & 1n) !== BigInt(b[0]! & 1)) y = P - y;
  return [x, y];
}
const compress = (p: Pt) => concat(new Uint8Array([(p![1] & 1n) ? 3 : 2]), fromBig(p![0], 32));

// ── bech32 (segwit v0) ───────────────────────────────────────────────────
const CH = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(v: number[]) { const g = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]; let c = 1; for (const x of v) { const b = c >> 25; c = ((c & 0x1ffffff) << 5) ^ x; for (let i = 0; i < 5; i++) if ((b >> i) & 1) c ^= g[i]!; } return c; }
/** Adresse segwit : v0 (bech32) ou v1 Taproot (bech32m, BIP350). */
function segwit(prog: Uint8Array, version: 0 | 1 = 0): string {
  const data: number[] = [version]; let acc = 0, bits = 0;
  for (const x of prog) { acc = (acc << 8) | x; bits += 8; while (bits >= 5) { bits -= 5; data.push((acc >> bits) & 31); } }
  if (bits) data.push((acc << (5 - bits)) & 31);
  const hrp = "bc", hx = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat([0], [...hrp].map((c) => c.charCodeAt(0) & 31));
  const pm = polymod([...hx, ...data, 0, 0, 0, 0, 0, 0]) ^ (version === 0 ? 1 : 0x2bc830a3);
  const chk = [0, 1, 2, 3, 4, 5].map((i) => (pm >> (5 * (5 - i))) & 31);
  return hrp + "1" + [...data, ...chk].map((d) => CH[d]).join("");
}

/** Taproot (BIP86) : clé interne à y pair, ajustée par H_TapTweak(x) · G ; l'adresse porte x(Q). */
async function taproot(pub: Uint8Array): Promise<string> {
  let p = decompress(pub)!;
  if (p[1] & 1n) p = [p[0], P - p[1]];
  const tag = await sha256(new TextEncoder().encode("TapTweak"));
  const t = toBig(await sha256(concat(tag, tag, fromBig(p[0], 32))));
  if (t >= N) throw new Error("dérivation Taproot invalide");
  const q = add(p, mul(t, G));
  return segwit(fromBig(q![0], 32), 1);
}

// ── clé étendue ──────────────────────────────────────────────────────────
interface Node { key: Uint8Array; chain: Uint8Array }

export async function parseExtendedKey(s: string): Promise<Node> {
  const raw = b58decode(s.trim());
  if (raw.length !== 82) throw new Error("clé étendue invalide (longueur)");
  const body = raw.slice(0, 78);
  const chk = (await sha256(await sha256(body))).slice(0, 4);
  if (chk.some((x, i) => x !== raw[78 + i])) throw new Error("clé étendue invalide (somme de contrôle)");
  const key = body.slice(45, 78);
  if (key[0] !== 2 && key[0] !== 3) throw new Error("ce n'est pas une clé PUBLIQUE étendue");
  return { key, chain: body.slice(13, 45) };
}

async function child(n: Node, i: number): Promise<Node> {
  const I = await hmac512(n.chain, concat(n.key, fromBig(BigInt(i), 4)));
  const il = toBig(I.slice(0, 32));
  if (il >= N) throw new Error("dérivation invalide");
  const pt = add(mul(il, G), decompress(n.key));
  return { key: compress(pt), chain: I.slice(32) };
}

async function addressOf(pub: Uint8Array, kind: AddressKind): Promise<string> {
  if (kind === "p2tr") return taproot(pub);
  const h = await hash160(pub);
  if (kind === "p2wpkh") return segwit(h);
  if (kind === "p2pkh") return b58check(concat(new Uint8Array([0x00]), h));
  return b58check(concat(new Uint8Array([0x05]), await hash160(concat(new Uint8Array([0x00, 0x14]), h))));
}

/** Dérive les adresses d'une branche (0 : réception, 1 : rendu de monnaie), à partir d'un index. */
export async function deriveAddresses(key: string, kind: AddressKind, branch: 0 | 1, from: number, count: number): Promise<string[]> {
  const b = await child(await parseExtendedKey(key), branch);
  const out: string[] = [];
  for (let i = from; i < from + count; i++) out.push(await addressOf((await child(b, i)).key, kind));
  return out;
}
