import ts from "typescript";
import { readFileSync } from "node:fs";
const files = process.argv.slice(2);
let total = 0; const per = {};
for (const file of files) {
  const src = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n))) {
      const text = ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => " " + s.literal.text).join("") : n.text;
      const p = n.parent;
      const inTr = p && ts.isCallExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === "tr";
      const isImport = p && (ts.isImportDeclaration(p) || ts.isExportDeclaration(p));
      if (!inTr && !isImport && /[A-Za-zÀ-ÿ]{3,}/.test(text) && /\s/.test(text.trim()) && /[a-zàâçéèêëîïôûùü]/.test(text) && (/[À-ÿ]/.test(text) || /\b(le|la|les|des|du|un|une|pour|avec|sur|dans|ton|tes|ta|est|pas|ou)\b/.test(text))) {
        total++; per[file] = (per[file] ?? 0) + 1;
        if (process.env.SHOW && file.includes(process.env.SHOW)) console.log(file + ":" + (sf.getLineAndCharacterOfPosition(n.getStart()).line + 1), JSON.stringify(text).slice(0, 140));
      }
      if (!ts.isTemplateExpression(n)) return;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
console.log(Object.entries(per).sort((a, b) => b[1] - a[1]).map(([f, n]) => n + " " + f).join("\n")); console.log("total", total);
