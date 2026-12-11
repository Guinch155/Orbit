import { test } from "node:test";
import assert from "node:assert/strict";
import { makeZip, readZip, isZip, crc32 } from "../src/ui/zip";

const enc = new TextEncoder(), dec = new TextDecoder();

test("zip : crc32 de référence", () => {
  assert.equal(crc32(enc.encode("123456789")), 0xcbf43926);
});

test("zip : écrit puis relu (noms accentués, gros fichier)", async () => {
  const big = "x".repeat(300_000) + "é";
  const z = makeZip([{ name: "Orbit-logiciel-2026-11-23_23h40.html", data: enc.encode("<html>") }, { name: "données.json", data: enc.encode(big) }]);
  assert.ok(isZip(z));
  const r = await readZip(z);
  assert.deepEqual(r.map((e) => e.name), ["Orbit-logiciel-2026-11-23_23h40.html", "données.json"]);
  assert.equal(dec.decode(r[1]!.data), big);
});

test("zip : dossier recompressé (deflate) par un autre outil, relu", async () => {
  // zip « compressé » construit à la main : en-têtes méthode 8 + données deflate-raw
  const raw = enc.encode('{"format":"orbit-backup"}'.repeat(50));
  const cs = new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const deflated = new Uint8Array(await new Response(cs).arrayBuffer());
  const z = makeZip([{ name: "d.json", data: deflated }]);
  // passer les en-têtes en méthode 8 avec la bonne taille d'origine
  const v = new DataView(z.buffer);
  v.setUint16(8, 8, true); v.setUint32(14, crc32(raw), true); v.setUint32(22, raw.length, true);
  const cd = z.length - 22 - (46 + 6);
  v.setUint16(cd + 10, 8, true); v.setUint32(cd + 16, crc32(raw), true); v.setUint32(cd + 24, raw.length, true);
  const r = await readZip(z);
  assert.equal(dec.decode(r[0]!.data), dec.decode(raw));
});

test("fichier Orbit sans données : pas pris pour une sauvegarde (le code d'Orbit cite la balise)", async () => {
  const { embeddedData } = await import("../src/database/browser-store");
  const code = '<script>const t=`<script type="application/json" id="orbit-data">${btoa(x)}<\\/script>`</script>';
  assert.equal(embeddedData(`<!doctype html><html>${code}</html>`), null);
  assert.equal(embeddedData(`<!doctype html><html><script type="application/json" id="orbit-data">eyJhIjoxfQ==</script>${code}</html>`), "eyJhIjoxfQ==");
});
