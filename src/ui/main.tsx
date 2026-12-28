import { recordError } from "../services/errors";
import { startMobileTables } from "./mobile-tables";
import { startPrivateAddresses } from "./private-addr";
import { orRecord } from "../services/errors";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { AppProvider } from "./context";
import { App } from "./App";
import { PortfolioApp } from "../services/app";
import { createDemoApp } from "../services/demo";
import { noteBuild } from "./backup-guard";
import { tr, locale } from "./i18n";
import { applyBootTheme } from "./theme";
import { letScreenBreathe } from "./breathe";
import { AppLock } from "./app-lock";
import { knownServerLimits } from "../blockchain/cosmos/connector";

knownServerLimits(); // limites de serveurs déjà connues : pas de demande refusée au lancement

// dernier thème connu (sombre, clair ou image perso) appliqué avant tout le reste
applyBootTheme();

/**
 * Démarrage :
 *  - dans Tauri (Windows, Android) : stockage du navigateur intégré (comme la version
 *    HTML) + client HTTP natif (pas de restrictions CORS sur les nœuds) ;
 *  - dans un navigateur (`npm run dev`) ou avec `?demo` : mode démo.
 */
async function boot() {
  const isTauri = "__TAURI_INTERNALS__" in window;
  const wantDemo = new URLSearchParams(location.search).has("demo");
  let app: PortfolioApp;
  let demo = false;
  if (isTauri && !wantDemo) {
    // Application Windows : MÊME stockage que la version HTML (base du navigateur intégré,
    // dans le dossier de l'application) → sauvegarde, restauration, glisser-déposer et guide
    // identiques ; seul le réseau passe par le client natif (aucun blocage CORS).
    const [{ openBrowserRepositories }, { SEED_ASSETS }, http] = await Promise.all([
      import("../database/browser-store"),
      import("../database/seed-assets"),
      import("@tauri-apps/plugin-http"),
    ]);
    const { repos, flush } = await openBrowserRepositories(SEED_ASSETS);
    void navigator.storage?.persist?.().catch(orRecord("main.tsx:tauri", false));
    noteBuild(null);
    app = new PortfolioApp({
      repos,
      fetchFn: (url, init) => http.fetch(url, init),
      coingeckoApiKey: import.meta.env.VITE_COINGECKO_API_KEY || undefined,
      log: (m) => console.info("[orbit]", m),
      breathe: letScreenBreathe,
    });
    (window as unknown as { __portfoliox?: unknown }).__portfoliox = { repos, app, flush };
    // Le test de démarrage vérifie la présence de l’interface, sans journaliser son contenu.
    setTimeout(() => {
      if (document.querySelector("#root")?.textContent?.trim()) console.info("[orbit] écran Orbit prêt");
    }, 10000);
  } else if (wantDemo || import.meta.env.VITE_DEMO === "1") {
    app = await createDemoApp();
    demo = true;
  } else {
    // Version sans installation : données dans le navigateur de ce PC
    const [{ openBrowserRepositories }, { SEED_ASSETS }] = await Promise.all([import("../database/browser-store"), import("../database/seed-assets")]);
    const { repos, flush } = await openBrowserRepositories(SEED_ASSETS);
    // Le navigateur ne doit jamais effacer les données d'Orbit de lui-même (manque de place…)
    void navigator.storage?.persist?.().catch(orRecord("main.tsx:39", false));
    // Fichier « Orbit + mes données » : charger les données qu'il embarque
    const embedded = document.getElementById("orbit-data")?.textContent?.trim();
    // juste après une remise à zéro : ne pas recharger les données embarquées
    let embeddedInfo: { savedAt?: string } | null = null;
    if (embedded) {
      try {
        const bin = atob(embedded);
        embeddedInfo = { savedAt: (JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as { savedAt?: string }).savedAt };
      } catch { embeddedInfo = {}; }
    }
    noteBuild(embeddedInfo);
    const skip = (() => { try { const v = sessionStorage.getItem("orbit-skip-embedded") === "1"; sessionStorage.removeItem("orbit-skip-embedded"); return v; } catch { return false; } })();
    if (embedded && !skip) {
      try {
        const bin = atob(embedded);
        const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
        const savedAt = (JSON.parse(json) as { savedAt?: string }).savedAt ?? "inconnue";
        const seen = `embedded_seen:${savedAt}`;
        if (!(await repos.settings.all())[seen]) {
          const empty = !(await repos.wallets.all()).length && !(await repos.transactions.all()).length;
          const when = savedAt === "inconnue" ? "" : ` du ${new Date(savedAt).toLocaleString(locale())}`;
          if (empty || confirm(tr("Ce fichier contient tes données Orbit{0}.\n\nLes charger dans ce navigateur ? Elles remplacent les données actuelles de ce navigateur.\n(Annuler : garder les données actuelles.)", when))) {
            const { importBackup } = await import("../database/browser-store");
            const { restoreSettings, rememberRestore } = await import("./backup-guard");
            rememberRestore(await (await import("./keepalive")).keepAwakeDuring(tr("Orbit restaure"), tr("Restauration de tes données en cours…"), () => importBackup(repos, json, restoreSettings("sauvegarde ouverte directement"))));
          }
          await repos.settings.set(seen, "1");
        }
      } catch (e) {
        recordError("main.tsx : données embarquées illisibles", e);
      }
    }
    app = new PortfolioApp({ repos, fetchFn: (url, init) => fetch(url, init), coingeckoApiKey: import.meta.env.VITE_COINGECKO_API_KEY || undefined, breathe: letScreenBreathe });
    (window as unknown as { __portfoliox?: unknown }).__portfoliox = { repos, app, flush };
  }
  // application Android : marges pour la barre d'état et la barre de gestes (affichage bord à bord)
  if ("__TAURI_INTERNALS__" in window && /Android/i.test(navigator.userAgent)) {
    document.documentElement.classList.add("app-android");
    // synchro qui continue quand tu passes sur une autre appli (service de premier plan)
    if (!demo) void import("./keepalive").then((m) => { void m.clearStaleService(); m.watchSyncInBackground(app); }).catch((e) => recordError("main.tsx : synchro en arrière-plan", e));
  }
  createRoot(document.getElementById("root")!).render(
    <AppProvider app={app} demo={demo}>{(toasts, closeToast) => <><App toasts={toasts} closeToast={closeToast} /><AppLock /></>}</AppProvider>,
  );
  // application Windows : sauvegarde automatique (fermeture, une fois par jour) si elle est réglée
  startMobileTables();
  startPrivateAddresses();
  if (!demo) void import("./auto-backup").then((m) => m.startAutoBackup(app)).catch((e) => recordError("main.tsx : sauvegarde automatique", e));
}

boot().catch((e) => {
  document.getElementById("root")!.innerHTML = tr("<div style=\"padding:40px;font-family:system-ui;color:#f27d7d\">Erreur au démarrage : {0}</div>", String(e?.message ?? e));
});

// Mouchard de gels : chaque blocage de la page (> 50 ms) est compté, avec l'étape de
// synchro en cours ; résumé dans « Copier le diagnostic ».
try {
  const perf = { count: 0, total: 0, max: 0, slow: [] as { at: string; ms: number; during: string }[] };
  (globalThis as { __orbitPerf?: typeof perf }).__orbitPerf = perf;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      perf.count++; perf.total += e.duration; perf.max = Math.max(perf.max, e.duration);
      if (e.duration > 300) {
        const app = (window as unknown as { __portfoliox?: { app?: { progress?: { running?: boolean; wallets?: { name: string; status: string; step: string }[] } } } }).__portfoliox?.app;
        const w = app?.progress?.running ? app.progress.wallets?.find((x) => x.status === "running") : undefined;
        perf.slow.push({ at: new Date().toISOString().slice(11, 19), ms: Math.round(e.duration), during: w ? `synchro ${w.name} : ${w.step}` : location.hash.replace("#/", "") || "dashboard" });
        perf.slow.sort((a, b) => b.ms - a.ms).splice(5);
      }
    }
  }).observe({ type: "longtask", buffered: true });
} catch { /* navigateur sans mesure des gels */ }
