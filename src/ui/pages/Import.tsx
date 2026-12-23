import { saveFile } from "../save-file";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dec } from "../../core/decimal/decimal";
import { TX_TYPES, type TxType } from "../../domain/types";
import { gridToContributions } from "../contributions";
import { useApp, useData } from "../context";
import { Spinner } from "../components";
import { setImportReceiver } from "../drop-bridge";
import { TYPE_LABELS, date, qty, money, formatUnit } from "../format";
import {
  FIELD_LABELS,
  IMPORT_FIELDS,
  buildPreview,
  buildSnapshotPreview,
  detectFileCurrency,
  detectSnapshot,
  findHeaderRow,
  headerScore,
  parseCsv,
  suggestMapping,
  type Cell,
  type ColumnMapping,
  type ImportField,
} from "../../services/import/importer";
import { prepareImportSheets } from "../../services/import/statement-zones";
import { readSpreadsheet } from "../../services/import/spreadsheet";
import { isBinanceStatement, normalizeBinanceStatement } from "../../services/import/binance";
import { detectBinancePartialExport, anonymousImportReport, type ImportPreview } from "../../services/import/importer";

/** Copie dans le presse-papiers (true si réussi). */
const copyText = async (t: string) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
import { detectSwissborg, detectLedgerLive, detectChainExport, detectTaxSoftwareCsv } from "../../services/import/exchanges";
import { detectKraken } from "../../services/import/kraken";
import { adaptAccountHistory, adaptExport } from "../../services/import/adapters";
import { isOrbitCsv } from "../../services/import/orbit-csv";
import { frenchExport, frenchHeaderScore } from "../../services/import/french";
import { detectDerivatives } from "../../services/import/derivatives";
import { DerivativesNote } from "../derivatives-note";
import { tr, locale } from "../i18n";

interface Loaded {
  name: string;
  sheets: Record<string, Cell[][]>;
}

async function readFile(file: File): Promise<Loaded> {
  if (/\.pdf$/i.test(file.name)) {
    // relevé PDF : le texte aligné devient un tableau, traité ensuite comme un CSV (colonnes devinées, aperçu)
    const { readPdfTable } = await import("../../services/import/pdf");
    const grid = await readPdfTable(await file.arrayBuffer(), cells => Math.max(headerScore(cells), frenchHeaderScore(cells)), file.name);
    if (grid.length < 2) throw new Error(tr("Aucun tableau reconnu dans ce PDF."));
    return { name: file.name, sheets: { [file.name]: grid } };
  }
  if (/\.(csv|txt|tsv)$/i.test(file.name)) {
    return { name: file.name, sheets: prepareImportSheets({ [file.name]: parseCsv(await file.text()) }, file.name) };
  }
  // .xlsx / .ods : lecteur intégré, sans dépendance
  if (/\.xls$/i.test(file.name)) throw new Error(tr("Ancien format .xls : ouvre-le et enregistre-le en .xlsx ou .ods"));
  return { name: file.name, sheets: prepareImportSheets(await readSpreadsheet(await file.arrayBuffer(), file.name), file.name) };
}

/** Signature d'un format de fichier : ses noms de colonnes (une plateforme qui change son export = nouveau format). */
function formatKey(headers: Cell[]): string {
  const k = headers.map((h) => String(h ?? "").trim().toLowerCase()).join("|");
  let x = 0;
  for (let i = 0; i < k.length; i++) x = (x * 31 + k.charCodeAt(i)) | 0;
  return `${(x >>> 0).toString(36)}-${headers.length}`;
}

export function Import() {
  const { app, currency, toast, navigate } = useApp();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const wallets = useData(() => app.repos.wallets.all());
  const batches = useData(() => app.repos.imports.all());
  // Fichier d'origine : gardé tel quel et associé à l'import qu'il a créé
  const rawFile = useRef<{ file: File; at: number } | null>(null);
  const originals = useData(async () => {
    const s = await app.settings();
    return new Set(Object.keys(s).filter((k) => k.startsWith("import_file:") && s[k]).map((k) => k.slice(12)));
  });
  useEffect(() => {
    const pending = rawFile.current;
    const newest = batches.data?.[0];
    if (!pending || !newest || newest.file_name !== pending.file.name || Date.parse(newest.imported_at) < pending.at - 5000) return;
    rawFile.current = null;
    void (async () => {
      const buf = new Uint8Array(await pending.file.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      await app.saveImportFile(newest.id, pending.file.name, pending.file.type || "application/octet-stream", btoa(bin));
      originals.reload();
    })();
  }, [batches.data]);
  /** Conserve un fichier d'origine pour un import fait avant que l'app garde les fichiers. */
  async function attachOriginal(batchId: string, file: File) {
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    await app.saveImportFile(batchId, file.name, file.type || "application/octet-stream", btoa(bin));
    originals.reload();
  }
  async function downloadOriginal(batchId: string) {
    const f = await app.getImportFile(batchId);
    if (!f) return;
    const bin = atob(f.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    await saveFile(new Blob([bytes], { type: f.mime }), f.name);
  }
  const [undoing, setUndoing] = useState<string | null>(null);
  const existing = useData(() => app.importFingerprints());
  const imported = useData(() => app.importedOperations());
  const [file, setFile] = useState<Loaded | null>(null);
  const [sheet, setSheet] = useState("");
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [defaultType, setDefaultType] = useState<TxType>("BUY");
  const [fileCurrency, setFileCurrency] = useState<"EUR" | "USD">("EUR");
  /** format déjà importé (réglage des colonnes repris) ou nouveau (à vérifier) */
  const [formatSeen, setFormatSeen] = useState<boolean | null>(null);
  /** export d'une plateforme reconnu et réécrit dans le tableau standard (Coinbase, Crypto.com, Bybit…) */
  const [accountOriginal, setAccountOriginal] = useState<Loaded | null>(null);
  const [accountZone, setAccountZone] = useState("");
  const [french, setFrench] = useState<{ platform: string; unknown: string[] } | null>(null);
  const [adapted, setAdapted] = useState<{ platform: string; skipped: number; executions?: boolean } | null>(null);
  const [walletId, setWalletId] = useState("");
  const [includeDup, setIncludeDup] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<"journal" | "snapshot">("journal");
  const [snapDate, setSnapDate] = useState(new Date().toISOString().slice(0, 10));
  const [costEdits, setCostEdits] = useState<Record<string, string>>({});

  const grid = file ? (file.sheets[sheet] ?? []) : [];
  const headers = grid[headerRow] ?? [];
  const opts = { currency: fileCurrency, defaultType, defaultWalletId: walletId || null, executions: adapted?.executions };
  const preview = useMemo(
    () => (file && mapping.date !== undefined ? buildPreview(grid, mapping, opts, headerRow, existing.data ?? new Set(), "preview", imported.data ?? []) : null),
    [file, sheet, headerRow, JSON.stringify(mapping), defaultType, walletId, existing.data, imported.data, fileCurrency, adapted?.executions],
  );

  // fichier glissé n'importe où dans la fenêtre (hors cadre de dépôt) : repris ici
  const loadRef = useRef<(f: File) => void>(() => {});
  loadRef.current = (f: File) => void load(f);
  useEffect(() => { setImportReceiver((f) => loadRef.current(f)); return () => setImportReceiver(null); }, []);
  async function load(f: File) {
    setErr(null);
    rawFile.current = { file: f, at: Date.now() };
    try {
      const l = await readFile(f);
      // Feuille la plus probable : celle qui contient le plus de lignes
      const first = Object.entries(l.sheets).sort((a, b) => b[1].length - a[1].length)[0]![0];
      choose(l, first);
    } catch (e) {
      setErr(tr("Lecture impossible : {0}", tr((e as Error).message)));
    }
  }
  function choose(l: Loaded, name: string, zone = "") {
    setForceGeneric(false);
    setMappingOpen(false);
    // relevé en français d'une plateforme connue : titres et opérations traduits, puis lu comme l'anglais
    const orbit = isOrbitCsv(l.sheets[name]!);
    let fr: ReturnType<typeof frenchExport> = null;
    try { if (!orbit) fr = frenchExport(l.sheets[name]!, l.name); }
    catch (e) { setErr((e as Error).message); setFile(null); setFrench(null); return; }
    if (fr) l = { ...l, sheets: { ...l.sheets, [name]: fr.grid } };
    // changer de fuseau repasse par ici avec le fichier déjà traduit : l'avertissement reste
    setFrench((old) => fr ?? (zone ? old : null));
    const raw = l.sheets[name]!;
    // formats lus par un import dédié : laissés tels quels ; sinon, export d'une plateforme connue
    // réécrit dans le tableau standard, que la lecture générique relit ensuite
    const accountHistory = orbit ? null : adaptAccountHistory(raw, zone);
    setAccountOriginal(accountHistory ? l : null);
    setAccountZone(accountHistory ? zone : "");
    const dedicated = orbit || !accountHistory && (isBinanceStatement(raw[0] ?? []) || !!normalizeBinanceStatement(raw) || detectKraken(raw) !== null
      || detectSwissborg(raw) !== null || detectLedgerLive(raw) || detectChainExport(raw) || detectTaxSoftwareCsv(raw)
      // export de futures / perpétuels : jamais lu comme des achats et ventes de cryptos
      || !!detectDerivatives(raw, l.name)
      // exports dYdX / Hyperliquid : déjà lus directement (adresse) — laissés tels quels pour l'avertissement
      || !!detectDydxExport(raw[0] ?? []) || detectHyperliquidExport(raw[0] ?? []));
    const a = accountHistory ?? (dedicated ? null : adaptExport(raw));
    if (a) l = { ...l, sheets: { ...l.sheets, [name]: a.grid } };
    setAdapted(a ? { platform: a.platform, skipped: a.skipped, executions: a.executions } : null);
    const g = l.sheets[name]!;
    const h = findHeaderRow(g);
    setFile(l);
    setSheet(name);
    setHeaderRow(h);
    setMapping(suggestMapping(g[h] ?? []).mapping);
    setFormatSeen(null);
    void app.settings().then((st) => {
      const saved = st[`import_format:${formatKey(g[h] ?? [])}`];
      if (!saved) return setFormatSeen(false);
      try { const v = JSON.parse(saved) as { mapping: ColumnMapping; currency?: "EUR" | "USD" }; setMapping(v.mapping); if (v.currency) setFileCurrency(v.currency); setFormatSeen(true); } catch { setFormatSeen(false); }
    });
    setFileCurrency(a ? a.currency : detectFileCurrency(g[h] ?? [], g.slice(h + 1)) === "USD" ? "USD" : "EUR");
    setMode(detectSnapshot(g[h] ?? []) ? "snapshot" : "journal");
    setCostEdits({});
  }
  const snapMap = file ? detectSnapshot(headers) : null;
  // Relevé Binance reconnu à son CONTENU, quelle que soit la langue de l'export
  const normalized = useMemo(() => (file ? normalizeBinanceStatement(grid) : null), [file, sheet]);
  const isBinance = !!file && (isBinanceStatement(grid[0] ?? []) || !!normalized);
  const [forceGeneric, setForceGeneric] = useState(false);
  const [mappingOpen, setMappingOpen] = useState(false);
  // Autres formats reconnus automatiquement (importés sans écran à remplir)
  const known = file && isOrbitCsv(grid) ? "orbit" : !file || isBinance || detectHyperliquidExport(grid[0] ?? []) ? null : detectKraken(grid) !== null ? "kraken" : detectSwissborg(grid) !== null ? "swissborg" : detectLedgerLive(grid) ? "ledger" : detectChainExport(grid) ? "chain" : detectTaxSoftwareCsv(grid) ? "taxcsv" : detectDerivatives(grid, file?.name ?? "") ? "derivatives" : null;
  const partial = file && !isBinance && !known && !forceGeneric ? detectBinancePartialExport(grid[0] ?? [], file.name) : null;
  // Exports de l'interface dYdX (trades, transferts, funding, vault) : inutiles, Orbit lit
  // dYdX directement par ton adresse dydx1… ; les importer compterait tout deux fois
  const dydxExport = file && !isBinance && !known && !forceGeneric ? detectDydxExport(grid[0] ?? []) : null;
  const hlExport = file && !isBinance && !forceGeneric && detectHyperliquidExport(grid[0] ?? []);
  const autoOk = mapping.date !== undefined && mapping.asset !== undefined && mapping.quantity !== undefined;
  const [binanceDone, setBinanceDone] = useState<Awaited<ReturnType<typeof app.importBinance>> | null>(null);
  const opening = useData(() => app.openingBalances());
  const [partialDone, setPartialDone] = useState<Awaited<ReturnType<typeof app.importBinancePartial>> | null>(null);
  const absorbable = partial && /dépôts|retraits/.test(partial.kind);
  async function commitPartial() {
    if (!file || !partial) return;
    setBusy(true);
    try {
      const r = await app.importBinancePartial(file.name, grid, /retrait/.test(partial.kind) && !/dépôt/.test(partial.kind) ? "withdrawal" : "deposit");
      setPartialDone(r);
      setFile(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const [knownDone, setKnownDone] = useState<{ title: string; lines: [string, string][]; derivatives?: { byCoin: { coin: string; net: Dec; gains: Dec; losses: Dec }[]; days: number; platform: string } } | null>(null);
  /** dernier import réussi : contrôle affiché juste après (période, trous, soldes, à vérifier) */
  const [lastBatch, setLastBatch] = useState<string | null>(null);
  async function commitKnown() {
    if (!file || !known) return;
    setBusy(true);
    try {
      if (known === "orbit") {
        const r = await app.importOrbitCsv(file.name, grid);
        setLastBatch(r.batchId);
        setKnownDone({ title: tr("CSV Orbit importé"), lines: [[tr("Opérations ajoutées"), String(r.inserted)], [tr("Déjà connues (ignorées)"), String(r.skipped)]] });
      } else if (known === "kraken") {
        const r = await app.importKraken(file.name, grid);
        setLastBatch(r.batchId);
        setKnownDone({ title: tr("Export Kraken importé"), lines: [
          [tr("Format"), r.format === "nouveau" ? tr("Ledgers, nouveau format (16 colonnes)") : tr("Ledgers, ancien format")],
          [tr("Opérations ajoutées"), String(r.inserted)],
          [tr("Argent déposé sur Kraken"), money(r.fiatDeposited, "EUR")],
          [tr("Retraits rapprochés de tes wallets"), String(r.matched)],
          ...(r.toReview ? [[tr("À vérifier (marge, ajustements, airdrops…)"), String(r.toReview)] as [string, string]] : []),
        ] });
      } else if (known === "swissborg") {
        const r = await app.importSwissborg(file.name, grid);
        setLastBatch(r.batchId);
        setKnownDone({ title: tr("Relevé SwissBorg importé"), lines: [[tr("Opérations ajoutées"), String(r.inserted)], [tr("Euros déposés sur SwissBorg"), money(r.fiatDeposited, "EUR")], [tr("Retraits rapprochés de tes wallets"), String(r.matched)],
          ...(r.unread?.length ? [[tr("Lignes non reconnues (non importées)"), r.unread.map((u) => `${u.count} × ${u.type}`).join(" · ")] as [string, string]] : [])] });
      } else if (known === "derivatives") {
        const r = await app.importDerivatives(file.name, grid);
        setLastBatch(r.batchId);
        setKnownDone({ title: tr("Export de futures / perpétuels importé"), lines: [
          [tr("Compte"), r.account],
          [tr("Résultats ajoutés (un par jour et par monnaie)"), String(r.inserted)],
          ...(r.skipped ? [[tr("Lignes sans monnaie de règlement reconnue (ignorées)"), String(r.skipped)] as [string, string]] : []),
        ], derivatives: { byCoin: r.byCoin, days: r.days, platform: r.platform } });
      } else if (known === "taxcsv") {
        let r;
        try { r = await app.importTaxSoftwareCsv(file.name, grid); setLastBatch(r.batchId); }
        catch (e) {
          const c = (e as Error & { candidates?: { id: string; name: string }[] }).candidates;
          if ((e as Error).message !== "WALLET_CHOICE" || !c?.length) throw e;
          const pick = prompt(tr("Ce fichier concerne quelle adresse ?\n\n{0}\n\nTape le numéro :", c.map((x, i) => `${i + 1}. ${x.name}`).join("\n")));
          const w = c[Number(pick) - 1];
          if (!w) throw new Error(tr("Import annulé : aucune adresse choisie."));
          r = await app.importTaxSoftwareCsv(file.name, grid, w.id);
        }
        setKnownDone({ title: tr("Historique importé (export de logiciel fiscal)"), lines: [[tr("Transactions ajoutées"), String(r.inserted)], [tr("Déjà connues ou délégations (ignorées)"), String(r.skipped)], [tr("Transferts et échanges reliés"), String(r.matched)]] });
      } else if (known === "chain") {
        const r = await app.importChainExport(file.name, grid);
        setLastBatch(r.batchId);
        setKnownDone({ title: tr("Historique de l'adresse importé"), lines: [[tr("Transactions ajoutées (historique ancien)"), String(r.inserted)], [tr("Déjà lues depuis la blockchain (ignorées)"), String(r.skipped)], [tr("Transferts et swaps reliés"), String(r.matched)]] });
      } else {
        const r = await app.importLedgerLive(file.name, grid);
        setLastBatch(r.batchId);
        setKnownDone({ title: tr("Export Ledger Live importé"), lines: [[tr("Opérations ajoutées (Ethereum, Bitcoin…)"), String(r.inserted)], [tr("Lignes ignorées (déjà lues, non confirmées ou spam)"), String(r.skipped)], [tr("Swaps et transferts reliés"), String(r.matched)], ...(r.unread.length ? [[tr("Lignes non reconnues (non importées)"), r.unread.join(", ")] as [string, string]] : [])] });
      }
      setFile(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  // Formats reconnus (Binance, SwissBorg, Ledger Live) : importés tout de suite, sans écran à remplir
  useEffect(() => {
    if (!file || busy) return;
    if (known === "orbit") void commitKnown();
    else if (isBinance) void commitBinance();
    else if (known) void commitKnown();
    else if (absorbable) void commitPartial();
  }, [file, sheet]);

  async function commitBinance() {
    if (!file) return;
    setBusy(true);
    try {
      const r = await app.importBinance(file.name, grid, (m) => toast(m));
      setBinanceDone(r);
      setLastBatch(r.batchId);
      setFile(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function switchFull() {
    if (!confirm(tr("Remplacer les soldes d'ouverture de ton tableur par l'historique complet (relevé Binance + synchronisation de tes wallets depuis le début) ? Rien n'est supprimé définitivement."))) return;
    setBusy(true);
    try {
      const r = await app.switchToFullHistory((m) => toast(m));
      toast(tr("Historique complet : {0} soldes d'ouverture retirés, {1} transfert(s) rapproché(s)", r.removedOpening, r.matched));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const snapOpts = { date: new Date(snapDate + "T23:59:59").toISOString(), currency: "EUR" as const, walletId: walletId || null, costOverrides: Object.fromEntries(Object.entries(costEdits).filter(([, v]) => v.trim() !== "").map(([k, v]) => [k, v.replace(/\s/g, "").replace(",", ".")])) };
  const snap = useMemo(() => (file && mode === "snapshot" && snapMap ? buildSnapshotPreview(grid, headerRow, snapMap, snapOpts) : null), [file, sheet, headerRow, mode, snapDate, walletId, JSON.stringify(costEdits)]);
  async function commitSnap() {
    if (!file || !snapMap) return;
    setBusy(true);
    try {
      const r = await app.commitSnapshot(file.name, grid, headerRow, snapMap, snapOpts);
      toast(tr("{0} positions importées comme soldes d'ouverture au {1}", r.inserted, snapDate.split("-").reverse().join("/")));
      setFile(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function commit() {
    if (!file || !preview) return;
    setBusy(true);
    try {
      const r = await app.commitImport(file.name + (Object.keys(file.sheets).length > 1 ? ` — ${sheet}` : ""), grid, mapping, opts, headerRow, includeDup);
      await app.setSetting(`import_format:${formatKey(headers)}`, JSON.stringify({ mapping, currency: fileCurrency }), { silent: true }).catch(() => {});
      setLastBatch(r.batchId);
      toast(tr("{0} transactions importées{1}", r.inserted, r.valued ? tr(", {0} valorisées au prix historique", r.valued) : ""));
      setFile(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div style={{ flex: "1 0 100%" }}>
          <h1 className="page-title">{tr("Importer un relevé (Excel, CSV ou PDF)")}</h1>
          <p className="page-sub"><button className="link-btn" onClick={() => navigate("transactions")}>{tr("← Transactions")}</button>{tr(" · Tes données existantes ne sont jamais écrasées. Chaque import peut être annulé. Tes saisies : Transactions → filtre « Saisies ».")}</p>
        </div>
      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 className="panel-title">{tr("Repartir proprement")}</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{tr("Retire tous tes imports (tes wallets et réglages sont conservés) et relance une synchro fraîche de tes adresses. Redépose ensuite tes relevés — Binance, SwissBorg, Ledger, exports d'adresses, achats par carte — dans n'importe quel ordre : tout est rapproché depuis zéro, avec le même résultat quel que soit l'ordre.")}</p>
        <button className="btn" onClick={async () => {
          if (!confirm(tr("Retirer tous les imports et resynchroniser tes adresses ? Tu redéposeras ensuite tes relevés."))) return;
          const n = await app.cleanSlateImports();
          toast(tr("{0} opérations importées retirées : redépose tes relevés", n));
        }}>{tr("Repartir proprement")}</button>
      </section>
      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 className="panel-title">{tr("Tes imports ")}<small>{(batches.data ?? []).filter((b) => !b.undone_at).length}{tr(" actif")}{(batches.data ?? []).filter((b) => !b.undone_at).length > 1 ? "s" : ""}</small></h2>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>{tr("Chaque fichier importé est conservé tel quel : « Télécharger le fichier » pour le récupérer. Pour un import fait avec une ancienne version, « Joindre le fichier d'origine » le fait garder sans rien réimporter.")}</p>
        {(batches.data ?? []).length === 0 ? <p className="muted" style={{ margin: 0 }}>{tr("Aucun import pour l'instant : dépose un fichier ci-dessous.")}</p> : (
          <>
          <div className="btn-row" style={{ gap: 10, marginBottom: 8 }}>
            <label className="btn-row" style={{ gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={sel.size > 0 && sel.size === (batches.data ?? []).length} onChange={(e) => setSel(e.target.checked ? new Set((batches.data ?? []).map((b) => b.id)) : new Set())} />{tr("Tout sélectionner")}</label>
            <button className="btn btn-sm btn-danger" disabled={!sel.size || deleting} onClick={async () => {
              const chosen = (batches.data ?? []).filter((b) => sel.has(b.id));
              const active = chosen.filter((b) => !b.undone_at);
              const n = active.reduce((a, b) => a + b.row_count, 0);
              if (!confirm(tr("Supprimer {0} import{1} ?\n\n{2}Chaque import disparaît de la liste avec son fichier d'origine. Tu pourras réimporter le même fichier plus tard, sans doublon.", chosen.length, chosen.length > 1 ? "s" : "", active.length ? tr("{0} encore actif{1} : {2} transaction{3} sortiront de tes calculs (euros versés, prix de revient…).\n", active.length, active.length > 1 ? "s" : "", n, n > 1 ? "s" : "") : ""))) return;
              setDeleting(true);
              try { const r = await app.deleteImports([...sel]); setSel(new Set()); toast(tr("{0} import{1} supprimé{2}", r.deleted, r.deleted > 1 ? "s" : "", r.deleted > 1 ? "s" : "")); }
              catch (err) { toast((err as Error).message, true); }
              finally { setDeleting(false); }
            }}>{deleting ? <Spinner /> : tr("Supprimer la sélection{0}", sel.size ? ` (${sel.size})` : "")}</button>
          </div>
          <div className="rows">
            {(batches.data ?? []).map((b) => (
              <div className="row" key={b.id}>
                <input type="checkbox" aria-label={tr("Sélectionner {0}", b.file_name)} checked={sel.has(b.id)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(b.id); else n.delete(b.id); setSel(n); }} />
                <div className="grow" style={{ opacity: b.undone_at ? 0.55 : 1 }}>
                  <strong>{b.file_name}</strong>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {date(b.imported_at, true)} · {b.row_count}{tr(" transactions")}{b.undone_at ? <span className="chip" style={{ marginLeft: 8 }}>{tr("annulé le ")}{date(b.undone_at, true)}</span> : <span className="chip gain" style={{ marginLeft: 8 }}>{tr("actif")}</span>}
                  </div>
                </div>
                {originals.data?.has(b.id)
                  ? <button className="btn btn-sm" onClick={() => downloadOriginal(b.id)} title={tr("Le fichier exactement tel que tu l'as importé")}>{tr("Télécharger le fichier")}</button>
                  : (
                    <label className="btn btn-sm btn-ghost" title={tr("Importé avec une version précédente d'Orbit, qui ne gardait pas les fichiers : choisis le fichier sur ton ordinateur pour qu'Orbit le conserve (rien n'est réimporté)")}>{tr("Joindre le fichier d'origine")}<input type="file" hidden onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        if (f.name !== b.file_name && !confirm(tr("Le fichier choisi (« {0} ») n'a pas le même nom que l'import (« {1} »). Le joindre quand même ?", f.name, b.file_name))) return;
                        await attachOriginal(b.id, f);
                        toast(tr("Fichier joint à « {0} » : tu peux maintenant le télécharger", b.file_name));
                      }} />
                    </label>
                  )}
                {b.undone_at ? (
                  <button className="btn btn-sm" disabled={undoing === b.id} onClick={async () => { setUndoing(b.id); try { const n = await app.redoImport(b.id); toast(tr("Import rétabli : {0} transactions", n)); } finally { setUndoing(null); } }}>{undoing === b.id ? <Spinner /> : tr("Rétablir")}</button>
                ) : (
                  <button className="btn btn-sm btn-ghost btn-danger" disabled={undoing === b.id} onClick={async () => {
                    if (!confirm(tr("Annuler l'import « {0} » ? Ses transactions sont retirées des calculs ; tu pourras le rétablir.", b.file_name))) return;
                    setUndoing(b.id);
                    try { const n = await app.undoImport(b.id); toast(n ? tr("Import annulé : {0} transactions retirées", n) : tr("Cet import ne contenait plus de transaction active (déjà retirées)")); }
                    finally { setUndoing(null); }
                  }}>{undoing === b.id ? <Spinner /> : tr("Annuler cet import")}</button>
                )}
              </div>
            ))}
          </div>
          </>
        )}
      </section>
      </div>
      {err && (
        <div className="notice error">
          <span>{tr(err)}</span>
          {/* le fichier n'a pas pu être importé : revenir au dépôt d'un fichier */}
          {file && <button className="btn btn-sm" style={{ marginLeft: "auto" }} onClick={() => { setFile(null); setErr(null); setForceGeneric(false); }}>{tr("Choisir un autre fichier")}</button>}
        </div>
      )}

      {lastBatch && !file && <ImportCheckPanel batchId={lastBatch} onClose={() => setLastBatch(null)} />}
      {knownDone && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <h2 className="panel-title"><span><span className="gain"></span> {tr(knownDone.title)}</span></h2>
          <dl className="kv">{knownDone.lines.map(([k, v]) => <><dt key={k}>{tr(k)}</dt><dd>{v}</dd></>)}</dl>
          {knownDone.derivatives && <DerivativesNote {...knownDone.derivatives} />}
        </section>
      )}
      {busy && file && known && (
        <section className="panel" style={{ marginBottom: 16 }}><span className="btn-row"><Spinner />{tr(" Import de ")}{file.name}…</span></section>
      )}
      {partialDone && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <h2 className="panel-title"><span><span className="gain"></span> {partialDone.kind === "deposit" ? tr("Dépôts") : tr("Retraits")}{tr(" Binance absorbés")}</span></h2>
          <dl className="kv">
            <dt>{tr("Opérations dans le fichier")}</dt><dd>{partialDone.rows}</dd>
            <dt>{tr("Déjà incluses dans ton relevé (ignorées)")}</dt><dd>{partialDone.alreadyIncluded}</dd>
            <dt>{tr("Ajoutées")}</dt><dd style={{ fontWeight: 700 }}>{partialDone.inserted}</dd>
            <dt>{tr("Rapprochées de tes wallets")}</dt><dd>{partialDone.matched}</dd>
          </dl>
          {partialDone.inserted === 0 && <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>{tr("Rien de nouveau : tout était déjà dans ton historique, aucun doublon créé.")}</p>}
        </section>
      )}
      {busy && file && (isBinance || absorbable) && (
        <section className="panel" style={{ marginBottom: 16 }}><span className="btn-row"><Spinner />{tr(" Import de ")}{file.name}…</span></section>
      )}
      {binanceDone && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <h2 className="panel-title">{tr("Relevé Binance importé")}</h2>
          <dl className="kv">
            <dt>{tr("Opérations ajoutées")}</dt><dd>{binanceDone.inserted}</dd>
            <dt>{tr("Achats en euros / ventes")}</dt><dd>{binanceDone.stats.buys} / {binanceDone.stats.sells}</dd>
            <dt>{tr("Swaps crypto → crypto")}</dt><dd>{binanceDone.stats.swaps}</dd>
            <dt>{tr("Prix historiques")}</dt><dd>{tr("récupérés en arrière-plan (progression en bas à gauche)")}</dd>
            <dt>{tr("Rewards et airdrops")}</dt><dd>{binanceDone.stats.rewards}</dd>
            <dt>{tr("Retraits rapprochés de tes wallets")}</dt><dd>{binanceDone.matched}</dd>
            {binanceDone.fiat.byLabel.map((l) => (<><dt key={l.label} style={{ paddingLeft: 12 }}>« {tr(l.label)} » ({l.count}{tr(" virements)")}</dt><dd key={l.label + "v"}>{money(Dec.from(l.total), currency)}</dd></>))}
            <dt>{tr("Euros déposés sur Binance")}</dt><dd>{money(binanceDone.fiat.deposited, currency)}</dd>
            <dt>{tr("Euros retirés vers ta banque")}</dt><dd>{money(binanceDone.fiat.withdrawn, currency)}</dd>
            <dt style={{ fontWeight: 600, color: "var(--text)" }}>{tr("Capital net versé")}</dt><dd style={{ fontWeight: 700 }}>{money(binanceDone.fiat.deposited.sub(binanceDone.fiat.withdrawn), currency)}</dd>
          </dl>
          <AccountStillOpen name="Binance" />
          {binanceDone.derivatives.days > 0 && <DerivativesNote byCoin={binanceDone.derivatives.byCoin} days={binanceDone.derivatives.days} platform="Binance" />}
          {binanceDone.unknownOperations.length > 0 && <p className="muted" style={{ fontSize: 13 }}>{tr("Opérations non reconnues, à vérifier : ")}{binanceDone.unknownOperations.map(op => tr(op)).join(", ")}</p>}
          {(opening.data ?? []).length > 0 && (
            <div className="notice" style={{ marginTop: 14, marginBottom: 0 }}>
              <span>{tr("Tes soldes d'ouverture (tableur) font maintenant doublon avec cet historique. Passe à l'historique complet : les soldes d'ouverture sont retirés et tes wallets sont resynchronisés depuis le début.")}</span>
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={switchFull}>{busy ? tr("En cours…") : tr("Passer à l'historique complet")}</button>
            </div>
          )}
        </section>
      )}

      {/* aussi après un import automatique : un mot inconnu ne doit jamais passer inaperçu */}
      {french && (
            <div className="notice info">
              <span>{tr("Relevé {0} en français reconnu.", french.platform)}{french.unknown.length > 0 && <> {tr("Opérations non reconnues : {0}. Vérifie ces lignes, ou télécharge le relevé en anglais.", french.unknown.join(", "))}</>}</span>
            </div>
          )}
      {file && dydxExport ? (
        <section className="panel">
          <h2 className="panel-title">{tr("Export dYdX (")}{dydxExport}{tr(") : rien à importer ")}<small>{file.name}</small></h2>
          <p style={{ marginTop: 0 }}>{tr("Orbit lit ton compte dYdX ")}<strong>{tr("directement")}</strong>{tr(", avec ton adresse ")}<span className="mono">{tr("dydx1…")}</span>{tr(" ajoutée dans Wallets : trades, funding, dépôts et retraits sont déjà comptés (accueil, « Ton résultat » → « Détail par token »). Importer ce fichier en plus les compterait ")}<strong>{tr("deux fois")}</strong>.</p>
          <div className="btn-row" style={{ justifyContent: "flex-end" }}>
            <button className="btn btn-primary" onClick={() => setFile(null)}>{tr("Choisir un autre fichier")}</button>
          </div>
        </section>
      ) : file && hlExport ? (
        <section className="panel">
          <h2 className="panel-title">{tr("Export Hyperliquid : rien à importer ")}<small>{file.name}</small></h2>
          <p style={{ marginTop: 0 }}>{tr("Orbit lit ton compte Hyperliquid directement, avec ton adresse 0x… ajoutée dans Wallets (réseau Hyperliquid) : résultats de trading, financement, dépôts et retraits sont déjà comptés (accueil, « Ton résultat » → « Futures et perpétuels »). Importer ce fichier en plus les compterait deux fois.")}</p>
          <div className="btn-row" style={{ justifyContent: "flex-end" }}>
            <button className="btn btn-primary" onClick={() => setFile(null)}>{tr("Choisir un autre fichier")}</button>
          </div>
        </section>
      ) : !file ? (
        <section className="panel">
          <PlatformHelp />
          <label
            className={"drop" + (over ? " over" : "")}
            style={{ display: "block", cursor: "pointer" }}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) load(f); }}
          >
            <strong style={{ color: "var(--text)", display: "block", marginBottom: 4 }}>{tr("Dépose ton fichier ici ou clique pour le choisir")}</strong>{tr(".xlsx, .ods, .csv ou relevé .pdf — journal daté ou tableau de positions : les colonnes sont reconnues automatiquement, tu pourras les ajuster.")}<input type="file" accept=".xlsx,.ods,.csv,.tsv,.txt,.pdf" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
          </label>
        </section>
      ) : (
        <>
          {partial && !absorbable && (
            <section className="panel">
              <h2 className="panel-title">{tr("Ce fichier ne contient que tes ")}{partial.kind}{tr(" Binance ")}<small>{file.name}</small></h2>
              <p style={{ marginTop: 0 }}>{tr("C'est un export partiel. Toutes ces opérations sont déjà dans ton ")}<strong>{tr("relevé complet")}</strong>{tr(" (« Historique des transactions »), qui contient aussi tes achats, swaps et rewards. L'importer en plus les compterait ")}<strong>{tr("deux fois")}</strong>.</p>
              <p className="muted" style={{ fontSize: 13 }}>{tr("Pour obtenir le relevé complet : sur Binance, cherche l'export de l'« Historique des transactions » (relevé de toutes les opérations, format CSV) — pas l'historique des dépôts seul. Tu peux aussi utiliser le fichier ")}<span className="mono">{tr("Binance_historique_2022-2026.csv")}</span>{tr(" déjà préparé.")}</p>
              <div className="btn-row" style={{ justifyContent: "flex-end" }}>
                <button className="btn btn-ghost" onClick={() => setForceGeneric(true)}>{tr("Importer quand même")}</button>
                <button className="btn btn-primary" onClick={() => { setFile(null); setForceGeneric(false); }}>{tr("Choisir un autre fichier")}</button>
              </div>
            </section>
          )}
          {!partial && !isBinance && !known && snapMap && (
            <div className="notice info">
              <span>{tr("Ce fichier ressemble à un ")}<strong>{tr("tableau de positions")}</strong>{tr(" (quantités et prix de revient, sans dates d'opération).")}</span>
              <span className="seg">
                <button aria-pressed={mode === "snapshot"} onClick={() => setMode("snapshot")}>{tr("Tableau de positions")}</button>
                <button aria-pressed={mode === "journal"} onClick={() => setMode("journal")}>{tr("Journal daté")}</button>
              </span>
            </div>
          )}
          {isBinance || partial || known ? null : mode === "snapshot" && snap ? (
            <section className="panel">
              <h2 className="panel-title">{tr("Soldes d'ouverture ")}<small>{file.name}{Object.keys(file.sheets).length > 1 ? ` — ${sheet}` : ""}</small></h2>
              <div className="filters">
                {Object.keys(file.sheets).length > 1 && (
                  <label className="field"><span>{tr("Feuille")}</span>
                    <select className="input" value={sheet} onChange={(e) => choose(accountOriginal ?? file, e.target.value)}>{Object.keys(file.sheets).map((n) => <option key={n}>{n}</option>)}</select>
                  </label>
                )}
                <label className="field"><span>{tr("Ce tableau était à jour le")}</span><input className="input" type="date" value={snapDate} onChange={(e) => setSnapDate(e.target.value)} /></label>
                <label className="field"><span>{tr("Wallet")}</span>
                  <select className="input" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                    <option value="">{tr("Aucun")}</option>
                    {(wallets.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </label>
              </div>
              <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{tr("Chaque position devient un solde d'ouverture à son coût (quantité × prix de revient). Ensuite, la synchronisation des wallets n'ajoutera que les mouvements ")}<strong>{tr("postérieurs")}</strong>{tr(" à cette date, pour ne rien compter deux fois. Les positions soldées ne sont pas importées : leurs gains encaissés ne sont pas dans le fichier.")}</p>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>{tr("Ligne")}</th><th>{tr("Nom")}</th><th>{tr("Actif")}</th><th className="right">{tr("Quantité")}</th><th className="right">{tr("PRU")}</th><th className="right">{tr("Coût total retenu")}</th><th>{tr("Remarques")}</th></tr></thead>
                  <tbody>
                    {snap.rows.filter((r) => r.status !== "skipped").map((r) => (
                      <tr key={r.line} style={{ opacity: r.status === "closed" ? 0.5 : 1 }}>
                        <td className="muted">{r.line}</td>
                        <td>{r.name}</td>
                        <td>{r.assetId?.toUpperCase()}</td>
                        <td className="right">{r.quantity ? qty(r.quantity) : "—"}</td>
                        <td className="right">{r.avgCost ? money(r.avgCost, currency, { precise: true }) : "—"}</td>
                        <td className="right">
                          {r.status === "import" ? (
                            <input className="input" style={{ width: 130, textAlign: "right" }} inputMode="decimal" value={costEdits[r.assetId!] ?? r.cost?.toFixed(2) ?? ""} onChange={(e) => setCostEdits({ ...costEdits, [r.assetId!]: e.target.value })} aria-label={tr("Coût total {0}", r.name)} />
                          ) : "—"}
                        </td>
                        <td style={{ whiteSpace: "normal", fontSize: 13 }} className={r.status === "error" ? "loss" : "muted"}>{r.notes.map(n => tr(n)).join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="btn-row" style={{ justifyContent: "space-between", marginTop: 16 }}>
                <span>{tr("Coût total importé : ")}<strong>{money(snap.totalCost, currency)}</strong></span>
                <span className="btn-row">
                  <button className="btn" onClick={() => setFile(null)}>{tr("Annuler")}</button>
                  <button className="btn btn-primary" disabled={busy || snap.transactions.length === 0} onClick={commitSnap}>{busy ? tr("Import en cours…") : tr("Importer {0} positions", snap.transactions.length)}</button>
                </span>
              </div>
            </section>
          ) : (<>
          <section className="panel">
            <h2 className="panel-title">{tr("Correspondance des colonnes ")}<small>{file.name}</small></h2>
            {!adapted && !(preview && preview.rows.some((r) => !r.errors.length)) && (
              <p className="gap-dup-note" style={{ marginTop: -4 }}>{tr("Format non reconnu. Si ce relevé vient d'une plateforme, télécharge-le en anglais (langue du site ou du compte), puis réessaie. Tu peux aussi indiquer les colonnes toi-même.")}</p>
            )}
            {adapted && (
              <p className="import-adapted" style={{ marginTop: -4 }}>
                {adapted.platform === "Trade Republic" ? tr("Export Trade Republic reconnu : achats et ventes crypto en euros uniquement. Les titres boursiers et les mouvements d’espèces sont ignorés ; les autres lignes crypto sont à vérifier.") : adapted.platform === "Gate.io" || adapted.platform === "MEXC" ? tr("Export {0} reconnu : les échanges, dépôts et retraits vérifiables sont importés. Les autres lignes sont signalées : contrôle-les, ainsi que tes soldes.", adapted.platform) : tr("Export {0} reconnu : achats, ventes, conversions, récompenses, dépôts et retraits sont lus automatiquement.", adapted.platform)}
                {adapted.skipped === 1 && " " + tr("1 ligne ignorée (mouvement interne, fiat, annulation ou donnée non exploitable).")}
                {adapted.skipped > 1 && " " + tr("{0} lignes ignorées (mouvements internes, fiat, annulations ou données non exploitables).", adapted.skipped)}
              </p>
            )}
            {accountOriginal && (accountZone || grid.slice(1).some(r => !r[0])) && (
              <label className="field" style={{ maxWidth: 340, marginBottom: 12 }}>
                <span>{tr("Fuseau des dates sans indication (relevé)")}</span>
                <select className="input" value={accountZone} onChange={e => choose(accountOriginal, sheet, e.target.value)}>
                  <option value="">{tr("À confirmer — ne pas supposer")}</option>
                  <option value="UTC">UTC</option>
                  <option value="Europe/Paris">Europe/Paris</option>
                  <option value="UTC+01:00">UTC+01:00</option>
                  <option value="UTC+02:00">UTC+02:00</option>
                  <option value="UTC+08:00">UTC+08:00</option>
                  <option value="UTC-05:00">UTC−05:00</option>
                  <option value="UTC-04:00">UTC−04:00</option>
                </select>
                <small className="muted">{tr("Choisis seulement le fuseau confirmé par ton relevé. Les dates déjà zonées ne changent pas.")}</small>
              </label>
            )}
            {formatSeen !== null && !adapted && (
              <p className="muted" style={{ marginTop: -4 }}>
                {formatSeen
                  ? tr("Format déjà importé : ton réglage des colonnes est repris.")
                  : tr("Nouveau format de fichier : vérifie que chaque colonne correspond bien avant d'importer (ton réglage sera retenu pour la prochaine fois).")}
                {/\.pdf$/i.test(file.name) && tr(" Relevé PDF : les colonnes sont déduites de l'alignement du texte — contrôle l'aperçu ligne par ligne.")}
              </p>
            )}
            <div className="filters">
              {Object.keys(file.sheets).length > 1 && (
                <label className="field"><span>{tr("Feuille")}</span>
                  <select className="input" value={sheet} onChange={(e) => choose(accountOriginal ?? file, e.target.value)}>
                    {Object.keys(file.sheets).map((n) => <option key={n}>{n}</option>)}
                  </select>
                </label>
              )}
              <label className="field"><span>{tr("Ligne d'en-tête")}</span>
                <input className="input" type="number" min={1} value={headerRow + 1} onChange={(e) => { const h = Math.max(0, Number(e.target.value) - 1); setHeaderRow(h); setMapping(suggestMapping(grid[h] ?? []).mapping); }} />
              </label>
              <label className="field"><span>{tr("Type si non précisé")}</span>
                <select className="input" value={defaultType} onChange={(e) => setDefaultType(e.target.value as TxType)}>
                  {TX_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
                </select>
              </label>
              <label className="field"><span>{tr("Prix du fichier en")}</span>
                <select className="input" value={fileCurrency} onChange={(e) => setFileCurrency(e.target.value as "EUR" | "USD")} title={tr("Dollars : convertis en euros au cours du jour de chaque opération")}>
                  <option value="EUR">{tr("euros (€)")}</option>
                  <option value="USD">{tr("dollars ($) — convertis en euros")}</option>
                </select>
              </label>
              <label className="field"><span>{tr("Wallet")}</span>
                <select className="input" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                  <option value="">{tr("Aucun")}</option>
                  {(wallets.data ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </label>
            </div>
            {autoOk && !mappingOpen ? (
              <div className="notice compact" style={{ marginTop: 12 }}>
                <span>
                  <span className="gain"></span>{tr(" Colonnes reconnues automatiquement :")}{" "}
                  {(["date", "type", "asset", "quantity", "total", "fee", "txHash"] as const).filter((k) => mapping[k] !== undefined).map((k) => `${FIELD_LABELS[k] ?? k} ← ${String(headers[mapping[k]!] ?? "")}`).join(" · ")}
                </span>
                <button className="btn btn-sm" onClick={() => setMappingOpen(true)}>{tr("Vérifier / modifier")}</button>
              </div>
            ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>{tr("Champ Orbit")}</th><th>{tr("Colonne du fichier")}</th><th>{tr("Exemple")}</th></tr></thead>
                <tbody>
                  {IMPORT_FIELDS.map((f: ImportField) => (
                    <tr key={f}>
                      <td>{FIELD_LABELS[f]}{["date", "asset", "quantity"].includes(f) ? " *" : ""}</td>
                      <td>
                        <select className="input" style={{ maxWidth: 260 }} value={mapping[f] ?? ""} onChange={(e) => setMapping({ ...mapping, [f]: e.target.value === "" ? undefined : Number(e.target.value) })}>
                          <option value="">{tr("Ignorer")}</option>
                          {headers.map((h, i) => <option key={i} value={i}>{String(h ?? `Colonne ${i + 1}`)}</option>)}
                        </select>
                      </td>
                      <td className="muted">{mapping[f] !== undefined ? String(grid[headerRow + 1]?.[mapping[f]!] instanceof Date ? (grid[headerRow + 1]![mapping[f]!] as Date).toLocaleDateString(locale()) : (grid[headerRow + 1]?.[mapping[f]!] ?? "")) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
            <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>{tr("Les colonnes calculées (prix moyen, valeur actuelle, plus-value…) sont ignorées : Orbit les recalcule.")}</p>
          </section>

          {preview && (
            <section className="panel" style={{ marginTop: 16 }}>
              <h2 className="panel-title">{tr("Aperçu")}</h2>
              <div className="btn-row" style={{ gap: 20, marginBottom: 14 }}>
                <span><strong>{preview.stats.detected}</strong>{tr(" lignes détectées")}</span>
                <span><strong>{preview.stats.valid}</strong>{tr(" à importer")}</span>
                <span className={preview.stats.warnings ? "staking" : ""}><strong>{preview.stats.warnings}</strong>{tr(" avertissements")}</span>
                <span className={preview.stats.errors ? "loss" : ""}><strong>{preview.stats.errors}</strong>{tr(" erreurs")}</span>
                {preview.stats.duplicates > 0 && <span><strong>{preview.stats.duplicates}</strong>{tr(" doublons")}</span>}
                <span className="muted">{tr("séparateur décimal « ")}{preview.decimalSeparator} »</span>
                <button className="btn btn-sm btn-ghost" title={tr("Structure du fichier et lignes à problème, sans montant exact, sans date ni adresse : à envoyer pour obtenir de l'aide")}
                  onClick={async () => { const ok = await copyText(anonymousImportReport(preview, headers, { currency: fileCurrency })); toast(ok ? tr("Rapport anonyme copié : relis-le avant de l'envoyer") : tr("Copie impossible"), !ok); }}>
                  {tr("Copier un rapport anonyme")}
                </button>
              </div>
              <PreviewTotals preview={preview} currency={fileCurrency} />
              {fiatOnlyFile(grid, mapping, preview.stats.valid) && (
                <div className="gap-dup-note" role="note" style={{ marginBottom: 12 }}>
                  <div><strong>{tr("Ce fichier ressemble à des virements en euros, pas à des opérations crypto")}</strong>
                    <p className="muted" style={{ margin: "4px 0 0" }}>{tr("Des euros envoyés de ta banque vers un exchange ne s'importent pas : Orbit compte l'argent investi d'après tes achats (relevés d'exchange, CoinMarketCap…). Les importer le ferait compter deux fois. Ton tableau reste un bon contrôle : son total doit être proche de « Tu as versé » sur le tableau de bord (« Détail par source »). S'il est nettement plus grand, il manque des achats — un relevé d'exchange à importer.")}</p>
                    <SaveAsContributions grid={grid} mapping={mapping} />
                  </div>
                </div>
              )}
              <div className="table-wrap" style={{ maxHeight: 420, overflowY: "auto" }}>
                <table>
                  <thead><tr><th>{tr("Ligne")}</th><th>{tr("Date")}</th><th>{tr("Type")}</th><th>{tr("Actif")}</th><th className="right">{tr("Quantité")}</th><th className="right">{tr("Montant")}</th><th>{tr("Remarques")}</th></tr></thead>
                  <tbody>
                    {preview.rows.filter((r) => !r.skipped).slice(0, 300).map((r) => (
                      <tr key={r.line} style={{ opacity: r.duplicate && !includeDup ? 0.5 : 1 }}>
                        <td className="muted">{r.line}</td>
                        <td>{r.tx ? date(r.tx.timestamp) : "—"}</td>
                        <td>{r.tx ? TYPE_LABELS[r.tx.type] : "—"}</td>
                        <td>{r.tx?.asset.toUpperCase() ?? "—"}</td>
                        <td className="right">{r.tx ? qty(Dec.from(r.tx.quantity)) : "—"}</td>
                        <td className="right">{r.tx?.fiatValue ? money(Dec.from(r.tx.fiatValue), (r.tx.currency ?? currency) as typeof currency) : "—"}</td>
                        <td style={{ whiteSpace: "normal", fontSize: 13 }}>
                          {r.errors.map((e) => <div key={e} className="loss">{tr(e)}</div>)}
                          {accountOriginal && r.errors.length > 0 && <div className="muted">{String(grid[r.line - 1]?.[mapping.notes ?? -1] ?? "")}</div>}
                          {r.warnings.map((w) => <div key={w} className="staking">{tr(w)}</div>)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="btn-row" style={{ justifyContent: "space-between", marginTop: 16 }}>
                <label className="btn-row muted">{preview.stats.duplicates > 0 && <><input type="checkbox" checked={includeDup} onChange={(e) => setIncludeDup(e.target.checked)} />{tr(" Importer aussi les doublons")}</>}</label>
                <span className="btn-row">
                  <button className="btn" onClick={() => setFile(null)}>{tr("Annuler")}</button>
                  <button className="btn btn-primary" disabled={busy || preview.stats.valid + (includeDup ? preview.stats.duplicates : 0) === 0} onClick={commit}>
                    {busy ? tr("Import en cours…") : tr("Importer {0} transactions", preview.stats.valid + (includeDup ? preview.stats.duplicates : 0))}
                  </button>
                </span>
              </div>
            </section>
          )}
          {!preview && <div className="notice" style={{ marginTop: 16 }}>{tr("Associe au moins la colonne Date pour voir l'aperçu.")}</div>}
          </>)}
        </>
      )}

    </div>
  );
}

/** Export CSV de l'interface dYdX, reconnu à ses en-têtes. */
/**
 * Après l'import d'un relevé : le compte est-il toujours ouvert ? Ouvert → ses avoirs comptent dans la
 * valeur (« compte actif ») ; clôturé → il garde son historique, sans avoirs. Question posée tant que le
 * compte n'est ni actif ni marqué clôturé ; une seule ligne, deux boutons.
 */
function AccountStillOpen({ name }: { name: string }) {
  const { app, toast } = useApp();
  const acc = useData(async () => {
    const w = (await app.repos.wallets.all()).find((x) => !x.address && x.name.toLowerCase().startsWith(name.toLowerCase()));
    if (!w) return null;
    const s = await app.settings();
    return { id: w.id, active: s[`exchange_active:${w.id}`] === "1", closed: !!s[`wallet_closed:${w.id}`] };
  }, [name]);
  const a = acc.data;
  if (!a || a.active || a.closed) return null;
  return (
    <div className="notice" style={{ marginTop: 12 }}>
      <span>{tr("Ton compte {0} est-il toujours ouvert ? S'il l'est, ce qu'il contient compte dans ta valeur.", name)}</span>
      <span className="btn-row" style={{ gap: 8, marginTop: 8 }}>
        <button className="btn btn-sm btn-primary" onClick={async () => { await app.setExchangeActive(a.id, true); toast(tr("Compte actif : ses avoirs comptent dans ta valeur")); acc.reload(); }}>{tr("Oui, toujours ouvert")}</button>
        <button className="btn btn-sm" onClick={async () => { await app.setWalletClosed(a.id, new Date().toISOString().slice(0, 10)); toast(tr("Compte clôturé : son historique est gardé, il ne compte plus dans ta valeur")); acc.reload(); }}>{tr("Non, clôturé")}</button>
      </span>
    </div>
  );
}

/** Historique de trading exporté de Hyperliquid (« time, coin, dir, px, sz, ntl, fee, closedPnl »). */
function detectHyperliquidExport(header: unknown[]): boolean {
  const h = header.map((x) => String(x ?? "").replace(/^\uFEFF/, "").trim().toLowerCase());
  return h.includes("closedpnl") && h.includes("dir") && h.includes("coin");
}

function detectDydxExport(header: unknown[]): string | null {
  const h = header.map((x) => String(x ?? "").replace(/^\uFEFF/, "").trim().toLowerCase()).join("|");
  if (h === "time|market|side|amount|price|total|fee|type|liquidity") return "trades";
  if (h === "time|action|sender|recipient|amount|transaction") return "transferts";
  if (h === "time|market|side|oracle price|size|payment|rate") return "funding";
  if (h === "time|action|amount|transaction") return "vault";
  return null;
}

/**
 * Contrôle juste après un import : ce qu'un premier utilisateur ne peut pas deviner seul (période
 * couverte, trous dans l'historique, soldes comparés à la plateforme, opérations à vérifier).
 */
function ImportCheckPanel({ batchId, onClose }: { batchId: string; onClose: () => void }) {
  const { app } = useApp();
  const q = useData(() => app.importCheck(batchId), [batchId]);
  if (!q.data) return <section className="panel" style={{ marginBottom: 16 }}><Spinner />{tr(" Vérification de l'import…")}</section>;
  const warn = q.data.items.filter((i) => i.level === "warn").length;
  return (
    <section className="panel import-check" style={{ marginBottom: 16 }}>
      <h2 className="panel-title">
        <span>{warn ? tr("Vérification de l'import : {0} point(s) à regarder", warn) : tr("Vérification de l'import : tout est cohérent")}{q.data.wallet ? <small> {q.data.wallet}</small> : null}</span>
        <button className="btn btn-sm btn-ghost" onClick={onClose}>{tr("Fermer")}</button>
      </h2>
      <ul className="check-list">
        {q.data.items.map((i, k) => (
          <li key={k} className={i.level === "ok" ? "ok" : "warn"}>
            <span className="check-dot" aria-hidden="true">{i.level === "ok" ? "✓" : "!"}</span>
            <div><strong>{tr(i.title)}</strong><p className="muted">{tr(i.detail)}</p></div>
          </li>
        ))}
      </ul>
      <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>{tr("Ce contrôle se refait à chaque import : importe un fichier plus ancien ou complémentaire, les points orange se mettent à jour.")}</p>
    </section>
  );
}

/** Le bon fichier à télécharger, plateforme par plateforme (les menus changent parfois de nom). */
/** Valeur totale des achats et ventes lus : une valeur absurde (« millionnaire ») saute aux yeux avant l'import. */
function PreviewTotals({ preview, currency }: { preview: ImportPreview; currency: string }) {
  let bought = Dec.ZERO, sold = Dec.ZERO;
  for (const r of preview.rows) if (r.tx && !r.duplicate && r.tx.fiatValue) {
    if (r.tx.type === "BUY") bought = bought.add(r.tx.fiatValue); else if (r.tx.type === "SELL") sold = sold.add(r.tx.fiatValue);
  }
  const huge = preview.rows.filter((r) => r.warnings.some((w) => w.startsWith("Montant très élevé"))).length;
  if (bought.isZero() && sold.isZero()) return null;
  return (
    <p className={huge ? "gap-dup-note" : "muted"} style={{ fontSize: 13, marginTop: 0 }}>
      {tr("Ce fichier représente {0} d'achats et {1} de ventes.", formatUnit(bought.toNumber(), currency), formatUnit(sold.toNumber(), currency))}{" "}
      {huge ? <strong>{tr("{0} ligne(s) au montant très élevé : vérifie-les (avertissements ci-dessous) avant d'importer.", huge)}</strong> : tr("Si ça ne ressemble pas à ce que tu as réellement investi, ne l'importe pas tel quel.")}
    </p>
  );
}

/** Bandeau « virements en euros » : enregistrer le tableau comme « Mes versements » (sans rien ajouter au portefeuille). */
function SaveAsContributions({ grid, mapping }: { grid: unknown[][]; mapping: ColumnMapping }) {
  const { app, toast } = useApp();
  const rows = gridToContributions(grid as never, mapping);
  const [done, setDone] = useState(false);
  if (!rows.length) return null;
  const total = rows.reduce((a, r) => a.add(r.amount), Dec.ZERO);
  return (
    <div className="btn-row" style={{ marginTop: 8 }}>
      {([false, true] as const).map((full) => <button key={String(full)} className={"btn btn-sm" + (full ? "" : " btn-primary")} disabled={done} onClick={async () => {
        const prev = await app.contributions();
        const key = (c: { date: string; amount: Dec | string }) => `${c.date}|${Dec.from(String(c.amount)).toString()}`;
        const known = new Set(prev.map(key));
        const fresh = rows.filter((r) => !known.has(key(r)));
        await app.setContributions([...prev, ...fresh]);
        await app.setSetting("contribution_base", full ? "replace" : "add");
        setDone(true);
        toast(tr("{0} versement(s) enregistré(s) dans « Mes versements » (tableau de bord → Tu as versé)", fresh.length));
      }}>{done ? tr("Enregistré ✓") : full ? tr("C'est ma liste complète : remplacer mes achats") : tr("Enregistrer comme mes versements ({0} · {1})", rows.length, money(total, "EUR"))}</button>)}
      <span className="faint" style={{ fontSize: 12 }}>{tr("Par défaut, ils s'ajoutent à « Tu as versé ». Si ces virements ont payé tes achats déjà suivis, choisis la liste complète : sinon ils seraient comptés deux fois. Tes tokens ne changent pas.")}</span>
    </div>
  );
}

/** Fichier sans aucune crypto (virements banque → exchange en euros, tableau fait à la main…) ? */
function fiatOnlyFile(grid: unknown[][], mapping: ColumnMapping, valid: number): boolean {
  if (valid > 0 || grid.length < 2) return false;
  const cells = grid.slice(0, 200).flat().map((c) => String(c ?? "").trim());
  const fiatWord = cells.some((c) => /^(eur|€|euros?)$/i.test(c)) || cells.some((c) => /virement|banque|bank|sepa|iban/i.test(c));
  const a = mapping.asset;
  const assetsFiat = a === undefined || grid.slice(1).every((r) => { const v = String(r[a] ?? "").trim(); return !v || /^(eur|usd|chf|gbp|€|\$|euros?)$/i.test(v); });
  return fiatWord && assetsFiat;
}

const PLATFORM_HELP: { name: string; steps: string[]; note?: string }[] = [
  { name: "Binance", steps: ["Ordinateur : Portefeuille → Historique des transactions → « Générer un relevé de compte » (Account statement).", "Période : depuis l'ouverture du compte (Binance limite à un an par fichier : fais-en plusieurs, Orbit les assemble).", "Format CSV ou Excel, toutes les cryptos."], note: "Compte clôturé : le relevé PDF envoyé par Binance fonctionne aussi." },
  { name: "Kraken", steps: ["Documents → Exporter → « Ledgers » (pas « Trades » : le Ledgers contient tout).", "Toutes les dates, tous les actifs, format CSV.", "Orbit reconnaît le nouveau format (16 colonnes) comme l'ancien, et vérifie les soldes tout seul."] },
  { name: "Coinbase", steps: ["Profil → Relevés (Statements) → « Générer » un historique des transactions.", "Toutes les dates, tous les actifs, format CSV."] },
  { name: "SwissBorg", steps: ["Profil → Relevé de compte (Account statement).", "Période complète depuis l'ouverture, format Excel."] },
  { name: "Bybit / Bitget / OKX", steps: ["Actifs (Assets) → Historique / Relevés → export de l'historique des transactions ou des fonds.", "Période complète, format CSV ou Excel ; plusieurs fichiers si la plateforme limite la durée."], note: "Compte clôturé : importe les relevés PDF (Orbit lit leurs tableaux) ; vérifie bien l'aperçu." },
  { name: "CoinMarketCap (portfolio)", steps: ["Sur ordinateur : Portfolio → ton portfolio → onglet Transactions → Export (CSV).", "Les prix en dollars et le fuseau horaire du fichier sont convertis automatiquement."], note: "Attention aux doublons : une opération déjà présente dans un relevé d'exchange importé (Kraken, Binance…) ne doit pas être importée une seconde fois depuis CoinMarketCap. Orbit te signale après l'import les opérations qui ressemblent à un autre import." },
  { name: "Ledger Live", steps: ["Comptes → ⋯ → « Exporter l'historique des opérations » (CSV).", "Pour Bitcoin, ajoute plutôt la clé publique du compte (xpub) dans Wallets : Orbit lit tout seul."] },
  { name: "Mon fichier perso (Excel, tableau fait à la main)", steps: ["Une ligne par opération, avec au moins : date, token, quantité, et le sens (achat, vente, dépôt, retrait…). Le prix ou le montant en euros rend le calcul exact.", "Orbit devine les colonnes et retient ton format pour la prochaine fois ; vérifie l'aperçu avant d'importer."], note: "Virements banque → exchange (euros seulement) : ce ne sont pas des cryptos, ils ne s'importent pas — Orbit compte l'argent investi d'après tes achats. Ton tableau sert de contrôle : son total doit être proche de « Tu as versé » sur le tableau de bord (« Détail par source »). Si Orbit affiche nettement moins, il manque des achats : un relevé d'exchange à importer." },
  { name: "Autre plateforme", steps: ["Cherche « Historique », « Relevé », « Export » ou « Statement » dans le profil ou la page des actifs.", "Prends la période complète depuis l'ouverture et tous les actifs ; CSV, Excel ou PDF.", "Orbit devine les colonnes ; vérifie l'aperçu avant d'importer."] },
];

function PlatformHelp() {
  const [open, setOpen] = useState<string | null>(null);
  const p = PLATFORM_HELP.find((x) => x.name === open);
  return (
    <div className="platform-help">
      <label className="field" style={{ maxWidth: 420 }}>
        <span>{tr("Quelle plateforme ? Je te dis quel fichier télécharger")}</span>
        <select className="input" value={open ?? ""} onChange={(e) => setOpen(e.target.value || null)}>
          <option value="">{tr("— choisis ta plateforme —")}</option>
          {PLATFORM_HELP.map((x) => <option key={x.name} value={x.name}>{tr(x.name)}</option>)}
        </select>
      </label>
      {p && (
        <div className="platform-steps">
          <ol>{p.steps.map((s, k) => <li key={k}>{tr(s)}</li>)}</ol>
          {p.note && <p className="muted" style={{ fontSize: 13 }}>{tr(p.note)}</p>}
          <p className="faint" style={{ fontSize: 12 }}>{tr("Les menus des plateformes changent parfois de nom : cherche « relevé », « historique » ou « export ». Après l'import, Orbit vérifie la période, les trous et les soldes.")}</p>
        </div>
      )}
    </div>
  );
}
