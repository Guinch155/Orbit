import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { SyncBar } from "../sync-progress";
import { useApp, useData, useProgress } from "../context";
import { money } from "../format";
import { Spinner } from "../components";
import { DustToggle } from "../dust";
import { browserRepos } from "../backup";
import { RestoreButton } from "../restore-button";
import { tr } from "../i18n";

/**
 * GUIDE DE DÉMARRAGE — dans l'ordre qui donne les chiffres les plus justes :
 * sauvegarde éventuelle → adresses → relevés → historique ancien → synchro →
 * vérification → réglages → sauvegarde → tour des pages.
 * L'étape est mémorisée ; un bandeau sur toutes les pages permet d'aller faire
 * l'action sur la vraie page puis de revenir.
 */
export const GUIDE_STEPS = [
  tr("Bienvenue"),
  tr("Tes adresses"),
  tr("Tes relevés de plateformes"),
  tr("Ton historique ancien"),
  tr("Synchronisation"),
  tr("Vérification"),
  tr("Réglages utiles"),
  tr("Sauvegarde"),
  tr("Les pages d'Orbit"),
] as const;

/** Pages accessibles pendant chaque étape (en plus du guide lui-même). */
export const GUIDE_ALLOWED: Record<number, string[]> = { 1: ["wallets"], 2: ["import"], 3: ["import"], 5: ["wallets", "transactions"] };

/**
 * Tâche de chaque étape : « Étape suivante » ne s'active que lorsqu'elle est faite (ou que
 * l'utilisateur a coché « plus tard » pour une étape facultative). `null` : rien à faire.
 */
/** Page affichée à chaque étape : la page réelle où faire la tâche, sinon la page du guide. */
export function guidePage(step: number): string {
  return GUIDE_ALLOWED[step]?.[0] ?? "guide";
}

export interface GuideCheck { done: boolean; todo: string; later?: string }
export async function guideCheck(app: ReturnType<typeof useApp>["app"], step: number): Promise<GuideCheck | null> {
  const s = await app.settings();
  const later = (k: string) => s[`guide_later:${k}`] === "1";
  const wallets = await app.repos.wallets.all();
  switch (step) {
    case 1: return { done: wallets.length > 0, todo: tr("Ajoute au moins une adresse (ou un compte d'exchange) dans Wallets.") };
    case 2: return { done: (await app.repos.imports.all()).some((b) => !b.undone_at) || later("imports"), todo: tr("Importe un relevé de plateforme."), later: "imports" };
    case 3: return { done: later("history") || (await app.repos.imports.all()).length > 1, todo: tr("Importe un export d'historique, ou indique que tu le feras plus tard."), later: "history" };
    case 4: return { done: !wallets.some((w) => w.address) || wallets.some((w) => w.address && w.lastSync), todo: tr("Lance la synchronisation et attends la fin.") };
    case 5: return { done: later("checked"), todo: tr("Vérifie les trois points ci-dessus, puis coche « C'est vérifié »."), later: "checked" };
    case 7: return { done: !!s.last_backup_at || later("backup"), todo: tr("Télécharge ta sauvegarde."), later: "backup" };
    default: return null;
  }
}

export async function startGuide(app: ReturnType<typeof useApp>["app"], step = 0) {
  await app.setSetting("onboarding_done", "");
  await app.setSetting("onboarding_active", "1");
  await app.setSetting("onboarding_step", String(step));
}

export function Guide() {
  const { app, navigate } = useApp();
  const st = useData(() => app.settings());
  if (!st.data) return null;
  const step = Math.min(GUIDE_STEPS.length - 1, Math.max(0, Number(st.data.onboarding_step || "0")));
  const go = async (n: number) => {
    await app.setSetting("onboarding_active", "1");
    await app.setSetting("onboarding_step", String(n));
    document.getElementById("main")?.scrollTo({ top: 0 });
  };
  const finish = async () => {
    await app.setSetting("onboarding_active", "");
    await app.setSetting("onboarding_done", "1");
    navigate("dashboard");
  };
  void finish;
  return (
    <div className="page guide">
      <div className="page-head">
        <div>
          <h1 className="page-title">{tr("Guide de démarrage")}</h1>
          <p className="page-sub">{tr("Étape ")}{step + 1}{tr(" sur ")}{GUIDE_STEPS.length} · {GUIDE_STEPS[step]}</p>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => { if (confirm(tr("Quitter le guide ? Orbit sera libre, mais certaines étapes ne sont peut-être pas faites. Tu pourras le relancer depuis Réglages."))) void finish(); }}>{tr("Quitter le guide")}</button>
      </div>
      <ol className="guide-steps" aria-label={tr("Étapes")}>
        {GUIDE_STEPS.map((s, i) => (
          <li key={s} className={i === step ? "on" : i < step ? "done" : ""}>
            <button disabled={i > step} onClick={() => i <= step && void go(i)} title={i > step ? tr("Termine d'abord l'étape en cours") : undefined}>{i + 1}<span>{tr(s)}</span></button>
          </li>
        ))}
      </ol>
      <section className="panel guide-body">
        <StepContent step={step} go={go} />
      </section>
    </div>
  );
}

function Tip({ children }: { children: ReactNode }) {
  return <p className="guide-tip">{children}</p>;
}

function StepContent({ step, go }: { step: number; go: (n: number) => Promise<void> }) {
  const { app, navigate, toast, currency } = useApp();
  const wallets = useData(() => app.repos.wallets.all());
  const imports = useData(() => app.repos.imports.all());
  const dash = useData(() => app.dashboard());
  const progress = useProgress();
  const [busy, setBusy] = useState(false);
  const withAddr = (wallets.data ?? []).filter((w) => w.address);

  switch (step) {
    case 0:
      return (
        <>
          <h2>{tr("Bienvenue dans Orbit")}</h2>
          <p>{tr("Orbit suit tes cryptos en lisant tes ")}<strong>{tr("adresses publiques")}</strong>{tr(" (jamais de clé privée ni de phrase de récupération) et tes ")}<strong>{tr("relevés de plateformes")}</strong>{tr(". Tout reste sur ton ordinateur.")}</p>
          <h3>{tr("Tu as déjà une sauvegarde ?")}</h3>
          <p>{tr("C'est le meilleur point de départ : elle contient tout l'historique déjà récupéré, que les serveurs publics des blockchains effacent avec le temps.")}</p>
          {browserRepos() && (
            <div className="btn-row" style={{ flexWrap: "wrap" }}><RestoreButton label={tr("Restaurer ma sauvegarde")} className="btn btn-primary" /></div>
          )}
          {browserRepos() && <p className="muted" style={{ marginTop: 10 }}>{tr("Choisis ton fichier « Orbit-sauvegarde-….orbit » le plus récent (Drive, chiffré) ou « Orbit-donnees-….json » (une sauvegarde de l'ancienne version HTML convient aussi). Sur PC, tu peux aussi le glisser n'importe où dans cette fenêtre.")}</p>}
          <p className="muted" style={{ marginTop: 14 }}>{tr("Pas de sauvegarde ? Clique sur « Étape suivante » : le guide t'accompagne pour tout mettre en place, dans le bon ordre. Compte une vingtaine de minutes.")}</p>
        </>
      );

    case 1:
      return (
        <>
          <h2>{tr("Ajoute toutes tes adresses")}</h2>
          <p>{tr("Commence par les adresses, ")}<strong>{tr("avant les relevés")}</strong>{tr(" : Orbit pourra ainsi relier chaque retrait de plateforme à l'adresse qui l'a reçu.")}</p>
          <ul className="guide-list">
            <li><strong>{tr("Une adresse suffit par compte")}</strong>{tr(" : dans « Ajouter un wallet », colle par exemple ton ")}<code>{tr("cosmos1…")}</code>{tr(" ou ton ")}<code>{tr("0x…")}</code>{tr(". Orbit retrouve la même adresse sur toutes les chaînes de la même clé (Osmosis, Neutron, Nolus, Injective…), regarde lesquelles tu utilises et les coche pour toi.")}</li>
            <li><strong>{tr("Ledger, Bitcoin, Solana…")}</strong>{tr(" : même geste, colle l'adresse publique (visible dans Ledger Live ou ton wallet).")}</li>
            <li><strong>{tr("Toutes")}</strong>{tr(", même les anciennes ou presque vides : une adresse oubliée, c'est un transfert qu'Orbit prendra pour une sortie.")}</li>
            <li>{tr("Les chaînes fermées (Stargaze, migrée sur le Cosmos Hub ; Evmos ; Umee) ne sont plus proposées : elles ne répondent plus.")}</li>
          </ul>
          <Tip>{tr("Laisse cochée la case « Ce wallet m'appartient » : c'est elle qui fait reconnaître les transferts entre tes adresses (ce ne sont pas des ventes).")}</Tip>
          <div className="btn-row">
            <button className="btn btn-primary" onClick={() => navigate("wallets")}>{tr("Ouvrir Wallets")}</button>
          </div>
          <p className="guide-state">{withAddr.length ? tr("{0} adresse{1} ajoutée{2}", withAddr.length, withAddr.length > 1 ? "s" : "", withAddr.length > 1 ? "s" : "") : tr("Aucune adresse pour l'instant")}</p>
        </>
      );

    case 2:
      return (
        <>
          <h2>{tr("Importe tes relevés de plateformes")}</h2>
          <p>{tr("Les blockchains ne connaissent pas les euros. Ce sont tes relevés qui disent ")}<strong>{tr("combien tu as versé")}</strong>{tr(" : la base de ton prix de revient et de tes impôts.")}</p>
          <p className="muted">{tr("Tu n'as jamais acheté de crypto sur une plateforme (Binance, Coinbase, carte bancaire…) ? Passe cette étape.")}</p>
          <ul className="guide-list">
            <li><strong>{tr("Binance")}</strong>{tr(" : demande l'export de l'historique complet des transactions, depuis l'ouverture du compte (fichier CSV).")}</li>
            <li><strong>{tr("SwissBorg")}</strong>{tr(" : le relevé de compte complet (fichier XLSX).")}</li>
            <li><strong>{tr("Ledger Live")}</strong>{tr(" : l'export de l'historique des opérations (fichier CSV).")}</li>
            <li><strong>{tr("Autres plateformes")}</strong>{tr(" (OKX, Kraken, Coinbase…) : l'export CSV « type Koinly » de ton historique.")}</li>
            <li><strong>{tr("Achats par carte")}</strong>{tr(" (MoonPay, Transak…) : un petit fichier CSV avec la date, le montant en euros, le token et la quantité.")}</li>
          </ul>
          <Tip>{tr("Dépose-les dans n'importe quel ordre : Orbit reconnaît chaque format tout seul et ne crée jamais de doublon. Il garde aussi chaque fichier d'origine, utile pour ton dossier fiscal.")}</Tip>
          <div className="btn-row"><button className="btn btn-primary" onClick={() => navigate("import")}>{tr("Ouvrir Importer")}</button></div>
          <p className="guide-state">{(imports.data ?? []).filter((b) => !b.undone_at).length ? tr("{0} fichier(s) importé(s)", (imports.data ?? []).filter((b) => !b.undone_at).length) : tr("Aucun fichier importé pour l'instant")}</p>
        </>
      );

    case 3:
      return (
        <>
          <h2>{tr("Ton historique ancien : en as-tu besoin ?")}</h2>
          <p>{tr("Les serveurs publics des blockchains Cosmos ")}<strong>{tr("effacent leurs anciennes transactions")}</strong>{tr(" au bout de quelques mois. Orbit lit donc tout seul tes derniers mois, mais pas forcément tes débuts.")}</p>
          <div className="guide-choice">
            <div>
              <strong>{tr("Passe cette étape si…")}</strong>
              <p>{tr("tu as commencé il y a moins de 6 mois, ou tu n'as pas besoin du détail de tes anciens rewards. Tu pourras y revenir quand tu veux.")}</p>
            </div>
            <div>
              <strong>{tr("Fais-la si…")}</strong>
              <p>{tr("tu stakes ou swappes sur Cosmos depuis longtemps et tu veux des prix de revient et des rewards exacts depuis le début (utile pour les impôts).")}</p>
            </div>
          </div>
          <ol className="guide-list">
            <li>{tr("Va sur ")}<strong>{tr("stake.tax")}</strong>{tr(" (gratuit), colle ton adresse (par exemple cosmos1…) et télécharge le fichier CSV au format par défaut.")}</li>
            <li>{tr("Fais de même pour tes autres adresses anciennes (Osmosis…).")}</li>
            <li>{tr("Dans Orbit, ")}<strong>{tr("Importer")}</strong>{tr(" → dépose les fichiers. Orbit les rattache à la bonne adresse et ne crée jamais de doublon.")}</li>
          </ol>
          <Tip>{tr("Pour savoir s'il te manque quelque chose : Wallets affiche pour chaque adresse « Historique trouvé depuis… ». Si la date est récente alors que tu utilises l'adresse depuis longtemps, il manque un export.")}</Tip>
          <div className="btn-row"><button className="btn" onClick={() => navigate("import")}>{tr("Ouvrir Importer")}</button></div>
        </>
      );

    case 4:
      return (
        <>
          <h2>{tr("Synchronise")}</h2>
          <p>{tr("Orbit lit chaque adresse sur sa blockchain, puis rapproche tout : transferts entre tes adresses, retraits de plateformes, échanges, rewards.")}</p>
          <div className="btn-row">
            <button className="btn btn-primary" disabled={busy || progress.running || !withAddr.length} onClick={async () => { setBusy(true); try { await app.syncAll(); toast(tr("Synchronisation terminée")); } finally { setBusy(false); } }}>
              {busy || progress.running ? <><Spinner />{tr(" Synchronisation en cours…")}</> : tr("Lancer la synchronisation")}
            </button>
          </div>
          {progress.running && <div style={{ margin: "12px 0", maxWidth: 520 }}><SyncBar /></div>}
          {!withAddr.length && <p className="muted">{tr("Ajoute d'abord tes adresses (étape 1).")}</p>}
          <Tip>{tr("La première fois, ça peut prendre ")}<strong>{tr("plusieurs minutes")}</strong>{tr(" (bien plus pour une adresse qui stake depuis des années). Laisse-la aller jusqu'au bout. Ensuite, Orbit ne synchronise que quand tu le demandes : bouton « Synchroniser », ou sur téléphone en tirant vers le bas la poignée en haut de la page.")}</Tip>
          <p className="guide-state">{progress.running ? tr("Synchronisation en cours…") : withAddr.some((w) => w.lastSync) ? tr("Synchronisation faite") : tr("Pas encore synchronisé")}</p>
        </>
      );

    case 5: {
      const d = dash.data;
      return (
        <>
          <h2>{tr("Vérifie les chiffres clés")}</h2>
          <p>{tr("Trois contrôles simples, pour repérer tout de suite ce qui manquerait :")}</p>
          <ol className="guide-list">
            <li><strong>{tr("Tu as versé : ")}{d ? money(d.global.versed, currency) : "…"}</strong>{tr(". Est-ce bien le total des virements de ta banque vers tes plateformes ? Si c'est moins, un relevé manque (étape 2).")}</li>
            <li><strong>{tr("La valeur de chaque wallet")}</strong>{tr(" (Wallets) correspond-elle à ce qu'affichent Keplr, Ledger Live ou MetaMask ? Sinon, une adresse manque (étape 1).")}</li>
            <li><strong>{tr("Les points à regarder")}</strong>{tr(" du tableau de bord et les transactions « à vérifier » : chacun explique ce qu'Orbit n'a pas pu deviner seul.")}</li>
          </ol>
          <div className="btn-row">
            <button className="btn" onClick={() => navigate("wallets")}>{tr("Voir les wallets")}</button>
            <button className="btn" onClick={() => navigate("transactions/review")}>{tr("Transactions à vérifier")}</button>
          </div>
          <Tip>{tr("Un chiffre te paraît bizarre ? Réglages → Tes données → « Copier le diagnostic » : un résumé sans aucune adresse, qui permet de trouver la cause.")}</Tip>
        </>
      );
    }

    case 6:
      return (
        <>
          <h2>{tr("Les réglages utiles")}</h2>
          <ul className="guide-list">
            <li><strong>{tr("Petits montants")}</strong>{tr(" : masque les poussières (tokens de moins d'1 €) dans les listes.")}<div style={{ marginTop: 6 }}><DustToggle /></div></li>
            <li><strong>{tr("« Payé avec mes rewards »")}</strong>{tr(" : si tu échanges surtout tes rewards (par exemple ton ATOM reçu en staking contre un autre token), active cette règle sur la page du token (accueil, bloc « Tes tokens » → clique sur le token). Le token reçu apparaît alors comme gratuit.")}</li>
            <li><strong>{tr("Échanges entre cryptos")}</strong>{tr(" : par défaut, un échange transmet le coût d'origine en euros au token reçu, comme le fait l'impôt français. Rien à changer en général.")}</li>
            <li><strong>{tr("Langue")}</strong>{tr(" (Réglages) : celle de ton téléphone ou de ton PC, ou au choix (français, anglais).")}</li>
          </ul>
          <div className="btn-row"><button className="btn" onClick={() => navigate("settings")}>{tr("Ouvrir Réglages")}</button></div>
        </>
      );

    case 7:
      return (
        <>
          <h2>{tr("Sauvegarde")}</h2>
          <p>{tr("Tes données vivent sur cet appareil. Une sauvegarde les réunit ")}<strong>{tr("dans un fichier")}</strong>{tr(" : restaure-le dans Orbit, sur ce PC, un autre ou ton téléphone, et tu retrouves tout, y compris l'historique ancien que les serveurs n'ont peut-être plus.")}</p>
          {browserRepos() && <div className="btn-row"><button className="btn btn-primary" disabled={busy} onClick={async () => { if (!confirm(tr("Sauvegarder maintenant ?"))) return; setBusy(true); try { const m = await (await import("../auto-backup")).saveNow(app); if (m) toast(m); } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); } }}>{busy ? <Spinner /> : null}{tr("Sauvegarder maintenant")}</button></div>}
          <Tip>{tr("La sauvegarde se fait quand tu appuies sur « Sauvegarder » (Réglages), jamais toute seule ; sur PC, Orbit te propose aussi de sauvegarder quand tu le fermes. Choisis où l'enregistrer dans Réglages (Google Drive chiffré + copie sur le PC). Range-la à deux endroits. Orbit te le rappelle tous les 30 jours. Pour changer d'appareil, restaure ta sauvegarde plutôt que de tout refaire.")}</Tip>
        </>
      );

    default:
      return (
        <>
          <h2>{tr("Les pages d'Orbit")}</h2>
          <ul className="guide-list">
            <li><strong>{tr("Tableau de bord")}</strong>{tr(" : ta valeur, ce que tu as versé, ton résultat (et d'où il vient), la courbe dans le temps.")}</li>
            <li><strong>{tr("Portfolio")}</strong>{tr(" : chaque token, ce que tu l'as payé, et le cours au-dessus duquel tu es gagnant. Clique sur un token pour le détail.")}</li>
            <li><strong>{tr("Performance")}</strong>{tr(" : tes revenus de staking mois par mois, et ton résultat token par token.")}</li>
            <li><strong>{tr("Transactions")}</strong>{tr(" : tout ton historique, tous wallets confondus ou wallet par wallet.")}</li>
            <li><strong>{tr("Fiscalité")}</strong>{tr(" : ton rapport PDF de l'année et le dossier de justificatifs.")}</li>
            <li><strong>{tr("Wallets · Réglages")}</strong>{tr(" (les imports : Transactions → « Importer un relevé ») : la configuration.")}</li>
            <li><strong>{tr("« Comment c'est calculé ? »")}</strong>{tr(" : chaque bloc a ce lien ; il ouvre l'explication de son calcul, avec ses limites.")}</li>
          </ul>
          <Tip>{tr("Sur téléphone, glisse vers la droite (ou ☰) pour ouvrir le menu de toutes les pages. Le bloc-notes (bouton rond en bas à droite, ou Alt+N sur PC) est inclus dans tes sauvegardes. Tu peux relancer ce guide à tout moment depuis Réglages.")}</Tip>
          <div className="btn-row"><button className="btn" onClick={() => void go(0)}>{tr("Revoir depuis le début")}</button></div>
        </>
      );
  }
}

/** Bandeau affiché sur toutes les pages tant que le guide est en cours. */
export function GuideBanner() {
  const { app, route } = useApp() as ReturnType<typeof useApp> & { route?: string[] };
  const st = useData(() => app.settings());
  const [open, setOpen] = useState(false);
  if (!st.data || st.data.onboarding_active !== "1" || st.data.onboarding_done === "1") return null;
  if ((route?.[0] ?? location.hash.replace(/^#\//, "").split("/")[0]) === "guide") return null;
  const step = Number(st.data.onboarding_step || "0");
  const go = async (n: number) => { await app.setSetting("onboarding_step", String(n)); };
  return (
    <div className="guide-banner" role="status">
      <div className="btn-row" style={{ justifyContent: "space-between", width: "100%" }}>
        <span>{tr("Guide · étape ")}{step + 1}/{GUIDE_STEPS.length} : <strong>{GUIDE_STEPS[step]}</strong></span>
        <button className="link-btn" style={{ fontSize: 13 }} onClick={() => setOpen(!open)}>{open ? tr("Masquer les explications") : tr("Voir les explications")}</button>
      </div>
      {open && <div className="guide-body" style={{ width: "100%" }}><StepContent step={step} go={go} /></div>}
    </div>
  );
}

/**
 * Pied fixe du guide, affiché sur TOUTES les pages tant que le guide est en cours :
 * « Étape suivante » toujours au même endroit (en bas à droite), active quand la tâche est
 * faite ; chaque étape ouvre elle-même la page où faire sa tâche.
 */
export function GuideFooterGlobal() {
  const { app, navigate } = useApp();
  const st = useData(() => app.settings());
  if (!st.data || st.data.onboarding_active !== "1" || st.data.onboarding_done === "1") return null;
  const step = Math.min(GUIDE_STEPS.length - 1, Math.max(0, Number(st.data.onboarding_step || "0")));
  const go = async (n: number) => { await app.setSetting("onboarding_step", String(n)); document.getElementById("main")?.scrollTo({ top: 0 }); };
  const finish = async () => { await app.setSetting("onboarding_active", ""); await app.setSetting("onboarding_done", "1"); navigate("dashboard"); };
  return <GuideFooter step={step} go={go} finish={finish} />;
}

function GuideFooter({ step, go, finish }: { step: number; go: (n: number) => Promise<void>; finish: () => Promise<void> }) {
  const { app } = useApp();
  const chk = useData(() => guideCheck(app, step), [step]);
  const c = chk.data;
  const ok = !c || c.done;
  const last = step === GUIDE_STEPS.length - 1;
  // retour immédiat au clic : la page de l'étape suivante peut mettre un instant à charger ses données —
  // sans signe, on croirait que rien ne se passe (et on quitterait le guide)
  const [pending, setPending] = useState<"next" | "prev" | "finish" | null>(null);
  useEffect(() => { setPending(null); }, [step]);
  useEffect(() => { if (!pending) return; const t = setTimeout(() => setPending(null), 15000); return () => clearTimeout(t); }, [pending]);
  const move = (dir: "next" | "prev") => { if (pending) return; setPending(dir); void go(step + (dir === "next" ? 1 : -1)).catch(() => setPending(null)); };
  return (
    <div className="guide-footer" role="navigation" aria-label={tr("Étapes du guide")} aria-busy={!!pending}>
      {pending && <div className="guide-loading" aria-hidden="true" />}
      <button className="btn" disabled={step === 0 || !!pending} onClick={() => move("prev")}>{pending === "prev" ? <><Spinner />{tr(" Retour…")}</> : tr("← Précédent")}</button>
      <div className="guide-todo">
        {pending && <span className="muted">{pending === "finish" ? tr("Ouverture du tableau de bord…") : tr("Ouverture de l'étape {0}…", step + (pending === "next" ? 2 : 0))}</span>}
        {!pending && c && !c.done && <span>{c.todo}</span>}
        {!pending && c && !c.done && c.later && (
          <label className="btn-row" style={{ gap: 6 }}>
            <input type="checkbox" onChange={async (e) => { await app.setSetting(`guide_later:${c.later}`, e.target.checked ? "1" : ""); chk.reload(); }} />
            {c.later === "checked" ? tr("C'est vérifié") : tr("Je le ferai plus tard")}
          </label>
        )}
        {!pending && c && c.done && <span className="gain">{tr("Étape terminée")}</span>}
      </div>
      {last
        ? <button className="btn btn-primary guide-next" disabled={!!pending} onClick={() => { setPending("finish"); void finish().catch(() => setPending(null)); }}>{pending === "finish" ? <><Spinner />{tr(" Un instant…")}</> : tr("Terminer le guide")}</button>
        : <button className="btn btn-primary guide-next" disabled={!ok || !!pending} onClick={() => move("next")}>{pending === "next" ? <><Spinner />{tr(" Un instant…")}</> : tr("Étape suivante →")}</button>}
    </div>
  );
}
