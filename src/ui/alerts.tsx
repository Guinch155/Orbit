import { orRecord } from "../services/errors";
import { useEffect, useState } from "react";
import { toastLog, onToastLog, clearToastLog } from "./toast-log";
import { createPortal } from "react-dom";
import { Dec } from "../core/decimal/decimal";
import { qty } from "./format";
import { useApp, useData } from "./context";
import { tr, locale } from "./i18n";
import { UPDATE_EVENT, availableUpdate } from "./update-check";
import { openUpdateDialog, updateText } from "./update-ui";
import { lastBackupDone, BACKUP_DONE_EVENT } from "./auto-backup";
import { openExternal } from "./open-external";
import { openKeyDialog } from "./free-key";
import { keyClosed, missingKey, netLabel, type KeyKind } from "./free-key-core";
import { EVM_CHAINS } from "../blockchain/evm/connector";
import type { Wallet } from "../domain/types";

/**
 * ALERTES — un seul endroit les calcule, chaque page n'affiche que les siennes.
 * Le dashboard les résume en une ligne repliable. Une alerte fermée ne revient
 * pas avant le prochain lancement de l'app (ou si sa situation change).
 */
export type AlertPage = "dashboard" | "portfolio" | "wallets" | "performance" | "transactions";
export interface Alert {
  id: string;
  level: "error" | "warn" | "info";
  text: string;
  pages: AlertPage[];
  /** action ; un texte renvoyé est affiché (résultat), puis on mène au sujet si un lien existe */
  action?: { label: string; run: () => Promise<unknown> | void };
  /** l'action renvoie `{ to }` : on mène au résultat (ex. le wallet qui vient d'être ajouté) */
  /** où régler le point : l'endroit PRÉCIS (wallet, token, réglage…), jamais seulement une page */
  link?: { label: string; to: string };
  /** plusieurs sujets (tokens) : un bouton pour chacun */
  links?: { label: string; to: string }[];
  /** Fermer l'alerte avec × : décision retenue durablement (ex. « ce n'est pas vers mon compte »). */
  onDismiss?: () => Promise<unknown> | void;
}

const assetLinks = (ids: string[], sym: (a: string) => string) => ids.slice(0, 12).map((x) => ({ label: sym(x), to: `asset/${encodeURIComponent(x)}` }));

export function useAlerts() {
  const { app, navigate } = useApp();
  return useData(async () => {
    const out: Alert[] = [];
    const safe = async (f: () => Promise<void> | void) => { try { await f(); } catch { /* vérification ignorée */ } };
    const d = await app.dashboard();
    const s = await app.settings();
    const ps = app.priceStatus();
    const sym = (a: string) => d.symbols.get(a) ?? a.toUpperCase();
    if (ps.lastError && !ps.lastSuccess) {
      out.push({ id: "prices", level: "error", text: tr("Prix indisponibles : {0}", ps.lastError), pages: ["dashboard", "portfolio"], link: { label: tr("Tester la connexion"), to: "wallets/diagnostic" } });
    }
    // Origines à justifier : tokens arrivés sans achat retrouvé (coût d'acquisition manquant)
    {
      const miss = await app.missingCost().catch(orRecord("alerts.tsx:37", new Map()));
      const d = await app.dashboard();
      const sym = (x: string) => d.symbols.get(x) ?? x.toUpperCase();
      // seuil des petits montants (réglage), 1 € par défaut : les poussières ne sont pas signalées
      const dust = Dec.tryFrom((await app.settings()).dust_threshold || "1") ?? Dec.ONE;
      const worth = (asset: string, q: Dec) => { const p = d.prices.get(asset)?.price; return p ? q.mul(p) : null; };
      const big = [...miss].filter(([x, q]) => (worth(x, q) ?? Dec.ZERO).gte(dust));
      if (big.length) out.push({
        id: `missing-cost:${big.map(([x]) => x).join(",")}`, level: "warn", pages: ["dashboard", "portfolio"],
        text: tr("Origine à justifier : {0}, arrivés sans achat retrouvé (coût d'acquisition inconnu).", big.map(([x, q]) => `${qty(q)} ${sym(x)}`).join(", ")) + " " + tr("Touche un token pour voir quoi faire."),
        links: assetLinks(big.map(([x]) => x), sym),
      });
      // Écarts non expliqués : reste calculé sur un exchange d'après le relevé
      const rest = new Map<string, Dec>();
      for (const t of d.adjustments) if (t.source === "scope" && (t.notes ?? "").includes("[exchange]")) rest.set(t.asset, (rest.get(t.asset) ?? Dec.ZERO).add(t.quantity));
      const restBig = [...rest].filter(([x, q]) => (worth(x, q) ?? Dec.ZERO).gte(dust));
      if (restBig.length) out.push({
        id: `exchange-rest:${restBig.map(([x]) => x).join(",")}`, level: "warn", pages: ["dashboard", "wallets"],
        text: tr("Écart non expliqué : d'après tes relevés, il resterait {0} sur un exchange que tu as vidé : un mouvement manque au relevé.", restBig.map(([x, q]) => `${qty(q)} ${sym(x)}`).join(", ")),
        link: { label: tr("Voir mes imports"), to: "import" },
      });
    }
    // Comptes d'exchange : écart entre le calcul d'Orbit et le solde relevé sur l'exchange
    const stc = await app.settings();
    for (const acc of await app.exchangeAccounts().catch(() => [])) {
      if (stc[`wallet_closed:${acc.id}`]) continue; // compte clôturé : plus d'écart à surveiller
      const gaps = acc.rows.filter((r) => r.gap && r.gap.abs().gte("0.000001"));
      if (gaps.length) out.push({
        // l'id porte les écarts (token=écart arrondi) : une notification fermée revient si l'écart change
        id: `exchange-gap:${acc.id}:${gaps.map((r) => `${r.symbol}=${r.gap!.toFixed(2)}`).join(",")}`, level: "warn", pages: ["dashboard", "wallets"],
        text: tr("{0} : le calcul d'Orbit diffère du solde que tu as relevé ({1}). Un mouvement manque ou est en trop : achat, retrait, frais…", acc.name, gaps.map((r) => `${r.gap!.isPos() ? "+" : "−"}${qty(r.gap!.abs())} ${r.symbol}`).join(", ")),
        link: { label: tr("Comprendre l'écart"), to: `wallets/w/${acc.id}/${encodeURIComponent(gaps[0]!.asset)}` },
      });
    }
    {
      const clock = await app.binanceClockShift().catch(orRecord("alerts:heures Binance", null));
      if (clock) out.push({
        id: `binance-clock:${clock.hours}`, level: "warn", pages: ["dashboard", "transactions"],
        text: tr("Les heures de ton relevé Binance sont décalées de {0} h ({1} mouvements comparés à la blockchain). Orbit peut les corriger sans réimporter : montants et corrections ne changent pas.", Math.abs(clock.hours), clock.matched),
        action: { label: tr("Corriger les heures"), run: async () => tr("{0} opérations remises à l'heure", await app.fixBinanceClock()) },
      });
    }
    // Relecture de l'historique ancien en attente : proposée, jamais lancée seule
    {
      const ids = await app.pendingRereads().catch(orRecord("alerts:relectures", [] as string[]));
      if (ids.length) out.push({
        id: `reread:${ids.slice().sort().join(",")}`, level: "info", pages: ["dashboard", "wallets"],
        text: ids.length > 1 ? tr("Relecture de l'historique ancien en attente pour {0} wallets : elle complète ce qui manque (peut durer longtemps ; tu peux l'arrêter à tout moment).", ids.length) : tr("Relecture de l'historique ancien en attente pour 1 wallet : elle complète ce qui manque (peut durer longtemps ; tu peux l'arrêter à tout moment)."),
        link: { label: "Voir", to: `wallets/w/${ids[0]}` },
        action: { label: tr("Lancer la relecture"), run: async () => { if (app.isSyncing()) return tr("Synchronisation déjà en cours"); void app.runScheduledRereads(); return tr("Relecture lancée"); } },
      });
    }
    // Chaînes arrêtées : dit clairement pourquoi des wallets ne sont plus lus (et ont été retirés)
    for (const c of await app.deadChainNotices().catch(orRecord("alerts:chaînes arrêtées", []))) {
      const names = c.wallets.slice(0, 3).join(", ") + (c.wallets.length > 3 ? tr(" et {0} autre{1}", c.wallets.length - 3, c.wallets.length > 4 ? "s" : "") : "");
      out.push({
        id: `dead-chain:${c.network}`, level: "warn", pages: ["dashboard", "wallets"],
        text: tr("Chaîne arrêtée : {0}{1}. Orbit ne peut plus la lire : {2} retiré{3} de ta liste (historique conservé, il revient si la chaîne repart).", c.name, c.note ? ` — ${tr(c.note)}` : tr(" — plus aucun serveur ne répond"), c.wallets.length > 1 ? tr("tes wallets « {0} » sont", names) : tr("ton wallet « {0} » est", names), c.wallets.length > 1 ? "s" : ""),
        onDismiss: () => app.dismissDeadChainNotice(c.network),
      });
    }
    // Wallets en double : signalés, avec régularisation en un clic
    for (const d of await app.findDuplicateWallets().catch(orRecord("alerts.tsx:52", []))) {
      out.push({
        id: `dup:${d.dup.id}`, level: "warn", pages: ["dashboard", "wallets"],
        text: tr("Doublon : « {0} » fait double emploi avec « {1} » ({2}, {3} transaction{4} en commun).", d.dup.name, d.keep.name, d.reason, d.shared, d.shared > 1 ? "s" : ""),
        link: { label: "Voir", to: `wallets/w/${d.dup.id}` },
        action: { label: tr("Régulariser"), run: async () => {
          if (!confirm(tr("Régulariser ce doublon ?\n\n« {0} » est conservé.{1} Les transactions en double sont retirées, puis « {2} » est supprimé.\n\nRien n'est perdu.", d.keep.name, d.onlyInDup ? tr(" Les {0} transaction{1} qui n'existent que dans « {2} » y sont rattachées.", d.onlyInDup, d.onlyInDup > 1 ? "s" : "", d.dup.name) : "", d.dup.name))) return;
          await app.resolveDuplicateWallet(d.dup.id, d.keep.id);
        } },
      });
    }
    // Rappel de sauvegarde : jamais faite, ou plus de 30 jours (dès qu'il y a des données)
    const lastBackup = s.last_backup_at ? Date.parse(s.last_backup_at) : 0;
    const { browserRepos } = await import("./backup");
    // (version navigateur seulement : l'app installée enregistre tout dans un fichier sur ton disque)
    if (browserRepos() && (await app.repos.wallets.all()).length && Date.now() - lastBackup > 30 * 86400000) {
      out.push({ id: `backup:${new Date().toISOString().slice(0, 7)}`, level: "warn", text: lastBackup ? tr("Ta dernière sauvegarde date du {0} : pense à en refaire une (elle te protège si l'appareil est perdu ou l'app désinstallée).", new Date(lastBackup).toLocaleDateString(locale())) : tr("Tu n'as encore jamais sauvegardé tes données : si cet appareil est perdu ou l'app désinstallée, tout serait perdu."), pages: ["dashboard"], action: { label: tr("Sauvegarder maintenant"), run: async () => { if (!confirm(tr("Sauvegarder maintenant ?"))) return tr("Sauvegarde annulée"); const { saveBackup } = await import("./backup"); await saveBackup(app); } } });
    }
    // seulement pour des relevés importés AVANT les nouvelles règles (version du 06/11/2026) :
    // un import fait depuis est déjà rapproché avec elles, rien à refaire
    if (s.clean_slate_v2 !== "1" && (await app.repos.imports.all()).some((b) => !b.undone_at && b.imported_at < "2026-11-06")) {
      out.push({ id: "clean-slate-v2", level: "warn", text: tr("Mise à jour importante des rapprochements : pour des chiffres parfaitement fiables, repars proprement une fois puis redépose tes relevés (dans n'importe quel ordre)."), pages: ["dashboard", "performance"], link: { label: tr("Voir comment"), to: "import" } });
    }
    for (const o of d.global.otherCurrency) {
      out.push({ id: `cur:${o.currency}:${o.count}`, level: "warn", text: tr("{0} achat(s) ou vente(s) en {1} ne sont pas comptés dans « Tu as versé » (qui ne compte que les euros).", o.count, o.currency), pages: ["dashboard", "transactions"], link: { label: "Voir", to: `transactions/currency/${encodeURIComponent(o.currency)}` } });
    }
    await safe(() => {
    const sus = app.suspiciousPositions(d.report);
    if (sus.length) {
      out.push({ id: `sus:${sus.map((p) => p.asset).join(",")}`, level: "error", text: tr("Quantité anormale pour {0} (erreur de décimales probable) : ta valeur totale est faussée.", sus.map((p) => sym(p.asset)).join(", ")), pages: ["dashboard", "portfolio"], links: assetLinks(sus.map((p) => p.asset), sym), action: { label: tr("Tout resynchroniser"), run: () => app.resyncAllFromScratch() } });
    }
    });
    const paid = d.report.summary.missingPrices.filter((a) => d.report.positions.find((p) => p.asset === a)?.costBasis.isPos());
    if (paid.length) {
      out.push({ id: `missing:${paid.join(",")}`, level: "warn", text: tr("Pas de prix pour {0} (achetés, donc masqués par défaut) : comptés à leur prix d'achat.", paid.map(sym).join(", ")), pages: ["dashboard"], links: assetLinks(paid, sym) });
    }
    await safe(async () => {
    const unknown = await app.unknownDenoms();
    if (unknown.length) {
      out.push({ id: `unknown:${unknown.length}`, level: "warn", text: tr("{0} transaction(s) concernent des tokens pas encore identifiés.", unknown.reduce((a, u) => a + u.count, 0)), pages: ["transactions"], link: { label: "Voir", to: "transactions/token/unknown:" }, action: { label: "Identifier", run: async () => {
        const n = await app.repairUnknownAssets();
        return n ? tr("{0} transaction(s) identifiée(s)", n) : tr("Rien d'identifiable pour l'instant (tokens sans nom public : souvent du spam ou des parts de pool). Ils sont listés ici.");
      } } });
    }
    });
    await safe(async () => {
    const spam = await app.suspectedSpam(d.report);
    if (spam.length) {
      out.push({ id: `spam:${spam.length}`, level: "warn", text: tr("{0} token(s) ressemblent à du spam ({1}{2}). N'interagis jamais avec eux.", spam.length, spam.slice(0, 3).map(sym).join(", "), spam.length > 3 ? "…" : ""), pages: ["wallets"], links: assetLinks(spam, sym), action: { label: tr("Tout masquer"), run: () => app.setAssetsHidden(spam, true) } });
    }
    });
    await safe(async () => {
    if ((await app.openingBalances()).length && !s.historical_capital && !(await app.transactions()).some((t) => t.source === "import:binance")) {
      out.push({ id: "capital", level: "warn", text: tr("Indique combien d'euros tu as réellement versés pour voir ton vrai gain."), pages: ["dashboard", "performance"], link: { label: "Indiquer", to: "settings/capital" } });
    }
    });
    await safe(async () => {
      for (const d of await app.untrackedOwnDestinations()) {
        out.push({
          id: `dest:${d.address}`,
          level: "warn",
          text: d.address.startsWith("0x")
            ? tr("{0} échange{1} entre chaînes {2} livré des tokens sur ton adresse {3} {4}…{5}, qui n'est pas suivie : ajoute-la pour voir ce qu'elle contient.", d.count, d.count > 1 ? "s" : "", d.count > 1 ? "ont" : "a", d.label, d.address.slice(0, 8), d.address.slice(-4))
            : tr("{0} envoi{1} vers ton adresse {2} ({3}…), qui n'est pas suivie : tes swaps faits là-bas n'apparaissent pas.", d.count, d.count > 1 ? "s" : "", d.label, d.address.slice(0, 10)),
          pages: ["dashboard", "transactions", "wallets"],
          // ajout immédiat ; la synchronisation de l'adresse continue en arrière-plan
          action: { label: tr("Ajouter mon adresse {0}", d.label), run: async () => { const w = await app.addWallet({ name: d.address.startsWith("0x") ? `${d.label} ${d.address.slice(0, 6)}…${d.address.slice(-4)}` : `Keplr · ${d.label}`, network: d.network, address: d.address }); void app.syncWallet(w.id).catch(orRecord("alerts.tsx:110", undefined)); return { to: `wallets/w/${w.id}` }; } },
          link: { label: "Voir", to: `wallets/add/${d.address}` },
        });
      }
    });
    await safe(async () => {
    // Le strict important : une coupure de réseau (plusieurs wallets d'un coup, « error sending
    // request »…) = UNE notification, sans adresse web ; seule une vraie erreur propre à un wallet
    // a sa propre ligne. Un arrêt (à ta demande, ou lecture trop longue reprise ensuite) : rien.
    const NET = /error sending request|connexion impossible|failed to fetch|networkerror|load failed|dns error|connection (refused|reset|closed)|tcp connect|unreachable|injoignable|ne répond pas|timed? ?out|délai|HTTP 5\d\d/i;
    const net: { id: string; name: string; at: string }[] = [];
    for (const w of await app.repos.wallets.all()) {
      const st = await app.syncStatus(w.id);
      if (!st || st.ok || /arrêt|aborted|abort/i.test(st.message ?? "")) continue;
      if (NET.test(st.message ?? "")) { net.push({ id: w.id, name: w.name, at: st.at }); continue; }
      out.push({ id: `sync:${w.id}:${st.at}`, level: "warn", text: tr("{0} : dernière synchro en échec — {1}", w.name, tr(String(st.message ?? "").replace(/\s*\(https?:\/\/[^)]*\)/g, "")).slice(0, 160)), pages: ["dashboard"], link: { label: "Voir", to: `wallets/w/${w.id}` } });
    }
    if (net.length) {
      const last = net.map((n) => n.at).sort().at(-1)!;
      const names = [...new Set(net.map((n) => n.name.split(" · ")[0]))];
      // id = horodatage (chiffres) : fermée, elle ne revient que pour une coupure plus récente
      out.push({ id: `sync-net:${last.replace(/\D/g, "").slice(0, 12)}`, level: "warn",
        text: net.length === 1
          ? tr("{0} n'a pas pu être lu à la dernière synchro (connexion impossible). Ça se règle à la prochaine synchro.", names[0])
          : tr("{0} wallets n'ont pas pu être lus à la dernière synchro (connexion impossible : réseau coupé ou appli en arrière-plan) : {1}. Ça se règle à la prochaine synchro.", net.length, names.slice(0, 4).join(", ") + (names.length > 4 ? "…" : "")),
        pages: ["dashboard"], link: { label: "Voir", to: `wallets/w/${net[0]!.id}` } });
    }
    });
    // sauvegarde réussie sur cet appareil (3 jours) : confirmation dans la cloche
    {
      const b = lastBackupDone();
      if (b && Date.now() - Date.parse(b.at) < 3 * 86400000) {
        const when = new Date(b.at).toLocaleString(locale(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
        out.push({ id: `backup-done:${b.at}`, level: "info", pages: ["dashboard"], text: tr("Sauvegarde réalisée le {0} : {1} ({2} Mo).", when, b.name, b.mo) });
      }
    }
    // nouvelle version d'Orbit (vérifiée une fois par jour, réglable dans Réglages)
    const up = s.update_check !== "0" ? availableUpdate() : null;
    if (up) out.push({ id: `update:${up.latest}`, level: "info", pages: ["dashboard"], text: updateText(up), link: { label: "Voir", to: "settings/version" }, action: { label: tr("Voir et installer"), run: () => openUpdateDialog() } });
    // page « Atelier » : signalée une seule fois, jamais à qui n'a encore rien dans Orbit
    if (s.workshop_seen !== "1" && (await app.repos.wallets.all()).length) out.push({ id: "workshop:new", level: "info", pages: ["dashboard"], text: tr("Nouveau : l'Atelier montre ce qui arrive dans Orbit."), link: { label: "Voir", to: "atelier" } });
    // vote ouvert ET token détenu dans un wallet à moi : proposé une fois, jusqu'à la visite de l'Atelier
    const voice = await app.workshopVoice().catch(orRecord("alerts:vote", null));
    if (voice && s.workshop_vote_seen !== voice.opens) out.push({ id: `workshop-vote:${voice.opens.replace(/\D/g, "")}`, level: "info", pages: ["dashboard"], text: tr("Tu détiens du {0} : choisis la prochaine nouveauté d'Orbit, jusqu'au {1}.", voice.symbol, new Date(voice.closes).toLocaleDateString(locale(), { day: "numeric", month: "long" })), link: { label: tr("Voter"), to: "atelier" } });
    // réseaux (L2) illisibles sans clé gratuite : une seule notification, la clé s'ajoute sans quitter Orbit
    {
      const need = new Map<KeyKind, Wallet[]>();
      for (const w of (await app.repos.wallets.all()).filter((x) => x.address && !s[`wallet_closed:${x.id}`])) { const k = missingKey(w.network, s); if (k) need.set(k, [...(need.get(k) ?? []), w]); }
      const nets = [...new Set([...need.values()].flat().map((w) => EVM_CHAINS[w.network]!.label))];
      if (nets.length) out.push({ id: `free-key:${nets.join(",")}`, level: "warn", pages: ["dashboard", "wallets"], text: tr("{0} : une clé gratuite est nécessaire pour lire ce réseau.", nets.join(", ")),
        action: { label: tr("Obtenir la clé"), run: () => openKeyDialog([...need].map(([kind, l]) => ({ kind, wallets: l.map((w) => w.id) }))) } });
    }
    // clé enregistrée, mais réseau pas activé chez Alchemy (constaté à la dernière synchro) : la marche à suivre, en un appui
    {
      const shut: Wallet[] = [];
      for (const w of (await app.repos.wallets.all()).filter((x) => x.address && !s[`wallet_closed:${x.id}`])) if (keyClosed(s, await app.syncStatus(w.id))) shut.push(w);
      const nets = [...new Set(shut.map((w) => netLabel(w.network)))].join(", ");
      if (shut.length) out.push({ id: `key-closed:${nets}`, level: "warn", pages: ["dashboard", "wallets"], text: tr("{0} : ta clé Alchemy ne donne pas encore accès à ce réseau, la lecture est incomplète.", nets),
        action: { label: tr("Activer {0} sur ma clé", nets), run: () => openKeyDialog([{ kind: "alchemy", check: true, wallets: shut.map((w) => w.id) }]) } });
    }
    void navigate;
    // une notification fermée ne revient pas ; elle ne réapparaît que si quelque chose de NOUVEAU
    // apparaît (un token de plus dans la liste, un nombre plus grand) — voir dismissedEnough()
    const seen = new Set<string>();
    return out.filter((a) => !dismissedEnough(a.id, s) && !seen.has(a.text) && (seen.add(a.text), true));
  }, [], { heavy: true }); // calcul lourd : rafraîchi à la fin d'une synchro, pas pendant
}


/**
 * Identifiant « préfixe:contenu ». Contenu numérique (un nombre) : masquée tant qu'il ne
 * dépasse pas le nombre déjà fermé. Contenu en liste (« atom,osmo ») : masquée tant qu'aucun
 * élément nouveau n'apparaît. Sinon : masquée si cet identifiant exact a été fermé.
 */
function splitId(id: string): { prefix: string; rest: string } {
  const i = id.lastIndexOf(":");
  return i < 0 ? { prefix: id, rest: "" } : { prefix: id.slice(0, i), rest: id.slice(i + 1) };
}
function dismissedEnough(id: string, s: Record<string, string | undefined>): boolean {
  if (s[`alert_dismissed:${id}`] === "1") return true;
  const { prefix, rest } = splitId(id);
  const seen = s[`alert_dismissed_items:${prefix}`];
  if (!seen || !rest) return false;
  if (/^\d+$/.test(rest)) return Number(rest) <= Number(seen);
  const known = new Set(seen.split(","));
  return rest.split(",").every((x) => known.has(x));
}
/** Ferme une notification : retient son contenu (nombre ou éléments). */
export function dismissKeys(id: string, s: Record<string, string | undefined>): [string, string][] {
  const { prefix, rest } = splitId(id);
  const out: [string, string][] = [[`alert_dismissed:${id}`, "1"]];
  if (rest && /^\d+$/.test(rest)) out.push([`alert_dismissed_items:${prefix}`, String(Math.max(Number(rest), Number(s[`alert_dismissed_items:${prefix}`] || "0")))]);
  else if (rest && !id.startsWith("backup:")) out.push([`alert_dismissed_items:${prefix}`, [...new Set([...(s[`alert_dismissed_items:${prefix}`] || "").split(",").filter(Boolean), ...rest.split(",")])].join(",")]);
  return out;
}

/** Où régler une notification. Aucune destination par défaut : mener à une page sans rapport est pire que ne pas mener. */
function target(a: Alert): string | null {
  return a.link?.to ?? a.links?.[0]?.to ?? (a.id.startsWith("backup:") ? "settings/sauvegarde" : null);
}

/**
 * Cloche des notifications : discrète, dans la barre latérale. Un compteur, un panneau
 * dépliable ; un clic sur une notification mène là où la régler ; × la ferme pour de bon.
 */
export function NotificationBell() {
  const { app, navigate } = useApp();
  const alerts = useAlerts();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => alerts.reload();
    window.addEventListener(UPDATE_EVENT, on);
    window.addEventListener(BACKUP_DONE_EVENT, on);
    return () => { window.removeEventListener(UPDATE_EVENT, on); window.removeEventListener(BACKUP_DONE_EVENT, on); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // clic ailleurs ou Échap : le panneau se ferme
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { const t = e.target as HTMLElement; if (!t.closest?.(".bell-panel, .bell")) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  const [busy, setBusy] = useState<string | null>(null);
  // fermée = disparaît tout de suite (le recalcul des notifications peut attendre la fin d'une synchro)
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const list = (alerts.data ?? []).filter((a) => !closed.has(a.id));
  const urgent = list.some((a) => a.level === "error");
  const { toast } = useApp();
  const open_ = (to: string) => { setOpen(false); navigate(to); };
  const go = (a: Alert) => { const t = target(a); if (t) open_(t); };
  // messages déjà passés à l'écran (ils disparaissent seuls) : relisibles ici
  const [, bump] = useState(0);
  useEffect(() => onToastLog(() => bump((n) => n + 1)), []);
  const past = toastLog();
  const dismiss = async (a: Alert, st: Record<string, string | undefined>) => {
    await a.onDismiss?.();
    for (const [k, v] of dismissKeys(a.id, st)) await app.setSetting(k, v);
  };
  // « Tout effacer » : les notifications glissent, « Tout est effacé » s'affiche, puis le panneau se ferme. Les
  // enregistrements attendent la fin du mouvement (ils relancent des calculs, qui le feraient saccader).
  const [clearing, setClearing] = useState<"" | "out" | "leave">("");
  const [doneAt, setDoneAt] = useState(12);
  const clearAll = async () => {
    if (clearing) return;
    const all = list, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // confirmation au milieu de la partie visible du panneau
    setDoneAt(Math.max(12, ((document.querySelector(".bell-panel")?.clientHeight ?? 150) - 130) / 2));
    setClearing("out");
    await pause(calm ? 700 : 1050);
    setClearing("leave");
    if (!calm) await pause(240);
    setOpen(false); setClearing("");
    setClosed((c) => new Set([...c, ...all.map((a) => a.id)]));
    clearToastLog();
    const st = await app.settings();
    for (const a of all) await dismiss(a, st).catch(() => {});
    alerts.reload();
  };
  return (
    <div className="bell-wrap">
      <button className={"bell" + (open ? " on" : "")} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={tr("Notifications : {0}", list.length)} title={tr("Notifications")}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        <span>{tr("Notifications")}</span>
        {list.length > 0 && !clearing && <span className={"bell-count" + (urgent ? " urgent" : "")}>{list.length}</span>}
      </button>
      {open && createPortal(
        <>
        <div className={"bell-dim" + (clearing === "leave" ? " leave" : "")} aria-hidden="true" onClick={() => setOpen(false)} />
        <div className={"bell-panel" + (clearing ? " clearing" : "") + (clearing === "leave" ? " leave" : "")} role="dialog" aria-label={tr("Notifications")}>
          {clearing && <div className="bell-done" role="status" style={{ top: doneAt }}><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5" opacity="0.35" /><path className="bell-tick" pathLength={1} d="M7.5 12.4l3 3 6-6.6" /></svg><strong>{tr("Tout est effacé")}</strong></div>}
          <div className="bell-head">
            <strong>{tr("Notifications")}</strong>
            {(list.length > 0 || past.length > 0) && <button className="btn btn-sm" onClick={() => void clearAll()}>{tr("Tout effacer")}</button>}
            <button className="bell-x" aria-label={tr("Fermer")} onClick={() => setOpen(false)}>×</button>
          </div>
          {list.length === 0 && !past.length ? <p className="muted" style={{ margin: 0, fontSize: 13 }}>{tr("Rien à signaler.")}</p> : list.map((a, i) => (
            <div key={a.id} className={"bell-item" + (a.level === "error" ? " error" : "")} style={clearing ? { transitionDelay: `${Math.min(i, 7) * 35}ms` } : undefined}>
              <button className="bell-text" onClick={() => go(a)} disabled={!target(a)} title={target(a) ? tr("Aller régler ce point") : undefined}>{tr(a.text)}</button>
              <div className="btn-row" style={{ gap: 6 }}>
                {a.action && <button className="btn btn-sm" disabled={busy === a.id} onClick={async () => {
                  setBusy(a.id);
                  try {
                    const r = await a.action!.run();
                    if (/^(free-key|key-closed):/.test(a.id)) { setOpen(false); return; }
                    // tokens masqués : la notification part tout de suite, sans attendre le nouveau calcul du portefeuille
                    if (a.id.startsWith("spam:")) { setClosed((c) => new Set([...c, a.id])); toast(tr("Tokens masqués : ils ne comptent plus nulle part.")); alerts.reload(); return; }
                    // toujours un retour visible : le résultat, et le sujet concerné à l'écran
                    toast(typeof r === "string" ? r : tr("{0} : fait", a.action!.label));
                    alerts.reload();
                    const to = (r as { to?: string } | undefined)?.to;
                    if (to) open_(to);
                    else if (a.id.startsWith("unknown:")) go(a); // le reste à identifier est listé là
                  } catch (e) { toast((e as Error).message, true); } finally { setBusy(null); }
                }}>{busy === a.id ? "…" : a.action.label}</button>}
                {a.links?.map((l) => <button key={l.to} className="btn btn-sm" onClick={() => open_(l.to)}>{l.label}</button>)}
                {!a.action && !a.links && target(a) && <button className="btn btn-sm" onClick={() => go(a)}>{tr(a.link?.label ?? "Voir")}</button>}
              </div>
              <button className="bell-x" aria-label={tr("Fermer cette notification")} title={tr("Ne plus afficher")} onClick={async () => { setClosed((c) => new Set([...c, a.id])); await dismiss(a, await app.settings()); alerts.reload(); }}>×</button>
            </div>
          ))}
          {past.length > 0 && (
            <div className="bell-past">
              <div className="bell-past-head"><span>{tr("Messages récents")}</span><button className="link-btn" onClick={() => clearToastLog()}>{tr("Effacer")}</button></div>
              {past.map((m) => (
                <div key={m.id} className={"bell-past-item" + (m.error ? " error" : "")}>
                  <span className="faint">{new Date(m.at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</span>
                  <span>{tr(m.text)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        </>,
        document.body,
      )}
    </div>
  );
}
