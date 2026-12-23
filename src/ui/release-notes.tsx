import type { ReactNode } from "react";
import type { Lang } from "./i18n";

/**
 * Note de version (Markdown simple de GitHub ou du CHANGELOG) dans la langue d'Orbit : la partie
 * « ### English » est réservée à l'anglais ; absente (anciennes versions), le français est montré.
 */
export function notesFor(md: string, lang: Lang): string {
  const at = md.search(/^### English\b.*$/m);
  if (at < 0) return md.trim();
  return lang === "en" ? md.slice(at).replace(/^### English\b.*$/m, "").trim() : md.slice(0, at).trim();
}

/** Gras, code et liens d'une ligne : texte seul, jamais de HTML venu du réseau. */
function inline(s: string): ReactNode[] {
  return s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((x, i) =>
    x.startsWith("**") && x.length > 4 ? <strong key={i}>{x.slice(2, -2)}</strong> : x.startsWith("`") && x.length > 2 ? <code key={i}>{x.slice(1, -1)}</code> : x);
}

export function ReleaseNotes({ md }: { md: string }) {
  const out: ReactNode[] = [];
  let items: ReactNode[] = [];
  const flush = () => { if (items.length) out.push(<ul key={`u${out.length}`}>{items}</ul>); items = []; };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    const li = /^[-*]\s+(.*)$/.exec(line), h = /^#{1,6}\s+(.*)$/.exec(line);
    if (li) { items.push(<li key={items.length}>{inline(li[1]!)}</li>); continue; }
    flush();
    if (h) out.push(<h3 key={out.length}>{inline(h[1]!)}</h3>);
    else if (line && !/^-{3,}$/.test(line)) out.push(<p key={out.length}>{inline(line)}</p>);
  }
  flush();
  return <div className="release-notes">{out}</div>;
}
