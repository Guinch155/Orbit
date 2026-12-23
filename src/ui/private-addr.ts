import { isPrivate } from "./format";

/**
 * Mode discret : en plus des montants, les ADRESSES affichées sont masquées partout
 * (« cosmos1•••• », « 0x•••• ») — noms de wallets compris (« Cosmos Hub · cosmos1ab…9xyz »),
 * listes, détails, notifications. Seul l'affichage change : copier une adresse ou en saisir une
 * fonctionne comme d'habitude (champs de saisie non touchés).
 *
 * Fonctionne sur le texte affiché (chaque texte modifié retient son original pour être rendu
 * tel quel quand on quitte le mode discret).
 */
// bech32 (cosmos1…, osmo1…, bc1…, inj1…) abrégée « … » ou entière, même coupée juste après le « 1 » (« neutron1…9xyz ») ; 0x… abrégée ou entière (adresses, hashs)
const RE = /\b([a-z]{2,16})1[02-9ac-hj-np-z]*(?:…|\.\.\.)[02-9ac-hj-np-z]{2,}\b|\b([a-z]{2,16})1[02-9ac-hj-np-z]{20,}\b|\b0x[0-9a-fA-F]{2,}(?:…|\.\.\.)[0-9a-fA-F]{2,}\b|\b0x[0-9a-fA-F]{16,}\b/g;
const MASK = "••••";
const original = new WeakMap<Text, string>();
const masked = new Set<Text>();

export function maskAddresses(s: string): string {
  return s.replace(RE, (m, h1: string | undefined, h2: string | undefined) => (h1 || h2) ? `${h1 || h2}1${MASK}` : `0x${MASK}`);
}

const skip = (t: Text) => !!t.parentElement?.closest("input, textarea, script, style, [data-no-mask]");

function maskNode(t: Text) {
  if (skip(t)) return;
  const v = t.nodeValue ?? "";
  RE.lastIndex = 0;
  if (!RE.test(v)) return;
  const m = maskAddresses(v);
  if (m === v) return;
  if (!masked.has(t)) original.set(t, v);
  masked.add(t);
  t.nodeValue = m;
}

/**
 * Une adresse abrégée est souvent écrite en plusieurs morceaux de texte voisins (« cosmos1ab », « … »,
 * « 9xyz ») : on regarde le texte complet d'un élément qui ne contient que du texte ; s'il contient
 * une adresse, le texte masqué va dans le premier morceau et les autres sont vidés.
 */
function maskElement(el: Element) {
  const kids = el.childNodes;
  if (kids.length < 2) return;
  for (const k of kids) if (k.nodeType !== Node.TEXT_NODE) return;
  const texts = [...kids] as Text[];
  if (skip(texts[0]!)) return;
  const full = texts.map((t) => t.nodeValue ?? "").join("");
  RE.lastIndex = 0;
  if (!RE.test(full)) return;
  const m = maskAddresses(full);
  if (m === full) return;
  texts.forEach((t, i) => {
    if (!masked.has(t)) original.set(t, t.nodeValue ?? "");
    masked.add(t);
    t.nodeValue = i === 0 ? m : "";
  });
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    const p = (root as Text).parentElement;
    if (p) maskElement(p);
    return maskNode(root as Text);
  }
  const parents = new Set<Element>();
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) { maskNode(n as Text); if (n.parentElement) parents.add(n.parentElement); }
  parents.forEach(maskElement);
}

function unmaskAll() {
  for (const t of masked) { const o = original.get(t); if (o !== undefined && t.isConnected) t.nodeValue = o; }
  masked.clear();
}

export function startPrivateAddresses() {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
  let busy = false; // nos propres changements ne relancent pas l'observation
  const obs = new MutationObserver((recs) => {
    if (busy || !isPrivate()) return;
    busy = true;
    try {
      for (const r of recs) {
        if (r.type === "characterData") walk(r.target);
        else r.addedNodes.forEach(walk);
      }
    } finally { obs.takeRecords(); busy = false; }
  });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  const apply = () => {
    busy = true;
    try { if (isPrivate()) walk(document.body); else unmaskAll(); } finally { obs.takeRecords(); busy = false; }
  };
  window.addEventListener("orbit:private", apply);
  apply();
}
