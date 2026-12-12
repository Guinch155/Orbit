/**
 * Dec — arithmétique décimale exacte en virgule fixe (BigInt, 18 décimales).
 *
 * Pourquoi : les `number` JavaScript (IEEE-754) produisent des erreurs du type
 * 0.1 + 0.2 = 0.30000000000000004. Sur 100 000 transactions, ces erreurs
 * s'accumulent et faussent cost basis et P&L. Toutes les quantités, prix et
 * montants du moteur passent donc par Dec. Les valeurs sont sérialisées en
 * TEXT dans SQLite pour ne jamais perdre de précision.
 *
 * 18 décimales couvrent les tokens EVM (18 décimales) et les prix de tokens
 * très faiblement valorisés. Les divisions arrondissent au plus proche
 * (half-even) au 18e chiffre.
 */
const SCALE = 18n;
const ONE = 10n ** SCALE;

export type DecInput = Dec | string | number | bigint;

export class Dec {
  /** Valeur entière = valeur réelle × 10^18 */
  private constructor(readonly raw: bigint) {}

  static readonly ZERO = new Dec(0n);
  static readonly ONE = new Dec(ONE);

  static fromRaw(raw: bigint): Dec {
    return new Dec(raw);
  }

  static from(v: DecInput | null | undefined): Dec {
    if (v instanceof Dec) return v;
    if (v === null || v === undefined) throw new Error("Dec.from: valeur nulle");
    if (typeof v === "bigint") return new Dec(v * ONE);
    if (typeof v === "number") {
      if (!Number.isFinite(v)) throw new Error(`Dec.from: nombre invalide ${v}`);
      // toString peut produire une notation exponentielle ; on la normalise.
      return Dec.parse(numberToPlainString(v));
    }
    return Dec.parse(v);
  }

  /** Version tolérante : renvoie null au lieu de lever une erreur. */
  static tryFrom(v: DecInput | null | undefined): Dec | null {
    if (v === null || v === undefined || v === "") return null;
    try {
      return Dec.from(v);
    } catch {
      return null;
    }
  }

  /**
   * Cache des textes déjà lus : chaque recalcul relit les mêmes montants (des dizaines de milliers
   * de chaînes) ; un Dec est immuable, on peut donc rendre le même objet. Vidé au-delà de 100 000.
   */
  private static cache = new Map<string, Dec>();
  private static parse(input: string): Dec {
    const hit = Dec.cache.get(input);
    if (hit) return hit;
    const d = Dec.parseUncached(input);
    if (Dec.cache.size >= 100_000) Dec.cache.clear();
    Dec.cache.set(input, d);
    return d;
  }
  private static parseUncached(input: string): Dec {
    const s = input.trim();
    const m = /^([+-])?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s);
    if (!m || (m[2] === "" && (m[3] === undefined || m[3] === ""))) {
      throw new Error(`Dec.parse: format invalide "${input}"`);
    }
    const neg = m[1] === "-";
    let intPart = m[2] || "0";
    let frac = m[3] ?? "";
    const exp = m[4] ? parseInt(m[4], 10) : 0;
    if (exp > 0) {
      const shift = frac.slice(0, exp).padEnd(exp, "0");
      intPart = intPart + shift;
      frac = frac.slice(exp);
    } else if (exp < 0) {
      const n = -exp;
      const padded = intPart.padStart(n + 1, "0");
      frac = padded.slice(padded.length - n) + frac;
      intPart = padded.slice(0, padded.length - n);
    }
    // arrondi half-even si plus de 18 décimales
    let fracScaled = frac.slice(0, Number(SCALE)).padEnd(Number(SCALE), "0");
    let raw = BigInt(intPart) * ONE + BigInt(fracScaled);
    const rest = frac.slice(Number(SCALE));
    if (rest.length > 0 && /[1-9]/.test(rest)) {
      const first = rest.charCodeAt(0) - 48;
      const tail = /[1-9]/.test(rest.slice(1));
      if (first > 5 || (first === 5 && (tail || raw % 2n === 1n))) raw += 1n;
    }
    return new Dec(neg ? -raw : raw);
  }

  add(o: DecInput): Dec {
    return new Dec(this.raw + Dec.from(o).raw);
  }
  sub(o: DecInput): Dec {
    return new Dec(this.raw - Dec.from(o).raw);
  }
  mul(o: DecInput): Dec {
    return new Dec(roundDiv(this.raw * Dec.from(o).raw, ONE));
  }
  div(o: DecInput): Dec {
    const d = Dec.from(o).raw;
    if (d === 0n) throw new Error("Dec.div: division par zéro");
    return new Dec(roundDiv(this.raw * ONE, d));
  }
  neg(): Dec {
    return new Dec(-this.raw);
  }
  abs(): Dec {
    return this.raw < 0n ? this.neg() : this;
  }
  cmp(o: DecInput): -1 | 0 | 1 {
    const b = Dec.from(o).raw;
    return this.raw < b ? -1 : this.raw > b ? 1 : 0;
  }
  eq(o: DecInput): boolean {
    return this.cmp(o) === 0;
  }
  gt(o: DecInput): boolean {
    return this.cmp(o) > 0;
  }
  gte(o: DecInput): boolean {
    return this.cmp(o) >= 0;
  }
  lt(o: DecInput): boolean {
    return this.cmp(o) < 0;
  }
  lte(o: DecInput): boolean {
    return this.cmp(o) <= 0;
  }
  isZero(): boolean {
    return this.raw === 0n;
  }
  isNeg(): boolean {
    return this.raw < 0n;
  }
  isPos(): boolean {
    return this.raw > 0n;
  }
  static min(a: Dec, b: Dec): Dec {
    return a.lte(b) ? a : b;
  }
  static max(a: Dec, b: Dec): Dec {
    return a.gte(b) ? a : b;
  }
  static sum(values: Iterable<Dec>): Dec {
    let acc = 0n;
    for (const v of values) acc += v.raw;
    return new Dec(acc);
  }

  /** Arrondi à n décimales (half-even). */
  round(n: number): Dec {
    if (n >= Number(SCALE)) return this;
    const f = 10n ** (SCALE - BigInt(n));
    return new Dec(roundDiv(this.raw, f) * f);
  }

  /** Représentation canonique, sans zéros superflus. Sérialisation DB. */
  toString(): string {
    const neg = this.raw < 0n;
    const a = neg ? -this.raw : this.raw;
    const int = a / ONE;
    const frac = (a % ONE).toString().padStart(Number(SCALE), "0").replace(/0+$/, "");
    return (neg ? "-" : "") + int.toString() + (frac ? "." + frac : "");
  }

  toFixed(n: number): string {
    const r = this.round(n);
    const neg = r.raw < 0n;
    const a = neg ? -r.raw : r.raw;
    const int = a / ONE;
    if (n === 0) return (neg && a !== 0n ? "-" : "") + int.toString();
    const frac = (a % ONE).toString().padStart(Number(SCALE), "0").slice(0, n);
    return (neg && a !== 0n ? "-" : "") + int.toString() + "." + frac;
  }

  /** Pour l'affichage et les graphiques uniquement — jamais pour les calculs. */
  toNumber(): number {
    return Number(this.toString());
  }

  toJSON(): string {
    return this.toString();
  }
}

function roundDiv(n: bigint, d: bigint): bigint {
  const neg = n < 0n !== d < 0n;
  const an = n < 0n ? -n : n;
  const ad = d < 0n ? -d : d;
  let q = an / ad;
  const r = an % ad;
  const twice = r * 2n;
  if (twice > ad || (twice === ad && q % 2n === 1n)) q += 1n;
  return neg ? -q : q;
}

function numberToPlainString(v: number): string {
  const s = v.toString();
  if (!/e/i.test(s)) return s;
  return v.toFixed(20).replace(/0+$/, "").replace(/\.$/, "");
}

export const D = (v: DecInput) => Dec.from(v);
