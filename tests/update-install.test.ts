import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { canInstall, DOWNLOAD_PREFIX, readVerified } from "../src/ui/update-install";
import { notesFor } from "../src/ui/release-notes";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const base = { checked: 0, latest: "9.9.9", url: "", file: "Orbit_9.9.9_android.apk" };

test("installation directe : dépôt d'Orbit et empreinte obligatoires", () => {
  const ok = { ...base, fileUrl: DOWNLOAD_PREFIX + "v9.9.9/Orbit_9.9.9_android.apk", sha256: "a".repeat(64) };
  assert.equal(canInstall(ok, true), true);
  assert.equal(canInstall(ok, false), false, "navigateur : page GitHub");
  assert.equal(canInstall({ ...ok, fileUrl: "https://github.com/Autre/Orbit/releases/download/v9/x.apk" }, true), false);
  assert.equal(canInstall({ ...ok, sha256: undefined }, true), false);
});

test("fichier modifié ou coupé : refusé", async () => {
  const seen: number[] = [];
  const b = await readVerified(new Response("fichier"), sha("fichier"), 7, (d) => seen.push(d));
  assert.equal(new TextDecoder().decode(b), "fichier"); assert.equal(seen.at(-1), 7);
  await assert.rejects(readVerified(new Response("fichie"), sha("fichier"), 7, () => {}), /incomplet ou modifié/);
  await assert.rejects(readVerified(new Response("", { status: 404 }), sha(""), 0, () => {}), /HTTP 404/);
});

test("note de version : partie anglaise pour l'anglais, français sinon", () => {
  const md = "### Nouveautés\n\n- Texte\n\n### English\n\n- Text\n";
  assert.equal(notesFor(md, "fr"), "### Nouveautés\n\n- Texte"); assert.equal(notesFor(md, "en"), "- Text");
  assert.equal(notesFor("- Ancien", "en"), "- Ancien");
});
