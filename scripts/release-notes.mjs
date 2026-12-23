import { readFileSync } from "node:fs";
/** Note de version du CHANGELOG (embarquée dans l'application, affichée après une mise à jour). */
export function releaseNotes(version) {
  const lines = readFileSync("CHANGELOG.md", "utf8").split("\n");
  const from = lines.findIndex((l) => l.startsWith(`## V${version} `));
  if (from < 0) return "";
  const to = lines.findIndex((l, i) => i > from && l.startsWith("## "));
  return lines.slice(from + 1, to < 0 ? undefined : to).join("\n").trim();
}
