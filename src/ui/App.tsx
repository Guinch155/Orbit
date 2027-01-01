import { syncSummary } from "./sync-summary";
import { useSyncing } from "./sync-state";
import { startWindowFit } from "./window-fit";
import { UpdateDialog, useUpdateChecker } from "./update-ui";
import { KeyDialog } from "./free-key";
import { getFetch } from "./update-check";
import { refreshWorkshop } from "../services/platform-update";
import { lockNow, useLockConfig } from "./app-lock";
import { PriceDot } from "./price-dot";
import { useSwipeDrawer, afterHistorySettles } from "./swipe-drawer";
import { WelcomeModal } from "./welcome";
import { usePullToRefresh } from "./pull-refresh";
import { orRecord } from "../services/errors";
import { Notepad, openNotepad } from "./notepad";
import { BackupBanner, DropVeil, RestoredBanner, useDropRestore, versionLabel, versionNumber, ORBIT_VERSION } from "./backup-guard";
import { NotificationBell } from "./alerts";
import { Guide, GuideBanner, GuideFooterGlobal, GUIDE_ALLOWED, guidePage } from "./pages/Guide";
import { Methode } from "./pages/Methode";
import { Liens } from "./pages/Liens";
import { Atelier } from "./pages/Atelier";
import { Fragment, useEffect, useRef, useState } from "react";
import { useApp, useData, useProgress, type Toast } from "./context";
import { SyncBar } from "./sync-progress";
import { Icon, setTokenInfo, Spinner, ProgressBar } from "./components";
import { setDisplayRates } from "./format";
import { Wordmark, APP_NAME, LOGO_DATA_URI, WALLPAPER_DATA_URI, WALLPAPER_LIGHT_DATA_URI } from "./brand";
import { relative, isPrivate, setPrivate } from "./format";
import { Home } from "./pages/Home";
import { AssetPage } from "./pages/Portfolio";
import { SheetAssetPage } from "./sheet-asset";
import { Transactions } from "./pages/Transactions";
import { Wallets } from "./pages/Wallets";
import { Taxes } from "./pages/Taxes";
import { Import } from "./pages/Import";
import { Settings } from "./pages/Settings";
import { BusyVeil } from "./busy";
import { Collection } from "./pages/Collection";
import { TipLink } from "./tip";
import { tr, lang, onLangChange, applyLang } from "./i18n";

/** Du plus utile au moins utile ; la configuration (wallets, imports, réglages) à part, en bas. */
const NAV = [
  ["dashboard", "Tableau de bord", "dashboard"],
  ["nft", "Collection", "nft"],
  ["transactions", "Transactions", "transactions"],
  ["taxes", "Fiscalité", "taxes"],
  ["wallets", "Wallets", "wallets"],
  ["settings", "Réglages", "settings"],
  ["liens", tr("Liens utiles"), "assets"],
  ["methode", tr("Comment ça marche"), "performance"],
  ["atelier", "Atelier", "bulb"],
] as const;
const FIRST_SETUP_ITEM = "wallets";

export function App({ toasts, closeToast }: { toasts: Toast[]; closeToast?: (id: number) => void }) {
  const { app, route, navigate, demo, toast } = useApp();
  const dropping = useDropRestore(toast);
  useUpdateChecker();
  const [priv, setPriv] = useState(isPrivate());
  // mode discret changé ailleurs (Réglages) : redessin immédiat, sans rechargement
  useEffect(() => { const on = () => setPriv(isPrivate()); window.addEventListener("orbit:private", on); return () => window.removeEventListener("orbit:private", on); }, []);
  const wallets = useData(() => app.repos.wallets.all());
  const settings = useData(() => app.settings());
  // langue : « auto » (celle de l'appareil) ou choisie dans Réglages ; changée → tout se redessine
  const [langNow, setLangNow] = useState(lang());
  useEffect(() => onLangChange(() => setLangNow(lang())), []);
  useEffect(() => { if (settings.data) applyLang(settings.data.lang); }, [settings.data]);
  // Noms simplifiés + logos officiels, partagés par toutes les pages
  useData(async () => { const t = await app.tokenInfo(); setTokenInfo(t); return t; });
  // Taux € → $ / ₿ pour l'unité d'affichage, recalculés à chaque changement de prix
  useData(async () => { const r = await app.displayRates(); setDisplayRates(r); return r; });
  // La racine ne suit QUE le début et la fin d'une synchro : chaque étape de progression
  // redessinait sinon toute la page (Dashboard compris), jusqu'à plusieurs fois par seconde
  const syncing = useSyncing();
  const lastSync = (wallets.data ?? []).map((w) => w.lastSync).filter(Boolean).sort().pop() ?? null;

  async function syncNow() {
    if (demo) return toast(tr("Mode démo : la synchronisation réseau est désactivée."));
    if (app.isSyncing()) return; // état réel, jamais une valeur figée
    try {
      const res = await app.syncAll(undefined, undefined, undefined, { origin: "manual" });
      const failed = syncSummary(res);
      if (failed === null) return;
      if (failed) toast(failed, true, false);
      else toast(tr("Synchronisation terminée ({0}/{1})", res.length, res.length));
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  // AUCUNE synchro automatique, jamais : seulement quand tu le demandes (bouton, geste).

  // Prix en continu (les prix ne sont pas une synchro des wallets)
  useEffect(() => {
    // Prix en continu : vérification toutes les 15 s, actualisation selon l'intervalle réglé
    const t3 = setInterval(() => { if (document.visibilityState === "visible") void app.refreshPricesIfDue(); }, 15000);
    const onVisible = () => document.visibilityState === "visible" && void app.refreshPricesIfDue();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {

      clearInterval(t3);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [demo]);

  // Snapshot quotidien à l'ouverture
  // Changement de page : les prix seulement (jamais de synchro : elle se lance à
  // l'ouverture d'Orbit, puis à la main)
  useEffect(() => {
    if (demo) return;
    void app.refreshPricesIfDue().catch(orRecord("App.tsx:104", false));
  }, [route[0], demo]);

  // Identité : titre, icône d'onglet et fond d'écran
  useEffect(() => {
    document.title = APP_NAME;
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) { link = document.createElement("link"); link.rel = "icon"; document.head.appendChild(link); }
    link.href = LOGO_DATA_URI;
    document.documentElement.style.setProperty("--wallpaper", `url("${WALLPAPER_DATA_URI}")`);
    document.documentElement.style.setProperty("--wallpaper-light", `url("${WALLPAPER_LIGHT_DATA_URI}")`);
  }, []);

  // nouveau token apparu (import, saisie, synchro) : reconnu (nom, logo, cours) sans attendre
  // le prochain démarrage ; quelques secondes après la dernière modification
  const { version } = useApp();
  useEffect(() => {
    const t = setTimeout(() => { void app.ensurePriceIds().catch(orRecord("App.tsx:ensurePriceIds", 0)); }, 3000);
    return () => clearTimeout(t);
  }, [version, app]);

  // PC : fenêtre agrandie plus grande que l'écran (définition changée par un jeu…) → remise à la bonne taille
  useEffect(() => startWindowFit(), []);
  useEffect(() => {
    void app.repairOpeningCutoff().catch(orRecord("App.tsx:117", 0));
    void app.ensurePriceIds().catch(orRecord("App.tsx:118", 0));
    void app.retireDeadChains().catch(orRecord("App.tsx:119", 0));
    // Tâches de démarrage (dont les mises à niveau « une seule fois ») : l'une APRÈS
    // l'autre, après l'affichage, en laissant respirer l'écran entre chacune — après la
    // restauration d'une ancienne sauvegarde, elles sont toutes dues en même temps.
    void (async () => {
      const pause = () => new Promise((r) => setTimeout(r, 120));
      await new Promise((r) => setTimeout(r, 800));
      const tasks: (() => Promise<unknown>)[] = [
        () => app.fixKnownDecimals(),
        () => app.applyCostCarryoverDefault(),
        () => app.applyManualSyncDefault(),
        () => app.refreshNodeRankingsOnce(),
        () => app.deepHistoryOnce(),
        () => app.archiveOutageRecheckOnce(),
        () => app.solanaHistoryOnce(),
        () => app.solanaHoleOnce(),
        () => app.thinPricesDaily(),
        () => app.sharedTxRepairOnce(),
        () => app.reimportLedgerOnce(),
        () => app.mergeLedgerDuplicates(),
        () => app.recordSnapshot(),
        () => app.autoClassify(), // anciennes transactions « à vérifier »
        () => app.valueMissing(),
        async () => { if (!demo && (await app.holdsMoonkitt())) await refreshWorkshop(app, await getFetch()); }, // un vote ouvert le concerne
      ];
      for (const t of tasks) { await t().catch(orRecord("App.tsx:137", undefined)); await pause(); }
    })();
    // tant que des rewards restent sans prix, nouvel essai toutes les 10 minutes
    const revalue = setInterval(() => { if (document.visibilityState === "visible") void app.valueMissing().catch(orRecord("App.tsx:140", 0)); }, 30 * 60000);
    // Orbit vide (premier lancement ou remise à zéro) : le guide de démarrage s'ouvre
    void (async () => {
      const [ws, txs, st] = await Promise.all([app.repos.wallets.all(), app.repos.transactions.all(), app.settings()]);
      if (!ws.length && !txs.length && st.onboarding_done !== "1" && st.onboarding_active !== "1") {
        await app.setSetting("onboarding_active", "1");
        await app.setSetting("onboarding_step", "0");
        // le guide s'ouvre seulement depuis l'accueil : une page choisie n'est jamais remplacée
        const here = location.hash.replace(/^#\/?/, "").split("/")[0];
        if (!here || here === "dashboard") navigate("guide");
      }
    })().catch(orRecord("App.tsx:151", undefined));
    return () => clearInterval(revalue);
  }, [app]);

  const [page, arg] = route;
  let content;
  switch (page) {
    case "asset": content = route[2] ? <SheetAssetPage key={arg + "/" + route[2]} id={arg ?? ""} sheetId={route[2]} /> : <AssetPage id={arg ?? ""} />; break;
    case "transactions": content = <Transactions reviewOnly={arg === "review"} />; break;
    case "wallets": content = <Wallets diagnostic={arg === "diagnostic"} focus={arg === "w" ? route[2] : undefined} focusAsset={arg === "w" ? route[3] : undefined} addAddress={arg === "add" ? route[2] : undefined} />; break;
    case "taxes": content = <Taxes settings={settings.data} />; break;
    case "import": content = <Import />; break;
    case "settings": content = <Settings focus={arg} />; break;
    case "guide": content = <Guide />; break;
    case "methode": content = <Methode />; break;
    case "liens": content = <Liens />; break;
    case "atelier": content = <Atelier />; break;
    case "nft": content = <Collection />; break;
    // Portfolio et Performance font partie de l'accueil (anciens liens : même page)
    default: content = <Home focus={page === "portfolio" ? "tokens" : page === "performance" ? "rewards" : arg} />;
  }
  const current = page === "asset" || page === "portfolio" || page === "performance" ? "dashboard" : page ?? "dashboard";
  // Importer fait partie de Transactions (bouton « Importer un relevé ») : même entrée de menu
  const navCurrent = current === "import" ? "transactions" : current;
  // Guide en cours : seules la page du guide et celle utile à l'étape sont accessibles
  const guideOn = settings.data?.onboarding_active === "1" && settings.data?.onboarding_done !== "1";
  const guideStep = Number(settings.data?.onboarding_step || "0");
  const allowedNow = guideOn ? new Set(["guide", ...(GUIDE_ALLOWED[guideStep] ?? [])]) : null;
  const locked = (id: string) => !!allowedNow && !allowedNow.has(id);
  // l'étape ouvre elle-même sa page ; toute autre page est refusée pendant le guide
  useEffect(() => {
    if (guideOn) navigate(guidePage(guideStep));
  }, [guideOn, guideStep]);
  // guide terminé (ou quitté) : on arrive sur le Dashboard, une fois les réglages relus
  // (naviguer avant renverrait vers la page de l'étape, le verrou étant encore actif)
  const wasGuideOn = useRef(false);
  useEffect(() => {
    if (wasGuideOn.current && !guideOn && settings.data) navigate("dashboard");
    if (settings.data) wasGuideOn.current = guideOn;
  }, [guideOn, settings.data]);
  useEffect(() => {
    if (allowedNow && !allowedNow.has(current)) navigate(guidePage(guideStep));
  }, [guideOn, guideStep, current]);
  // téléphone : menu latéral (toutes les pages), ouvert par ☰ ou en glissant vers la droite (il suit le doigt).
  // Son état vit dans DrawerHost, PAS ici : l'ouvrir ne redessine que le menu, jamais la page en cours
  // (redessiner tout Orbit à chaque appui sur ☰ causait un petit temps mort sur téléphone)
  // téléphone : tirer la page vers le bas = synchroniser (en plus du bouton)
  usePullToRefresh(() => { if (app.isSyncing()) toast(tr("Synchronisation déjà en cours")); else void syncNow(); }, false);

  return (
    <div className="shell" key={langNow}>
      <BusyVeil />
      {!demo && <WelcomeModal />}
      <nav className="sidebar" aria-label={tr("Navigation principale")}>
        <MobileSyncBar onStop={() => { app.stopSync(); toast(tr("Synchronisation arrêtée")); }} />
        <MenuButton />
        <div className="brand"><Wordmark height={56} /><span className="sr-only">{APP_NAME}</span>{ORBIT_VERSION && <span className="brand-version" title={tr("Version {0}", versionLabel())}>{versionNumber()}</span>}</div>
        {NAV.map(([id, label, icon]) => (
          <Fragment key={id}>
          {id === FIRST_SETUP_ITEM && <div className="nav-sep" role="separator" aria-label={tr("Configuration")}><span>{tr("Configuration")}</span></div>}
          <button className={"nav-item" + (locked(id) ? " locked" : "")} data-nav={id} aria-current={navCurrent === id ? "page" : undefined} aria-disabled={locked(id) || undefined} title={locked(id) ? tr("Termine d'abord le guide de démarrage") : undefined} onClick={() => { if (!locked(id)) navigate(id); }}>
            <span className="nav-orb" aria-hidden="true"><Icon name={icon} size={17} /></span>
            <span className="nav-label">{tr(label)}</span>
          </button>
          </Fragment>
        ))}
        <div className="sidebar-foot">
          <PriceDot />
          <NotificationBell />
          <button className="btn btn-sm btn-ghost notepad-side" onClick={() => openNotepad()} title={tr("Bloc-notes (Alt+N)")}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
            {tr("Bloc-notes")}
          </button>
          <button className={"btn btn-sm btn-ghost privacy-toggle" + (priv ? " on" : "")} onClick={() => { setPrivate(!priv); setPriv(!priv); }} title={priv ? tr("Afficher les montants") : tr("Masquer montants et quantités (mode discret)")} aria-pressed={priv}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{priv ? <><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" /><path d="m1 1 22 22" /></> : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>}</svg>
            {priv ? tr("Montants masqués") : tr("Mode discret")}
          </button>
          {demo && <span className="staking">{tr("Mode démo · données fictives")}</span>}
          <SidebarProgress />
          <LastSync at={lastSync} />
          {syncing
            ? <button className="btn btn-sm" onClick={() => { app.stopSync(); toast(tr("Synchronisation arrêtée")); }} title={tr("Arrêter la synchronisation en cours (rien n'est perdu : la suivante reprend où elle en était)")}>{tr("■ Arrêter la synchro")}</button>
            : <button className="btn btn-sm" onClick={() => syncNow()}><Icon name="sync" size={15} />{tr(" Synchroniser")}</button>}
          <span className="version-tag" title={tr("Version d'Orbit ouverte")}>{tr("Orbit ")}{versionLabel()} <TipLink /></span>
        </div>
      </nav>
      <main key={priv ? "p" : "v"} className={"main" + (guideOn ? " with-guide" : "")} id="main"><RestoredBanner /><BackupBanner /><GuideBanner />{content}</main>
      <DrawerHost current={navCurrent} locked={locked} syncing={syncing} onSync={() => syncNow()} onStop={() => { app.stopSync(); toast(tr("Synchronisation arrêtée")); }} />
      <DropVeil on={dropping} />
      <GuideFooterGlobal />
      <Notepad />
      <UpdateDialog />
      <KeyDialog />
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={"toast" + (t.error ? " error" : "")} onClick={() => closeToast?.(t.id)}>
            <span>{tr(t.text)}</span>{t.error && <button className="toast-x" aria-label={tr("Fermer")} onClick={(e) => { e.stopPropagation(); closeToast?.(t.id); }}>{tr("×")}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Téléphone : barre de synchro sous l'en-tête, sur TOUTES les pages — où en est la synchro
 * (n/total, wallet en cours et son étape) et bouton pour l'arrêter. Masquée sur PC (barre latérale).
 */
function MobileSyncBar({ onStop }: { onStop: () => void }) {
  const progress = useProgress();
  // la page descend exactement de la hauteur de la barre (elle ne cache jamais le haut du contenu)
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const set = () => document.documentElement.style.setProperty("--msync-h", `${Math.ceil(el.getBoundingClientRect().height) + 8}px`);
    set();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(set) : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); document.documentElement.style.removeProperty("--msync-h"); };
  }, [progress.running]);
  if (!progress.running) return null;
  const fin = progress.wallets.find((w) => w.id === "__final");
  return (
    <div className="m-sync" ref={ref}>
      <div className="m-sync-row">
        <div style={{ flex: 1, minWidth: 0 }}><SyncBar short /></div>
        {fin?.status !== "running" && <button className="btn m-sync-stop" onClick={onStop} aria-label={tr("Arrêter la synchronisation")}>{tr("■ Arrêter")}</button>}
      </div>
      <SyncOriginNote origin={progress.origin} />
    </div>
  );
}

/** Synchro que tu n'as pas lancée toi-même : dit d'où elle vient (et où la régler). */
function SyncOriginNote({ origin }: { origin?: string }) {
  const text = origin === "reread" ? tr("Relecture de l'historique ancien que tu as lancée")
    : origin === "reset" ? tr("Nouvelle lecture après la remise à zéro des imports")
    : null;
  return text ? <span className="faint" style={{ fontSize: 11 }}>{text}</span> : null;
}

/** Progression (synchro, prix historiques) : seul ce petit bloc se redessine à chaque étape. */
function SidebarProgress() {
  const progress = useProgress();
  return (
    <>
      {progress.running && <><SyncBar /><SyncOriginNote origin={progress.origin} /></>}
      {progress.valuation && (
        <div style={{ display: "grid", gap: 5 }}>
          <span className="btn-row" style={{ gap: 7 }}><Spinner />{tr(" Prix historiques ")}{Math.round((progress.valuation.done / Math.max(1, progress.valuation.total)) * 100)} %</span>
          <ProgressBar value={progress.valuation.total > 1 ? progress.valuation.done / progress.valuation.total : null} />
        </div>
      )}
    </>
  );
}

/** « Dernière synchro il y a X min » : seul ce texte se met à jour toutes les 15 s (pas toute la page). */
function LastSync({ at }: { at: string | null }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(t); }, []);
  return <span>{tr("Dernière synchro ")}{relative(at)}</span>;
}


/**
 * Téléphone (≤ 760 px) : barre d'onglets en bas, à portée de pouce. Les 4 pages du
 * quotidien + « Plus » (feuille avec le reste). Invisible sur ordinateur.
 */
/**
 * Téléphone : menu latéral avec TOUTES les pages (comme la barre du PC), ouvert par ☰ en haut
 * à gauche ou en glissant le doigt depuis le bord gauche ; se ferme en choisissant une page,
 * en touchant à côté, ou en glissant vers la gauche.
 */
const DRAWER_OPEN = "orbit:drawer-open";
const DRAWER_STATE = "orbit:drawer-state";

/** ☰ : demande l'ouverture du menu (sans toucher à l'état de l'application). */
function MenuButton() {
  const [open, setOpen] = useState(false);
  useEffect(() => { const on = (e: Event) => setOpen(!!(e as CustomEvent<boolean>).detail); window.addEventListener(DRAWER_STATE, on); return () => window.removeEventListener(DRAWER_STATE, on); }, []);
  return (
    // ouvert dès que le doigt touche (le « click » d'Android n'arrive qu'au lever du doigt) ; clic et clavier gardés
    <button className="menu-btn" onPointerDown={(e) => { if (e.pointerType === "touch") { e.preventDefault(); window.dispatchEvent(new Event(DRAWER_OPEN)); } }}
      onClick={() => window.dispatchEvent(new Event(DRAWER_OPEN))} aria-label={tr("Menu : toutes les pages")} aria-expanded={open}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
    </button>
  );
}

/** Menu latéral du téléphone avec son propre état : l'ouvrir ou le fermer ne redessine que lui. */
function DrawerHost(props: Omit<Parameters<typeof MobileDrawer>[0], "open" | "onClose" | "onVeil">) {
  const [open, setOpen] = useState(false);
  useSwipeDrawer(open, setOpen);
  // ouvert au toucher : l'appui « clic » qu'Android envoie au lever du doigt tombe sur le voile qui vient
  // d'apparaître — il ne doit pas refermer le menu
  const openedAt = useRef(0);
  useEffect(() => { const on = () => { openedAt.current = Date.now(); setOpen(true); }; window.addEventListener(DRAWER_OPEN, on); return () => window.removeEventListener(DRAWER_OPEN, on); }, []);
  const close = () => { if (Date.now() - openedAt.current > 450) setOpen(false); }; // appui sur le voile
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(DRAWER_STATE, { detail: open }));
    // menu ouvert : les animations de la page derrière s'arrêtent — APRÈS le glissement : changer la
    // classe du corps recalcule toute la page, ce qui retardait la première image du menu
    const t = setTimeout(() => document.body.classList.toggle("drawer-open", open), 280);
    return () => clearTimeout(t);
  }, [open]);
  return <MobileDrawer {...props} open={open} onClose={() => setOpen(false)} onVeil={close} />;
}

function MobileDrawer({ open, onClose, onVeil, current, locked, syncing, onSync, onStop }: { open: boolean; onClose: () => void; onVeil: () => void; current: string; locked: (id: string) => boolean; syncing: boolean; onSync: () => void; onStop: () => void }) {
  const { navigate } = useApp();
  const iconOf = (id: string, icon: string) => (id === "liens" ? "link" : id === "methode" ? "help" : icon);
  // mode discret à portée de doigt (un appui, le menu reste ouvert pour voir l'effet)
  const [priv, setPriv] = useState(isPrivate());
  useEffect(() => { const on = () => setPriv(isPrivate()); window.addEventListener("orbit:private", on); return () => window.removeEventListener("orbit:private", on); }, []);
  const lockCfg = useLockConfig();
  return (
    <>
      <div className={"drawer-veil" + (open ? " on" : "")} onClick={onVeil} aria-hidden="true" />
      <aside className={"drawer" + (open ? " on" : "")} aria-label={tr("Toutes les pages")} aria-hidden={!open}>
        <div className="drawer-head"><Wordmark height={44} /><button className="btn-icon" onClick={onClose} aria-label={tr("Fermer le menu")}><Icon name="close" size={20} /></button></div>
        {NAV.map(([id, text, icon]) => (
          <Fragment key={id}>
            {id === FIRST_SETUP_ITEM && <div className="drawer-sep">{tr("Configuration")}</div>}
            <button className={"nav-item" + (locked(id) ? " locked" : "")} data-nav={id} aria-current={current === id ? "page" : undefined} disabled={locked(id)} onClick={() => { navigate(id); onClose(); window.scrollTo({ top: 0 }); }}>
              <span className="nav-orb" aria-hidden="true"><Icon name={iconOf(id, icon)} size={17} /></span>
              <span className="nav-label">{tr(text)}</span>
            </button>
          </Fragment>
        ))}
        <button className="nav-item" onClick={() => { onClose(); afterHistorySettles(openNotepad); }}>
          <span className="nav-orb" aria-hidden="true"><Icon name="note" size={17} /></span>
          <span className="nav-label">{tr("Bloc-notes")}</span>
        </button>
        <button className={"nav-item drawer-priv" + (priv ? " on" : "")} role="switch" aria-checked={priv} onClick={() => { setPrivate(!priv); setPriv(!priv); }}>
          <span className="nav-orb" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{priv ? <><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" /><path d="M1 1l22 22" /></> : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>}</svg>
          </span>
          <span className="nav-label">{tr("Mode discret")}</span>
          <span className="switch" aria-hidden="true"><span /></span>
        </button>
        {lockCfg && (
          <button className="nav-item" onClick={() => { onClose(); lockNow(); }}>
            <span className="nav-orb" aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg></span>
            <span className="nav-label">{tr("Verrouiller")}</span>
          </button>
        )}
        {syncing
          ? <button className="btn drawer-sync" onClick={() => { onStop(); onClose(); }}>{tr("■ Arrêter la synchro")}</button>
          : <button className="btn drawer-sync" onClick={() => { onSync(); onClose(); }}><Icon name="sync" size={15} />{tr(" Synchroniser")}</button>}
        <div className="drawer-tip"><TipLink /></div>
      </aside>
    </>
  );
}
