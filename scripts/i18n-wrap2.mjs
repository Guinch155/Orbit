// Codemod (2e passe) : tous les textes français restants (variables, conditions, objets) → tr("…").
import ts from "typescript";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { relative, dirname } from "node:path";
const files = process.argv.slice(2);
const collected = existsSync("/tmp/i18n-strings2.json") ? JSON.parse(readFileSync("/tmp/i18n-strings2.json", "utf8")) : {};
const french = (text) => /[A-Za-zÀ-ÿ]{2,}[^\n]*\s[^\n]*[A-Za-zÀ-ÿ]{2,}/.test(text) && /[a-zàâçéèêëîïôûùü]/.test(text) && !/^[a-z0-9_-]+( [a-z0-9_:-]+)+$/.test(text.trim()) && !/^(https?:|\/|#|\.|[a-z]+:)/.test(text.trim()) && !/[{};<>=]/.test(text);
const SKIP_CALLS = new Set(["startsWith", "endsWith", "includes", "test", "match", "replace", "split", "indexOf", "querySelector", "querySelectorAll", "getItem", "setItem", "log", "info", "warn", "error", "debug", "recordError", "orRecord", "addEventListener", "setSetting", "get", "set", "has"]);
for (const file of files) {
  const src = readFileSync(file, "utf8");
  if (/\b(const|let|var)\s+tr\b|\(tr[,)]/.test(src)) { console.error("ignoré (variable tr) :", file); continue; }
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  const ok = (n) => {
    const p = n.parent;
    if (!p) return false;
    if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === "tr") return false;
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p)) return false;
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return false;
    if (ts.isCaseClause(p) || ts.isElementAccessExpression(p)) return false;
    if (ts.isPropertyAssignment(p) && p.name === n) return false;
    if (ts.isJsxAttribute(p)) return false; // attributs : déjà traités (title, aria-label…) ; les autres sont du code
    // dans l'expression d'un attribut de code (className, style, key…) : jamais
    for (let a = p; a; a = a.parent) {
      if (ts.isJsxAttribute(a)) { const nm = a.name.getText(); if (!["title", "aria-label", "placeholder", "label", "k", "s", "alt", "summary", "v"].includes(nm)) return false; break; }
      if (ts.isJsxElement(a) || ts.isJsxSelfClosingElement(a) || ts.isBlock(a) || ts.isSourceFile(a)) break;
    }
    if (ts.isCallExpression(p)) {
      const c = p.expression;
      const name = ts.isIdentifier(c) ? c.text : ts.isPropertyAccessExpression(c) ? c.name.text : "";
      if (SKIP_CALLS.has(name)) return false;
    }
    if (ts.isNewExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === "RegExp") return false;
    return true;
  };
  const visit = (n) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (french(n.text) && ok(n)) { edits.push([n.getStart(sf), n.getEnd(), `tr(${JSON.stringify(n.text)})`]); collected[n.text.trim()] = 1; }
      return;
    }
    if (ts.isTemplateExpression(n)) {
      let text = n.head.text; const args = [];
      n.templateSpans.forEach((sp, i) => { args.push(src.slice(sp.expression.getStart(sf), sp.expression.getEnd())); text += `{${i}}` + sp.literal.text; });
      if (french(text.replace(/\{\d+\}/g, " ")) && ok(n)) { edits.push([n.getStart(sf), n.getEnd(), `tr(${JSON.stringify(text)}, ${args.join(", ")})`]); collected[text.trim()] = 1; return; }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  edits.sort((a, b) => b[0] - a[0]);
  // pas de chevauchement (le plus extérieur l'emporte)
  const kept = []; for (const e of edits) { if (kept.some((k) => e[0] >= k[0] && e[1] <= k[1])) continue; kept.push(e); }
  let out = src;
  for (const [a, b, r] of kept.sort((x, y) => y[0] - x[0])) out = out.slice(0, a) + r + out.slice(b);
  let rel = relative(dirname(file), "src/ui/i18n").replace(/\\/g, "/"); if (!rel.startsWith(".")) rel = "./" + rel;
  const m = out.match(/import \{([^}]*)\} from "([^"]*\/i18n)";/);
  if (m) { if (!m[1].split(",").map((s) => s.trim()).includes("tr")) out = out.replace(m[0], `import {${m[1].trimEnd()}, tr } from "${m[2]}";`); }
  else { const last = [...out.matchAll(/^import .*;$/gm)].pop(); const at = last ? last.index + last[0].length : 0; out = out.slice(0, at) + `\nimport { tr } from "${rel}";` + out.slice(at); }
  writeFileSync(file, out);
  console.log(file, kept.length);
}
writeFileSync("/tmp/i18n-strings2.json", JSON.stringify(collected, null, 1));
console.log("textes :", Object.keys(collected).length);
