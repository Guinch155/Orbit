import test from "node:test";
import assert from "node:assert/strict";
import { allowResource, withResourcePolicy } from "../src/ui/github-access";

test("Registres et logos GitHub · refus par défaut avant toute requête", async () => {
  const log: string[] = [];
  const read = withResourcePolicy(async url => { log.push(url); return new Response(""); });
  const url = "https://raw.githubusercontent.com/test/demo";
  await assert.rejects(read(url));
  assert.equal(allowResource("//github.com/example.png"), false);
  assert.equal(allowResource("https://cdn.githubassets.com./logo"), false);
  assert.equal(allowResource("data:image/png;base64,AAAA"), true);
  await read("https://demo.invalid");
  assert.deepEqual(log, ["https://demo.invalid"]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => "1" } });
    await read(url);
    assert.equal(log.length, 2);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
