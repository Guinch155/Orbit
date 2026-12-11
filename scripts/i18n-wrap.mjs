// Codemod : entoure les textes français de l'interface par tr("…") (texte source = clé).
// Usage : node scripts/i18n-wrap.mjs <fichiers.tsx…>   → réécrit les fichiers, liste les textes dans /tmp/i18n-strings.json
import ts from "typescript";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { relative, dirname } from "node:path";
const files = process.argv.slice(2);
const ATTRS = new Set(["title", "aria-label", "placeholder", "label", "k", "s", "alt", "summary", "intent"]);
const CALLS = new Set(["toast", "confirm", "alert", "prompt"]);
const hasWords = (s) => /[A-Za-zÀ-ÿ]{2,}/.test(s) && !/^[\w-]+$/.test(s.trim()) || /[À-ÿ]/.test(s);
const looksCode = (s) => /^[a-z0-9_.:/#-]+$/i.test(s.trim()) && !/\s/.test(s.trim()) && !/[À-ÿ]/.test(s);
const collected = existsSync("/tmp/i18n-strings.json") ? JSON.parse(readFileSync("/tmp/i18n-strings.json", "utf8")) : {};
function jsxText(raw) {
  const lines = raw.split(/\r\n|\n|\r/);
  if (lines.length === 1) return raw;
  const out = [];
  lines.forEach((l, i) => {
    let x = l.replace(/\t/g, " ");
    if (i !== 0) x = x.replace(/^\s+/, "");
    if (i !== lines.length - 1) x = x.replace(/\s+$/, "");
    if (x) out.push(x);
  });
  return out.join(" ");
}
for (const file of files) {
  const src = readFileSync(file, "utf8");
  if (/\b(const|let|var)\s+tr\b|\(tr[,)]/.test(src)) { console.error("ignoré (variable tr) :", file); continue; }
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits = [];
  const add = (s) => { collected[s.trim()] = (collected[s.trim()] ?? 0) + 1; };
  const tmpl = (node) => {
    // `a ${x} b` → tr("a {0} b", x)
    let text = node.head.text, args = [];
    node.templateSpans.forEach((sp, i) => { args.push(src.slice(sp.expression.getStart(sf), sp.expression.getEnd())); text += `{${i}}` + sp.literal.text; });
    return { text, args };
  };
  const visit = (n) => {
    if (ts.isJsxText(n)) {
      const s = jsxText(n.getFullText(sf).length ? src.slice(n.getStart(sf, false) === n.pos ? n.pos : n.pos, n.end) : n.text);
      const raw = src.slice(n.pos, n.end);
      const norm = jsxText(raw);
      if (norm.trim() && hasWords(norm) && !looksCode(norm)) { edits.push([n.pos, n.end, `{tr(${JSON.stringify(norm)})}`]); add(norm); }
      return;
    }
    if (ts.isJsxAttribute(n) && n.initializer) {
      const name = n.name.getText(sf);
      if (ATTRS.has(name)) {
        const ini = n.initializer;
        if (ts.isStringLiteral(ini) && hasWords(ini.text) && !looksCode(ini.text)) { edits.push([ini.getStart(sf), ini.getEnd(), `{tr(${JSON.stringify(ini.text)})}`]); add(ini.text); return; }
        if (ts.isJsxExpression(ini) && ini.expression) {
          const e = ini.expression;
          if (ts.isStringLiteral(e) && hasWords(e.text)) { edits.push([e.getStart(sf), e.getEnd(), `tr(${JSON.stringify(e.text)})`]); add(e.text); return; }
          if (ts.isNoSubstitutionTemplateLiteral(e) && hasWords(e.text)) { edits.push([e.getStart(sf), e.getEnd(), `tr(${JSON.stringify(e.text)})`]); add(e.text); return; }
          if (ts.isTemplateExpression(e)) { const { text, args } = tmpl(e); if (hasWords(text.replace(/\{\d+\}/g, ""))) { edits.push([e.getStart(sf), e.getEnd(), `tr(${JSON.stringify(text)}, ${args.join(", ")})`]); add(text); return; } }
        }
      }
    }
    if (ts.isJsxExpression(n) && n.expression && ts.isJsxElement(n.parent) || (ts.isJsxExpression(n) && n.expression && ts.isJsxFragment(n.parent))) {
      const e = n.expression;
      if (ts.isStringLiteral(e) && hasWords(e.text) && !looksCode(e.text)) { edits.push([e.getStart(sf), e.getEnd(), `tr(${JSON.stringify(e.text)})`]); add(e.text); return; }
      if (ts.isNoSubstitutionTemplateLiteral(e) && hasWords(e.text)) { edits.push([e.getStart(sf), e.getEnd(), `tr(${JSON.stringify(e.text)})`]); add(e.text); return; }
      if (ts.isTemplateExpression(e)) { const { text, args } = tmpl(e); if (hasWords(text.replace(/\{\d+\}/g, ""))) { edits.push([e.getStart(sf), e.getEnd(), `tr(${JSON.stringify(text)}, ${args.join(", ")})`]); add(text); return; } }
    }
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && CALLS.has(n.expression.text) && n.arguments[0]) {
      const e = n.arguments[0];
      if (ts.isStringLiteral(e) && hasWords(e.text)) { edits.push([e.getStart(sf), e.getEnd(), `tr(${JSON.stringify(e.text)})`]); add(e.text); }
      else if (ts.isNoSubstitutionTemplateLiteral(e) && hasWords(e.text)) { edits.push([e.getStart(sf), e.getEnd(), `tr(${JSON.stringify(e.text)})`]); add(e.text); }
      else if (ts.isTemplateExpression(e)) { const { text, args } = tmpl(e); if (hasWords(text.replace(/\{\d+\}/g, ""))) { edits.push([e.getStart(sf), e.getEnd(), `tr(${JSON.stringify(text)}, ${args.join(", ")})`]); add(text); } }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  edits.sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const [a, b, r] of edits) out = out.slice(0, a) + r + out.slice(b);
  let rel = relative(dirname(file), "src/ui/i18n").replace(/\\/g, "/"); if (!rel.startsWith(".")) rel = "./" + rel;
  if (!/import \{[^}]*\btr\b[^}]*\} from "[^"]*i18n"/.test(out)) {
    const lastImport = [...out.matchAll(/^import .*;$/gm)].pop();
    const at = lastImport ? lastImport.index + lastImport[0].length : 0;
    out = out.slice(0, at) + `\nimport { tr } from "${rel}";` + out.slice(at);
  }
  writeFileSync(file, out);
  console.log(file, edits.length);
}
writeFileSync("/tmp/i18n-strings.json", JSON.stringify(collected, null, 1));
console.log("textes distincts :", Object.keys(collected).length);
