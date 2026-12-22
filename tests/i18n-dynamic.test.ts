import { test } from "node:test";
import assert from "node:assert/strict";
import { applyLang, tr, displayNumber, decimalInput } from "../src/ui/i18n";
import { TYPE_LABELS } from "../src/ui/format";
import { setKeepAliveInvoke, backgroundTask } from "../src/ui/keepalive";

test("messages dynamiques en anglais, sans altérer les identifiants", () => {
  applyLang("en");
  try {
    assert.equal(tr("Cosmos Hub : le serveur d'archive peine vers le bloc 1 234 567, nouvel essai dans 15 s (2/4)…"), "Cosmos Hub: the archive server is struggling around block 1,234,567, retrying in 15 s (2/4)…");
    assert.equal(tr("Cette adresse est déjà enregistrée sous le nom « Compte fictif »."), "This address is already registered as “Compte fictif”.");
    assert.equal(tr("Période : du 2025-01-03 au 2025-02-04"), "Period: 01/03/2025 to 02/04/2025");
    assert.equal(tr("Opération Binance non reconnue : « fictif »"), "Unrecognized Binance operation: “fictif”");
    assert.equal(tr("[swap-arrival] Arrivée d'un swap"), "[swap-arrival] Swap arrival");
    assert.equal(tr("Arrêtée à ta demande"), "Stopped at your request");
    assert.equal(tr("Soldes Solana incomplets, réessaie la synchronisation. · 12 s"), "Incomplete Solana balances, try syncing again. · 12 s");
    assert.equal(displayNumber(1234.5, 1, 1), "1,234.5");
    assert.equal(decimalInput("0.123456789123456789"), "0.123456789123456789");
    assert.equal(TYPE_LABELS.UNDELEGATE, "Undelegation");
  } finally { applyLang("fr"); }
  assert.equal(TYPE_LABELS.UNDELEGATE, "Annulation de délégation");
  assert.equal(displayNumber(1234.5, 1, 1), "1 234,5");
  assert.equal(decimalInput("0.123456789123456789"), "0,123456789123456789");
  assert.equal(tr("Cette adresse est déjà enregistrée sous le nom « Compte fictif »."), "Cette adresse est déjà enregistrée sous le nom « Compte fictif ».");
});

test("notification Android : langue Orbit et erreur traduite après pause", async () => {
  applyLang("en");
  const calls: [string, Record<string, unknown> | undefined][] = [];
  setKeepAliveInvoke(async (cmd, a) => { calls.push([cmd, a]); });
  try {
    const job = backgroundTask("Orbit synchronise");
    job.step("Préparation…", 1);
    assert.equal(calls[0]?.[1]?.lang, "en");
    assert.equal(calls[0]?.[1]?.title, tr("Orbit synchronise"));
    await job.pause();
    await job.fail("Sauvegarde non terminée", "Arrêtée à ta demande");
    assert.equal(calls.at(-1)?.[1]?.text, "Stopped at your request");
    assert.equal(calls.at(-1)?.[1]?.lang, "en");
  } finally { applyLang("fr"); }
});
