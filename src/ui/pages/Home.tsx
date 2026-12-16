import { useUiPref } from "../ui-prefs";
import { NolusLeases } from "../nolus-leases";
import { memo, useEffect, useState, type ComponentType } from "react";
import { useApp, useData } from "../context";
import { PageSkeleton } from "../components";
import { relative } from "../format";
import { useReorder } from "../reorder";
import { StakingStatus } from "../staking-status";
import { DashKpis, DashEvolution, DashAllocation, DashEmpty } from "./Dashboard";
import { Portfolio } from "./Portfolio";
import { RewardsChart, PerfDetails } from "./Performance";
import { tr } from "../i18n";

/**
 * ACCUEIL : une seule page (ancien Dashboard + Portfolio + Performance). Les widgets restent tels
 * quels ; leur ordre se choisit à la main — poignée tenue 0,75 s puis glisser (téléphone), ou poignée ⠿ à
 * la souris (PC) — et il est retenu (réglage `home_order`). Une seule colonne : rien ne se
 * déplace sur le côté.
 */
// memo : saisir / lâcher un bloc redessine l'accueil, mais PAS le contenu des blocs (graphiques…)
const WIDGETS: Record<string, { label: string; C: ComponentType }> = {
  kpis: { label: tr("Chiffres clés"), C: memo(DashKpis) },
  evolution: { label: tr("Évolution"), C: memo(DashEvolution) },
  tokens: { label: tr("Tes tokens"), C: memo(() => <Portfolio widget />) },
  staking: { label: tr("Ton staking"), C: memo(() => <StakingStatus />) },
  rewards: { label: tr("Rewards par mois"), C: memo(RewardsChart) },
  leases: { label: tr("Leases Nolus"), C: memo(NolusLeases) },
  allocation: { label: tr("Répartition"), C: memo(DashAllocation) },
  details: { label: tr("Détails et réglages"), C: memo(PerfDetails) },
};
const TOUCH = typeof matchMedia !== "undefined" && (matchMedia("(hover: none)").matches || matchMedia("(pointer: coarse)").matches);
export const HOME_DEFAULT = ["kpis", "evolution", "tokens", "staking", "rewards", "allocation", "details"];
/** Blocs facultatifs : seulement pour ceux qui en ont l'usage (ex. leases Nolus), jamais par défaut. */
const OPTIONAL = new Set(["leases"]);

/** Ordre retenu, nettoyé : widgets inconnus retirés, nouveaux widgets ajoutés à la fin. */
export function homeOrder(saved: string | undefined, extra: string[] = []): string[] {
  const known = (saved ?? "").split(",").filter((id) => id in WIDGETS && (!OPTIONAL.has(id) || extra.includes(id)));
  const out = [...new Set([...known, ...HOME_DEFAULT])];
  // bloc facultatif nouvellement utile : placé après « Ton staking »
  for (const id of extra) if (!out.includes(id)) out.splice(out.includes("staking") ? out.indexOf("staking") + 1 : out.length, 0, id);
  return out;
}

export function Home({ focus }: { focus?: string } = {}) {
  const { app } = useApp();
  const dash = useData(() => app.dashboard());
  const st = useData(() => app.settings());
  const [preview, setPreview] = useState<string[] | null>(null);
  // « Leases Nolus » : seulement si tu as (eu) au moins un lease
  const leases = useData(() => app.nolusLeases());
  const extra = leases.data?.length ? ["leases"] : [];
  const ready = !!st.data;
  const ro = useReorder({
    onPreview: setPreview,
    onCommit: async (ids) => {
      // « Ton staking » masqué (intégré à la vue Staking) : il garde sa place dans l'ordre enregistré
      const full = preview ?? homeOrder(st.data?.home_order, extra);
      if (!ids.includes("staking") && full.includes("staking")) { const after = full[full.indexOf("staking") - 1]; ids = [...ids]; ids.splice(after ? ids.indexOf(after) + 1 : 0, 0, "staking"); }
      // l'ordre affiché EST le nouvel ordre : enregistré sans rien recalculer ni rafraîchir ailleurs
      setPreview(ids); await app.setSetting("home_order", ids.join(","), { silent: true });
    },
    // un appui long dans un graphique, un champ ou la liste des tokens (menu au doigt) ne déplace pas le widget
    ignore: ".mbars-plot, .chart, .brush, input, select, textarea, .portfolio-table tbody, .menu-panel, .alloc",
  });
  // lien vers un bloc (notification, ancien lien #/portfolio ou #/performance) : on y descend
  useEffect(() => {
    if (!ready || !focus || !(focus in WIDGETS)) return;
    const t = setTimeout(() => document.querySelector(`.home-widget[data-rid="${focus}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    return () => clearTimeout(t);
  }, [ready, focus]);
  // l'ordre retenu est lu avant d'afficher : jamais l'ordre par défaut un instant, puis le tien ;
  // les widgets, eux, s'affichent sans attendre les chiffres (chacun a son propre chargement)
  // (avant tout « return » : un hook ne doit jamais être sauté)
  const stakingMerged = useUiPref("portfolio_view", (st.data as Record<string, string | undefined> | null)?.portfolio_view) === "staking";
  useEffect(() => { if (preview && !ro.dragId && st.data?.home_order === preview.join(",")) setPreview(null); }, [st.data, preview, ro.dragId]);
  if (!st.data) return <PageSkeleton />;
  if (dash.error) return <div className="page"><div className="notice error">{tr(dash.error.message)}</div></div>;
  const ps = app.priceStatus();
  // vue « Staking » de « Tes tokens » : « Ton staking » y est déjà, intégré — pas de doublon
  const order = (preview ?? homeOrder(st.data?.home_order, extra)).filter((id) => !(stakingMerged && id === "staking"));
  return (
    <div className="page dash-page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{tr("Ton portefeuille")}</h1>
          {/* l'état seulement ; l'aide pour déplacer un bloc est sur sa barre (infobulle) */}
          <p className="page-sub">{tr("Prix ")}{ps.lastSuccess ? tr("mis à jour {0}", relative(ps.lastSuccess)) : tr("en cours de chargement")}</p>
        </div>
      </div>
      {dash.data && dash.data.report.positions.length === 0 ? <DashEmpty /> : (
        <div className={"home-widgets" + (TOUCH ? " touch" : "")} data-reorder>
          {order.map((id) => {
            const w = WIDGETS[id]!;
            return (
              <div key={id} className={"home-widget" + (ro.dragId === id ? " dragging" : "")} {...ro.item(id)} aria-label={w.label}>
                <span className="home-grip" title={TOUCH ? tr("Garde le doigt un instant ici, puis glisse pour déplacer « {0} »", w.label) : tr("Glisser pour déplacer « {0} »", w.label)} aria-hidden="true" {...ro.grip(id)}>⠿</span>
                <w.C />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
