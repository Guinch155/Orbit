import { useEffect } from "react";
import { currentWorkshop, type WorkshopItem } from "../../core/workshop";
import { refreshWorkshop } from "../../services/platform-update";
import { Icon, knownIcon } from "../components";
import { useApp, useData } from "../context";
import { lang, locale, tr } from "../i18n";
import { openExternal } from "../open-external";
import { SUPPORT_TELEGRAM } from "../tip";
import { getFetch } from "../update-check";
import { VoteBoard } from "../workshop-vote";

/** ATELIER — ce qui arrive dans Orbit, lu dans la liste publique du dépôt (celle d'Orbit s'affiche tout de suite). */
const HUES = ["#7c5cff", "#e0a52d", "#3c9ad6", "#22b8a0", "#d6409f", "#ff7b39"];
export const hueOf = (x: WorkshopItem) => HUES[[...x.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % HUES.length]!;
/** jamais « : » ou « ! » seul en début de ligne */
export const tie = (s: string) => s.replace(/ ([:;!?»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");

/** Décor de l'en-tête : un soleil et trois planètes sur leurs orbites, dessin fixe. */
export const Orbits = () => (
  <svg viewBox="0 0 250 250" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="ws-sun" cx=".35" cy=".3"><stop stopColor="#fff" /><stop offset=".45" stopColor="#b9a6ff" /><stop offset="1" stopColor="#5b3fe0" /></radialGradient>
      <radialGradient id="ws-a" cx=".35" cy=".3"><stop stopColor="#ffe9b8" /><stop offset="1" stopColor="#d98a2b" /></radialGradient>
      <radialGradient id="ws-b" cx=".35" cy=".3"><stop stopColor="#c9f0ff" /><stop offset="1" stopColor="#2b86c4" /></radialGradient>
      <radialGradient id="ws-c" cx=".35" cy=".3"><stop stopColor="#ffd0ec" /><stop offset="1" stopColor="#c23a90" /></radialGradient>
    </defs>
    <g stroke="#9c8cff" strokeOpacity=".38"><circle cx="125" cy="125" r="48" /><circle cx="125" cy="125" r="80" strokeOpacity=".28" /><circle cx="125" cy="125" r="112" strokeOpacity=".18" /></g>
    <circle cx="125" cy="125" r="22" fill="url(#ws-sun)" /><circle cx="86" cy="97" r="7" fill="url(#ws-b)" /><circle cx="56" cy="165" r="9" fill="url(#ws-a)" /><circle cx="19" cy="90" r="6" fill="url(#ws-c)" />
  </svg>
);

export function Atelier() {
  const { app, demo } = useApp();
  const list = useData(async () => currentWorkshop((await app.settings()).workshop));
  useEffect(() => {
    void app.setSetting("workshop_seen", "1").catch(() => {}); // la cloche n'en parle plus
    if (!demo) void getFetch().then((f) => refreshWorkshop(app, f)).catch(() => {});
  }, [app, demo]);
  const opens = list.data?.vote?.opens;
  useEffect(() => { if (opens) void app.setSetting("workshop_vote_seen", opens).catch(() => {}); }, [app, opens]);
  const d = list.data, en = lang() === "en", of = (s: WorkshopItem["status"]) => d?.items.filter((x) => x.status === s) ?? [];
  const title = (x: WorkshopItem) => tie(en ? x.titleEn : x.title), text = (x: WorkshopItem) => tie(en ? x.textEn : x.text);
  const card = (x: WorkshopItem, now = false) => (
    <li key={x.id} className={"ws-card" + (now ? " now" : "")} style={{ "--hue": hueOf(x) } as React.CSSProperties}>
      <span className="ws-orb" aria-hidden="true"><Icon name={knownIcon(x.icon) ? x.icon! : "bulb"} size={now ? 27 : 21} /></span>
      <div><h3>{title(x)}</h3><p>{text(x)}</p></div>
    </li>
  );
  const vote = d?.vote, doing = of("doing"), ideas = of("idea").filter((x) => !vote || !x.n), done = of("done");
  return (
    <div className="page workshop">
      <header className="ws-hero"><Orbits /><div><h1>{tr("Atelier")}</h1><p>{vote ? tr("Les détenteurs de {0} choisissent la suite d'Orbit.", vote.symbol) : tr("Ce qui arrive dans Orbit.")}</p></div></header>
      {vote && <VoteBoard key={vote.address + vote.opens} vote={vote} items={d!.items} />}
      {doing.length > 0 && <section className="ws-block" data-status="doing"><h2 className="ws-title">{tr("En cours")}</h2><ul className="ws-grid">{doing.map((x) => card(x, true))}</ul></section>}
      {ideas.length > 0 && <section className="ws-block" data-status="idea"><h2 className="ws-title">{tr("Idées à venir")} <span className="faint">{ideas.length}</span></h2><ul className="ws-grid">{ideas.map((x) => card(x))}</ul></section>}
      {done.length > 0 && <section className="ws-block" data-status="done"><h2 className="ws-title">{tr("Déjà dans Orbit")}</h2><ul className="ws-done">{done.map((x) => (
        <li key={x.id}><span className="ws-tick" aria-hidden="true"><Icon name="check" size={15} /></span><div><strong>{title(x)}</strong><p>{text(x)}</p></div>{x.version && <span className="ws-v">V{x.version}</span>}</li>
      ))}</ul></section>}
      <section className="ws-ask">
        <div><h2>{tr("Et toi, il te manque quoi ?")}</h2><p>{tr("Écris-moi sur Telegram. Jamais de clé, de phrase secrète ni de sauvegarde.")}</p></div>
        <button className="btn btn-primary" onClick={() => void openExternal(`https://t.me/${SUPPORT_TELEGRAM}`)}><Icon name="send" size={18} />{tr("Proposer une idée")}</button>
      </section>
      {d && <p className="faint ws-note">{tie(tr("Une idée n'est pas une promesse : l'ordre peut changer, et les calculs passent toujours avant."))} <span className="ws-date">{tr("Liste mise à jour le {0}.", new Date(d.updated + "T12:00:00").toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" }))}</span></p>}
    </div>
  );
}
