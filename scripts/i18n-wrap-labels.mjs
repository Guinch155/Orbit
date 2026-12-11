// Codemod : {x.label} / {label} / {text} rendus dans du JSX → {tr(…)} (tr laisse intact un texte inconnu).
import ts from "typescript";
import { readFileSync, writeFileSync } from "node:fs";
const NAMES = new Set(["label", "text", "title", "hint", "help", "desc", "description", "sub", "msg", "message", "reason", "k", "s"]);
for (const file of process.argv.slice(2)) {
  const src = readFileSync(file, "utf8");
  if (!/from "[^"]*i18n"/.test(src)) continue;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits = [];
  const visit = (n) => {
    if (ts.isJsxExpression(n) && n.expression && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) {
      const e = n.expression;
      const name = ts.isPropertyAccessExpression(e) ? e.name.text : ts.isIdentifier(e) ? e.text : null;
      if (name && NAMES.has(name)) edits.push([e.getStart(sf), e.getEnd(), `tr(${src.slice(e.getStart(sf), e.getEnd())})`]);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  let out = src;
  for (const [a, b, r] of edits.sort((x, y) => y[0] - x[0])) out = out.slice(0, a) + r + out.slice(b);
  writeFileSync(file, out); console.log(file, edits.length);
}
