import { useEffect, useState } from "react";
import { reveal } from "../reveal";
import { saveFile } from "../save-file";
import { ARCHIVE_REST } from "../../blockchain/cosmos/chains";
const ARCHIVE_HOSTS = new Set(Object.values(ARCHIVE_REST).flat());
import { saveBackup, browserRepos, IN_APP } from "../backup";
import { versionLabel } from "../backup-guard";
import { RestoreButton } from "../restore-button";
import { AutoBackupPanel } from "../auto-backup-panel";
import { startGuide } from "./Guide";
import { HowLink } from "./Methode";
import { openExternal } from "../open-external";
import { CapitalBefore, ResetUndo } from "./Performance";
import { useApp, useData } from "../context";
import { Segmented, Spinner } from "../components";
import { DustToggle } from "../dust";
import { useSheets } from "../sheets";
import { relative } from "../format";
import { tr, locale, applyLang, lang } from "../i18n";
import { applyTheme, dimOf, imageToDataUrl, tfOf, type ThemeSettings } from "../theme";
import { WallEditor } from "../wall-editor";
import { LockSettings } from "../app-lock";
import { KeyRows } from "../my-keys";
import { UpdateStatus } from "../update-ui";

function download(name: string, content: string, type: string) {
  void saveFile(new Blob([content], { type }), name);
}


/** focus : partie visée par une notification (sauvegarde, version, capital) */
export function Settings({ focus }: { focus?: string } = {}) {
  useEffect(() => (focus && /^[a-z]+$/.test(focus) ? reveal(`#set-${focus}`) : undefined), [focus]);
  const { app, toast, demo, setCurrency, navigate } = useApp();
  const s = useData(() => app.settings());
  const { sheets } = useSheets();
  const [key, setKey] = useState<string | null>(null);
  // thème personnalisé : appliqué tout de suite (réglage d'affichage seul, sans recalcul)
  const [themeLive, setThemeLive] = useState<ThemeSettings | null>(null);
  const [wallEdit, setWallEdit] = useState(false);
  if (!s.data) return <div className="page"><p className="muted">{tr("Chargement…")}</p></div>;
  const set = async (k: string, v: string) => {
    await app.setSetting(k, v);
  };
  const th: ThemeSettings = { theme: s.data.theme, wallpaper_custom: s.data.wallpaper_custom, wallpaper_dim: s.data.wallpaper_dim, wallpaper_tf: s.data.wallpaper_tf, ...themeLive };
  const setTheme = async (patch: Record<string, string>) => {
    const next = { ...th, ...patch };
    setThemeLive(next); applyTheme(next);
    for (const [k, v] of Object.entries(patch)) await app.setSetting(k, v, { silent: true });
  };
  const pickWallpaper = () => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return;
      try { await setTheme({ theme: "custom", wallpaper_custom: await imageToDataUrl(f), wallpaper_tf: "" }); setWallEdit(true); }
      catch { toast(tr("Cette image n'a pas pu être lue. Essaie un fichier JPG ou PNG."), true); }
    };
    inp.click();
  };
  const stamp = new Date().toISOString().slice(0, 10);

  const unit = s.data.display_unit || "EUR";
  const opt = (k: string, on: boolean, label: string, help: string, invert = false) => (
    <div style={{ marginTop: 12 }}>
      <label className="btn-row"><input type="checkbox" checked={on} onChange={(e) => set(k, (invert ? !e.target.checked : e.target.checked) ? "1" : "0")} /> {tr(label)}</label>
      <small className="muted" style={{ display: "block", fontSize: 12, marginLeft: 24 }}>{tr(help)}</small>
    </div>
  );

  return (
    <div className="page settings-page">
      <div className="page-head"><h1 className="page-title">{tr("Réglages")}</h1></div>

      <div className="two-cols"><div>
      <section className="panel">
        <h2 className="panel-title">{tr("Affichage")}</h2>
        <div className="field">
          <span>{tr("Afficher les montants en")}</span>
          <Segmented label={tr("Unité")} options={["€ euro", "$ dollar", "₿ bitcoin"] as const} value={unit === "USD" ? "$ dollar" : unit === "BTC" ? "₿ bitcoin" : "€ euro"} onChange={(v) => { const u = v.startsWith("$") ? "USD" : v.startsWith("₿") ? "BTC" : "EUR"; void set("display_unit", u); setCurrency(u); }} />
          <small>{tr("Toutes les pages sont converties au cours du jour (graphiques : au cours de chaque date). Les calculs, tes saisies et la page Fiscalité restent en euros.")}</small>
        </div>
        <div className="field" style={{ marginTop: 14 }}>
          <span>{tr("Langue")}</span>
          <Segmented label={tr("Langue")} options={["Automatique", "Français", "English"] as const} value={s.data.lang === "fr" ? "Français" : s.data.lang === "en" ? "English" : "Automatique"} onChange={async (v) => {
            const l = v === "Français" ? "fr" : v === "English" ? "en" : "auto";
            await set("lang", l);
            // tout l'écran change de langue : rechargé une fois les réglages enregistrés
            await (window as unknown as { __portfoliox?: { flush?: () => Promise<void> } }).__portfoliox?.flush?.();
            applyLang(l);
            location.reload();
          }} />
          <small>{tr("Automatique : la langue de ton téléphone ou de ton ordinateur.")}</small>
        </div>
        <div className="field" style={{ marginTop: 14 }}>
          <span>{tr("Thème")}</span>
          <Segmented label={tr("Thème")} options={["Sombre", "Clair", "Personnalisé"] as const} value={th.theme === "light" ? "Clair" : th.theme === "custom" && th.wallpaper_custom ? "Personnalisé" : "Sombre"}
            onChange={(v) => { if (v === "Personnalisé") { if (th.wallpaper_custom) void setTheme({ theme: "custom" }); else pickWallpaper(); } else void setTheme({ theme: v === "Clair" ? "light" : "dark" }); }} />
          {th.theme === "custom" && th.wallpaper_custom && (
            <div className="wall-custom">
              <span className="wall-thumb" style={{ backgroundImage: `url("${th.wallpaper_custom}")` }} aria-hidden="true" />
              <div className="wall-ctl">
                <label className="wall-dim">{tr("Voile")} <input type="range" min={0} max={85} step={5} value={dimOf(th.wallpaper_dim)} onChange={(e) => void setTheme({ wallpaper_dim: e.target.value })} /> <span className="muted">{dimOf(th.wallpaper_dim)} %</span></label>
                <div className="btn-row"><button type="button" className="btn btn-primary" onClick={() => setWallEdit(true)}>{tr("Ajuster")}</button><button type="button" className="btn" onClick={pickWallpaper}>{tr("Changer l'image")}</button><button type="button" className="btn btn-ghost" onClick={() => void setTheme({ theme: "dark", wallpaper_custom: "" })}>{tr("Retirer")}</button></div>
              </div>
            </div>
          )}
          {wallEdit && th.wallpaper_custom && (
            <WallEditor initial={tfOf(th.wallpaper_tf)} dim={dimOf(th.wallpaper_dim)} onCancel={() => setWallEdit(false)}
              onDone={(tf, dim) => { setWallEdit(false); void setTheme({ wallpaper_tf: JSON.stringify(tf), wallpaper_dim: String(dim) }); }} />
          )}
          <small>{tr("Personnalisé : ton image en fond d'écran, sous l'interface sombre. « Ajuster » pour la déplacer, la zoomer ou la tourner ; le voile garde les chiffres lisibles.")}</small>
        </div>
        <label className="field" style={{ marginTop: 14 }}>
          <span>{tr("Ouvrir Orbit sur le feuillet")}</span>
          <select className="input" value={sheets.some((x) => x.id === s.data!.start_sheet) ? s.data.start_sheet : ""} disabled={!sheets.length} onChange={(e) => void set("start_sheet", e.target.value)}>
            <option value="">{tr("Tout")}</option>
            {sheets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <small>{sheets.length ? tr("Au prochain lancement, Wallets et le tableau de bord s'ouvrent sur ce feuillet. « Tout » reste à un appui.") : tr("Crée d'abord un feuillet avec « + » dans Wallets ou sur le tableau de bord.")}</small>
        </label>
        <div className="field" style={{ marginTop: 14 }}>
          <span>{tr("Petits montants")}</span>
          <DustToggle />
        </div>
      </section>

      <LockSettings />

      </div><div>
      <section id="set-sauvegarde" className="panel data-panel" style={{ marginTop: 16 }}>
        <h2 className="panel-title">{tr("Tes données ")}<small><HowLink to="donnees" /></small></h2>
        {!browserRepos() ? (
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{tr("Tes données sont dans le fichier ")}<code>{tr("portfoliox.db")}</code>{tr(" (sous Windows : ")}<code>{tr("%APPDATA%\\app.portfoliox.desktop")}</code>{tr("). Pour les sauvegarder, copie ce fichier sur une clé USB ou dans ton cloud, application fermée.")}</p>
        ) : (
          <>
            {/* l'essentiel : où en est la sauvegarde, deux boutons */}
            <p className="data-status">
              {s.data.last_backup_at
                ? <>{tr("Dernière sauvegarde : ")}<strong>{relative(s.data.last_backup_at)}</strong></>
                : <strong style={{ color: "var(--warn)" }}>{tr("Aucune sauvegarde pour l'instant")}</strong>}
              {!IN_APP && <StorageProtection />}
            </p>
            <div className="btn-row" style={{ gap: 10, marginBottom: 6 }}>
              <button className="btn btn-primary" onClick={async () => {
                if (!confirm(tr("Sauvegarder maintenant ?"))) return;
                const { setBusy } = await import("../busy");
                try {
                  // sauvegarde automatique réglée : tout se fait d'un clic (Drive chiffré + PC en clair)
                  const ab = await import("../auto-backup");
                  const c = ab.autoBackupConfig();
                  const auto = ab.AUTO_BACKUP_AVAILABLE && (c.localDir || (c.driveDir && c.hasPassword));
                  if (auto) setBusy({ text: tr("Sauvegarde en cours…") });
                  const m = await ab.saveNow(app);
                  if (m) toast(m);
                } catch (e) { toast(e instanceof Error ? e.message : String(e), true); }
                finally { setBusy(null); s.reload(); }
              }}>{tr("Sauvegarder")}</button>
              <RestoreButton confirmFirst />
              {IN_APP && (
                // application (téléphone, PC) : aussi une sauvegarde NON chiffrée, enregistrée où tu
                // veux (fenêtre « Enregistrer sous » du système : Téléchargements, Drive…)
                <button className="btn" title={tr("Fichier .json non chiffré, enregistré où tu veux. Garde-le en lieu sûr : il contient tes adresses et tes montants.")} onClick={async () => {
                  if (!confirm(tr("Sauvegarde en clair (non chiffrée) ?\n\nTu choisis où l'enregistrer. Garde-la en lieu sûr : quiconque l'ouvre voit tes adresses et tes montants."))) return;
                  try { const m = await saveBackup(app, "json"); if (m) toast(m); }
                  catch (e) { toast(e instanceof Error ? e.message : String(e), true); }
                  finally { s.reload(); }
                }}>{tr("En clair (.json)")}</button>
              )}
            </div>
            <AutoBackupPanel onDone={() => s.reload()} />
            <p className="faint" style={{ fontSize: 12, margin: "10px 0 0" }}>{tr("Version ")}{versionLabel()}{s.data.last_restore_at ? tr(" · dernière restauration {0}", relative(s.data.last_restore_at)) : ""}
            </p>
            {!demo && <div id="set-version"><UpdateStatus /></div>}
          </>
        )}

        <div id="set-capital"><CapitalBefore /></div>
        <ResetUndo />
        <details className="data-more">
          <summary>{tr("Recommencer")}</summary>
          <div className="data-action">
            <button className="btn btn-sm" onClick={async () => { await startGuide(app, 0); navigate("guide"); }}>{tr("Guide de démarrage")}</button>
            <span className="muted">{tr("Le pas-à-pas pour tout mettre en place dans le bon ordre, et apprendre à te servir d'Orbit.")}</span>
          </div>
          {browserRepos() && (
            <div className="data-action">
              <button className="btn btn-sm btn-danger" onClick={async () => {
                if (!confirm(tr("Remettre Orbit à zéro ?\n\nToutes les données d'Orbit sur cet appareil seront effacées : wallets, transactions, imports, réglages, notes.\n\nConseil : fais d'abord une sauvegarde (bouton « Sauvegarder »). Une sauvegarde garde aussi l'historique ancien, que les serveurs publics n'ont peut-être plus."))) return;
                if (!confirm(tr("Dernière confirmation : tout effacer maintenant ?"))) return;
                const { resetBrowserData } = await import("../../database/browser-store");
                try { await resetBrowserData(browserRepos()!); }
                catch { toast(tr("La remise à zéro a échoué. Vérifie le stockage de cet appareil."), true); return; }
                location.hash = "#/guide";
                location.reload();
              }}>{tr("Remettre Orbit à zéro")}</button>
              <span className="muted">{tr("Efface tout, puis ouvre le guide de démarrage. Irréversible sans sauvegarde.")}</span>
            </div>
          )}
        </details>

        <details className="data-more">
          <summary>{tr("Autres exports")}</summary>
          <div className="data-action">
            <button className="btn btn-sm" onClick={async () => download(`Orbit-transactions-${stamp}.csv`, await app.exportCsv(undefined, lang()), "text/csv")}>{tr("Transactions (CSV)")}</button>
            <span className="muted">{tr("Toutes tes transactions, à ouvrir dans Excel. Pour réimporter sans perte, conserve le CSV original ; pour transférer les wallets et réglages, utilise la sauvegarde.")}</span>
          </div>
          {browserRepos() && !IN_APP && (
            <div className="data-action">
              <button className="btn btn-sm" onClick={async () => { if (!confirm(tr("Sauvegarder maintenant ?"))) return; const m = await saveBackup(app, "json"); if (m) toast(m); }}>{tr("Données seules (.json)")}</button>
              <span className="muted">{tr("La même sauvegarde, sans le logiciel (plus petite).")}</span>
            </div>
          )}
          {browserRepos() && !IN_APP && (
            <div className="data-action">
              <button className="btn btn-sm" onClick={async () => { if (!confirm(tr("Sauvegarder maintenant ?"))) return; const m = await saveBackup(app, "html"); if (m) toast(m); }}>{tr("Tout en un fichier (.html)")}</button>
              <span className="muted">{tr("Logiciel et données mélangés dans un seul fichier, qui s'ouvre d'un double-clic avec tes données.")}</span>
            </div>
          )}
          {browserRepos() && !IN_APP && (
            <div className="data-action">
              <button className="btn btn-sm" onClick={async () => { if (!confirm(tr("Sauvegarder maintenant ?"))) return; const m = await saveBackup(app, "zip"); if (m) toast(m); }}>{tr("Dossier compressé (.zip)")}</button>
              <span className="muted">{tr("Le même dossier logiciel + données, en un seul fichier .zip (pratique pour l'envoyer sur ton téléphone).")}</span>
            </div>
          )}
          <div className="data-action">
            <button className="btn btn-sm" onClick={async () => { const txt = await app.appDiagnostic(); try { await navigator.clipboard.writeText(txt); toast(tr("Diagnostic copié : colle-le dans la conversation")); } catch { download(`Orbit-diagnostic-${stamp}.txt`, txt, "text/plain"); } }}>{tr("Copier le diagnostic")}</button>
            <span className="muted">{tr("Un résumé de l'état d'Orbit, sans aucune adresse, pour comprendre un problème.")}</span>
          </div>
        </details>
      </section>

      <details className="panel advanced" style={{ marginTop: 16 }}>
        <summary className="panel-title" style={{ cursor: "pointer" }}>{tr("Avancé ")}<small>{tr("réglages techniques, rarement utiles")}</small></summary>

        <ArchiveNodes />

        <h3 className="adv-title">{tr("Prix et synchronisation")}</h3>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>{tr("Plus aucun prix ni solde ne s'affiche ? ")}<button className="link-btn" onClick={() => navigate("wallets/diagnostic")}>{tr("Tester la connexion aux services")}</button>{tr(" (prix, blockchains) pour voir lequel ne répond pas.")}</p>
        <div className="grid cols-2">
          <label className="field">
            <span>{tr("Actualisation des prix")}</span>
            <select className="input" value={s.data.price_refresh_seconds ?? "60"} onChange={(e) => set("price_refresh_seconds", e.target.value)}>
              <option value="30">{tr("Toutes les 30 secondes")}</option>
              <option value="60">{tr("Chaque minute")}</option>
              <option value="120">{tr("Toutes les 2 minutes")}</option>
              <option value="300">{tr("Toutes les 5 minutes")}</option>
            </select>
          </label>
        </div>
        <label className="field" style={{ marginTop: 12 }}>
          <span>{tr("Clé CoinGecko « Demo » (facultative, gratuite : plus de requêtes)")}</span>
          <div className="btn-row">
            <input className="input mono" type="password" autoComplete="off" value={key ?? (s.data.coingecko_api_key ? "••••••••••••" : "")} onFocus={() => key === null && setKey("")} onChange={(e) => setKey(e.target.value)} placeholder={tr("CG-…")} />
            <button className="btn" disabled={key === null} onClick={async () => { await set("coingecko_api_key", key ?? ""); setKey(null); toast(key ? tr("Clé enregistrée") : tr("Clé supprimée")); }}>{tr("Enregistrer")}</button>
          </div>
        </label>

        <h3 className="adv-title">{tr("Ce qui est compté")}</h3>
        {opt("scope_addresses", s.data.scope_addresses !== "0", tr("Ne compter que ce que détiennent mes adresses publiques"), tr("Les imports (relevé Binance…) servent d'historique et pour la fiscalité ; ce qu'ils laissent ailleurs n'est pas compté."))}
        {opt("track_unsolicited", s.data.track_unsolicited === "1", tr("Suivre aussi les tokens reçus sans que je les demande"), tr("Désactivé : les airdrops non sollicités (presque toujours du spam) sont ignorés, la synchronisation est plus rapide."))}
        {opt("auto_classify", s.data.auto_classify !== "0", tr("Classer automatiquement les transactions"), tr("Rien ne te sera demandé à vérifier ; la règle appliquée est notée sur chaque transaction."))}
        {opt("onchain_truth", s.data.onchain_truth !== "0", tr("Aligner les quantités sur les soldes de la blockchain"), tr("Ce que l'historique n'explique pas est ajouté à 0 € de prix d'achat, sans inventer de capital."))}

        <h3 className="adv-title">{tr("Méthode de calcul")}</h3>
        <div className="grid cols-2">
          <div className="field">
            <span>{tr("Prix de revient")}</span>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{tr("Coût moyen pondéré, frais inclus. Dans un échange entre cryptos, le token reçu reprend le coût du token donné.")}</p>
          </div>
          <div className="field">
            <span>{tr("Échanges et frais pris d'abord dans les rewards")}</span>
            {s.data.rewards_first_all !== "0" ? (
              <span className="muted" style={{ fontSize: 13 }}>{tr("Tous tes tokens (par défaut)")}{(s.data.rewards_first_off ?? "").split(",").filter(Boolean).length ? <>{tr(", sauf : ")}{(s.data.rewards_first_off ?? "").split(",").filter(Boolean).map((a) => (
                  <span key={a} className="chip">{a.toUpperCase()} <button className="link-btn" title={tr("Remettre la règle pour {0}", a.toUpperCase())} onClick={async () => { await app.setRewardsFirst(a, true); }}>{tr("×")}</button></span>
                ))}</> : null}{tr(". Se retire token par token, en bas de la page du token.")}</span>
            ) : (s.data.rewards_first ?? "").split(",").filter(Boolean).length
              ? <div className="btn-row" style={{ flexWrap: "wrap", gap: 6 }}>{(s.data.rewards_first ?? "").split(",").filter(Boolean).map((a) => (
                  <span key={a} className="chip">{a.toUpperCase()} <button className="link-btn" title={tr("Retirer la règle pour {0}", a.toUpperCase())} onClick={async () => { await app.setRewardsFirst(a, false); }}>{tr("×")}</button></span>
                ))}</div>
              : <span className="muted" style={{ fontSize: 13 }}>{tr("Aucun token.")}</span>}
          </div>
        </div>
      </details>
      </div></div>
      <section id="set-cles" className="panel" style={{ marginTop: 16 }}>
        <h2 className="panel-title">{tr("Clés gratuites (L2 et Solana)")}</h2>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>{tr("Certains explorateurs demandent maintenant une clé personnelle gratuite. Elle permet seulement de lire des données publiques et reste sur cet appareil (et dans tes sauvegardes). Ethereum fonctionne sans clé.")}</p>
        <KeyRows />
      </section>

      <LicencePanel />
      <p className="faint" style={{ fontSize: 13, marginTop: 24 }}>{tr("Orbit ")}{versionLabel()} · {demo ? tr("mode démo (données fictives, rien n'est enregistré)") : IN_APP ? tr("données enregistrées sur cet appareil") : tr("version HTML (données dans ce navigateur)")}{tr(" · aucune seed ni clé privée n'est jamais demandée.")}</p>
      <p className="faint credit">{tr("Conçu et développé par Guinch · © 2026")}</p>
    </div>
  );
}

const REPO = "https://github.com/Guinch155/Orbit";
/** Licence, en clair et bien visible en bas des Réglages (texte complet : LICENSE.md du dépôt). */
function LicencePanel() {
  return (
    <section id="set-licence" className="panel licence-panel" style={{ marginTop: 16 }}>
      <h2 className="panel-title">{tr("Licence")}</h2>
      <p style={{ margin: "0 0 10px" }}><strong>{tr("Code public et vérifiable, gratuit pour un usage non commercial.")}</strong></p>
      <ul>
        <li><strong>{tr("Permis :")}</strong> {tr("utiliser Orbit, lire et vérifier son code, le modifier pour toi et le partager sans but commercial.")}</li>
        <li><strong>{tr("Sur accord de l'auteur :")}</strong> {tr("tout usage commercial, comme vendre Orbit ou l'intégrer à un service payant.")}</li>
        <li><strong>{tr("Interdit :")}</strong> {tr("diffuser une copie d'Orbit où une fonction payante est débloquée, ou un outil pour la débloquer. Aujourd'hui, Orbit n'a aucune fonction payante.")}</li>
      </ul>
      <div className="licence-actions">
        <button className="btn btn-sm" onClick={() => void openExternal(`${REPO}/blob/main/LICENSE.md`)}>{tr("Lire la licence complète")}</button>
        <button className="btn btn-sm" onClick={() => void openExternal(REPO)}>{tr("Voir le code")}</button>
      </div>
    </section>
  );
}

/** État de la protection du stockage : le navigateur peut-il effacer les données d'Orbit de lui-même ? */
function StorageProtection() {
  const st = useData(async () => (navigator.storage?.persisted ? await navigator.storage.persisted() : null));
  if (st.data === null || st.data === undefined) return null;
  return st.data
    ? <span className="faint" title={tr("Le navigateur n'effacera pas les données d'Orbit de lui-même (un nettoyage manuel les efface quand même)")}>{tr(" · stockage protégé")}</span>
    : <span className="faint" title={tr("Le navigateur pourrait effacer les données d'Orbit s'il manque de place : tes sauvegardes te couvrent. Ajouter Orbit à tes favoris incite le navigateur à le protéger.")}>{tr(" · stockage non protégé")}</span>;
}

/**
 * Historique ancien : pour chaque chaîne Cosmos suivie, le serveur utilisé et
 * jusqu'où il remonte ; possibilité d'indiquer ton propre nœud d'archive.
 */
function ArchiveNodes() {
  const { app, toast } = useApp();
  const data = useData(async () => {
    const [wallets, st] = await Promise.all([app.repos.wallets.all(), app.settings()]);
    const nets = [...new Set(wallets.filter((w) => w.address).map((w) => w.network))].filter((n) => app.networks().find((x) => x.id === n)?.family === "cosmos");
    return nets.map((n) => {
      let rank: { endpoints: string[]; probes: { base: string; ok: boolean; oldest: string | null; error?: string }[] } | null = null;
      try { rank = st[`node_rank:${n}`] ? JSON.parse(st[`node_rank:${n}`]!) : null; } catch { rank = null; }
      const best = rank?.probes.find((p) => p.ok && p.base === rank!.endpoints[0]) ?? null;
      return { network: n, label: app.networks().find((x) => x.id === n)?.label ?? n, custom: st[`custom_rest:${n}`] ?? "", best, probes: rank?.probes ?? [] };
    });
  });
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [diag, setDiag] = useState<Record<string, { ok: boolean; text: string }>>({});
  if (!data.data?.length) return null;
  return (
    <>
      <h3 className="adv-title">{tr("Historique ancien (nœuds d'archive)")}</h3>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>{tr("Les serveurs publics effacent l'historique ancien avec le temps. Orbit essaie d'abord les nœuds d'archive (historique complet) connus, puis garde le serveur qui remonte le plus loin. Les serveurs qui ne répondent pas sont écartés automatiquement. Tu peux aussi indiquer ton propre nœud d'archive (par exemple l'adresse REST d'un compte gratuit chez un prestataire) : il sera utilisé en priorité.")}</p>
      <div className="arch-list">
        {data.data.map((r) => (
          <div className="arch-row" key={r.network}>
            <strong className="arch-name">{tr(r.label)}</strong>
            <div className="arch-info muted">
              {r.best ? <>{new URL(r.best.base).host}{r.best.oldest ? <>{tr(" · depuis le ")}<strong>{new Date(r.best.oldest).toLocaleDateString(locale())}</strong></> : ""}</> : tr("pas encore évalué (à la prochaine synchro)")}
              {r.probes.some((p) => p.ok) && (
                <details style={{ marginTop: 4 }}>
                  <summary style={{ cursor: "pointer" }}>{r.probes.filter((p) => p.ok).length}{tr(" serveurs qui répondent")}</summary>
                  {r.probes.filter((p) => p.ok).map((p) => (
                    <div key={p.base} className="arch-probe">
                      {new URL(p.base).host}{ARCHIVE_HOSTS.has(p.base) ? <span className="nft-tag" style={{ marginLeft: 6 }}>{tr("archive")}</span> : null} — {p.oldest ? tr("remonte au {0}", new Date(p.oldest).toLocaleDateString(locale())) : tr("répond (aucune transaction trouvée pour ton adresse)")}
                    </div>
                  ))}
                </details>
              )}
              {r.probes.some((p) => !p.ok) && <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>{r.probes.filter((p) => !p.ok).length}{tr(" serveur(s) sans réponse écarté(s) : plus essayés ni affichés pendant 30 jours.")}</div>}
            </div>
            <div className="arch-edit">
              <input className="input" aria-label={tr("Ton nœud d'archive {0}", r.label)} placeholder={tr("Ton nœud d'archive : https://…")} value={edit[r.network] ?? r.custom} onChange={(e) => setEdit({ ...edit, [r.network]: e.target.value })} />
              <button className="btn btn-sm" disabled={busy === r.network} onClick={async () => {
                setBusy(r.network);
                try {
                  const res = await app.setCustomNode(r.network, edit[r.network] ?? r.custom);
                  toast(res.message, !res.ok);
                  setDiag({ ...diag, [r.network]: { ok: res.ok, text: res.message } });
                  data.reload();
                } finally { setBusy(null); }
              }}>{busy === r.network ? <Spinner /> : "Tester"}</button>
            </div>
            {diag[r.network] && <p className={`arch-diag ${diag[r.network]!.ok ? "gain" : "loss"}`}>{tr(diag[r.network]!.text)}</p>}
          </div>
        ))}
      </div>
    </>
  );
}

