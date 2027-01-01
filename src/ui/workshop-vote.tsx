import { useEffect, useRef, useState } from "react";
import { Dec } from "../core/decimal/decimal";
import type { WorkshopItem, WorkshopVote } from "../core/workshop";
import { finalTally, type VoteTally } from "../core/workshop-vote";
import { readVote, type VoteState } from "../services/workshop-vote";
import { Icon, knownIcon, Modal, Spinner } from "./components";
import { useApp, useData } from "./context";
import { displayNumber, lang, locale, tr } from "./i18n";
import { hueOf, tie } from "./pages/Atelier";

/** Montant de l'envoi : la plus petite unité d'ATOM. Le point est compris par tous les wallets. */
const AMOUNT = "0.000001";
const voices = (d: Dec) => displayNumber(Number(d.toFixed(d.lt(10) ? 2 : 0)));
/** Entier : « 44 % » ; une petite part n'est jamais affichée comme nulle. */
const percent = (x: Dec) => { const p = Number(x.mul(100).toFixed(2)); return `${p > 0 && p < 1 ? "< 1" : Math.round(p)}\u00a0%`; };
const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "long" });
const titleOf = (x: WorkshopItem) => tie(lang() === "en" ? x.titleEn : x.title);
const Orb = ({ x, size = 21 }: { x: WorkshopItem; size?: number }) => <span className="ws-orb" aria-hidden="true"><Icon name={knownIcon(x.icon) ? x.icon! : "bulb"} size={size} /></span>;
const hue = (x: WorkshopItem) => ({ "--hue": hueOf(x) }) as React.CSSProperties;

/** Classement des idées, et vote des détenteurs. Rien n'est lu tant que la page n'est pas ouverte. */
export function VoteBoard({ vote, items }: { vote: WorkshopVote; items: WorkshopItem[] }) {
  const { app } = useApp();
  const [live, setLive] = useState<VoteState | null>(null), [error, setError] = useState<string | null>(null), [voting, setVoting] = useState(false);
  const wallets = useData(() => app.repos.wallets.all());
  const now = Date.now(), before = now < Date.parse(vote.opens), closed = now > Date.parse(vote.closes), over = !!vote.result;
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const read = async () => {
    setError(null);
    try { const s = await readVote((u, i) => app.fetchPublic(u, i), vote, items); if (alive.current) setLive(s); return s; } catch (e) { if (alive.current) setError((e as Error).message); return null; }
  };
  useEffect(() => { if (!over) void read(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const t: VoteTally | null = over ? finalTally(vote, items) : live, byId = new Map(items.map((i) => [i.id, i]));
  const mine = (wallets.data ?? []).filter((w) => w.isOwned !== false && w.network === "cosmoshub" && w.address && live?.holders.get(w.address)?.isPos()).map((w) => ({ name: w.name, address: w.address!, votes: live!.holders.get(w.address!)! }));
  const total = Dec.sum(mine.map((m) => m.votes)), picked = new Set(mine.flatMap((m) => live?.choice.get(m.address) ?? []));
  return (
    <section className="ws-block" data-vote>
      <h2 className="ws-title">{tr("Classement")} {t && <span className="faint">{tr("{0} voix", voices(t.total))}</span>}</h2>
      <p className="ws-when">{over ? tr("Résultat du vote") : closed ? tr("Vote terminé, décompte en cours de vérification") : before ? tr("Le vote ouvre le {0}", day(vote.opens)) : tr("Vote ouvert jusqu'au {0}", day(vote.closes))}</p>
      {!t && !error && <p className="muted ws-wait"><Spinner /> {tr("Lecture du vote sur la blockchain…")}</p>}
      {error && !t && <div className="notice"><p>{tr(error)}</p><button className="btn btn-sm" onClick={() => void read()}>{tr("Réessayer")}</button></div>}
      {t && <ol className="ws-rank">{t.rows.map((r, i) => { const x = byId.get(r.id)!; return (
        <li key={r.id} style={hue(x)} className={i === 0 && r.votes.isPos() ? "first" : ""}>
          <b>{i + 1}</b><Orb x={x} />
          <div><h3><span>{titleOf(x)}</span><small>{percent(r.share)}</small></h3>
            <div className="ws-bar"><i style={{ width: `${r.share.mul(100).toFixed(1)}%` }} /></div>
            <p>{tr("{0} voix", voices(r.votes))}{picked.has(r.id) && <> · <strong>{tr("ton vote")}</strong></>}</p></div>
        </li>); })}</ol>}
      {live && !live.sure && !over && <p className="faint ws-small">{tr("Un seul serveur a répondu : il peut manquer des votes.")}</p>}
      {live && !before && !closed && !over && (mine.length
        ? <><p className="ws-mine">{tr("Tu as {0} voix", voices(total))}</p><button className="btn btn-primary ws-go" onClick={() => setVoting(true)}>{picked.size ? tr("Changer mon vote") : tr("Voter")}</button></>
        : <p className="muted ws-mine">{tr("Pour voter, il faut détenir du {0} sur un wallet Cosmos Hub ajouté dans Orbit.", vote.symbol)}</p>)}
      <p className="faint ws-small">{tr("1 {0} = 1 voix, comptée sur la blockchain. L'idée en tête à la clôture passe en premier, après les corrections et les calculs.", vote.symbol)} {tr("{0} est créé par l'auteur d'Orbit, qui en perçoit des frais et ne vote pas. Orbit reste gratuit sans en détenir.", vote.symbol)}</p>
      {voting && <VoteDialog vote={vote} items={items.filter((i) => i.n && i.status === "idea")} mine={mine} current={[...picked][0]} read={read} onClose={() => setVoting(false)} />}
    </section>
  );
}

/** Page d'un token : rappel discret, seulement s'il donne des voix dans un vote ouvert (wallets à moi). */
export function VoteHint({ asset }: { asset: string }) {
  const { app, navigate } = useApp(), v = useData(() => app.workshopVoice());
  if (!v.data?.assets.includes(asset)) return null;
  return <section className="ws-hint"><div><strong>{tr("Tu as {0} voix", voices(v.data.votes))}</strong><p>{tr("Choisis la prochaine nouveauté d'Orbit, jusqu'au {0}.", day(v.data.closes))}</p></div><button className="btn btn-primary" onClick={() => navigate("atelier")}>{tr("Voter")}</button></section>;
}

function CopyLine({ value, label }: { value: string; label: string }) {
  const { toast } = useApp(), [ok, setOk] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1600); } catch { toast(tr("Copie impossible"), true); } };
  return <div className="ws-copy"><span>{value}</span><button type="button" className="btn btn-sm" aria-label={`${tr("Copier")} : ${label}`} onClick={() => void copy()}>{ok ? <><Icon name="check" size={14} />{tr("Copié")}</> : tr("Copier")}</button></div>;
}

/** Trois écrans : choisir, envoyer depuis son wallet, vote reçu. */
function VoteDialog({ vote, items, mine, current, read, onClose }: { vote: WorkshopVote; items: WorkshopItem[]; mine: { name: string; address: string; votes: Dec }[]; current?: string; read: () => Promise<VoteState | null>; onClose: () => void }) {
  const [id, setId] = useState(current ?? ""), [step, setStep] = useState<"pick" | "send" | "done">("pick"), [look, setLook] = useState<"" | "busy" | "late">("");
  const [got, setGot] = useState(Dec.ZERO), open = useRef(true); useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  const x = items.find((i) => i.id === id);
  const check = async () => {
    setLook("busy");
    for (let k = 0; k < 12 && open.current; k++) {
      const s = await read(), yes = s ? mine.filter((m) => s.choice.get(m.address) === id) : [];
      if (!open.current) return;
      if (yes.length) { setGot(Dec.sum(yes.map((m) => s!.holders.get(m.address) ?? Dec.ZERO))); setStep("done"); return; }
      await new Promise((f) => setTimeout(f, 5000));
    }
    if (open.current) setLook("late");
  };
  if (step === "done" && x) return (
    <Modal title={tr("Voter")} onClose={onClose}><div className="ws-ok"><i aria-hidden="true"><Icon name="check" size={40} /></i><h3>{tr("Vote reçu")}</h3><p>{tie(tr("{0} voix pour « {1} »", voices(got), titleOf(x)))}</p></div>
      <p className="muted ws-small">{tr("Garde tes {0} jusqu'à la clôture : tes voix suivent ce que tu détiens.", vote.symbol)}</p><button className="btn ws-go" style={{ marginTop: 16 }} onClick={onClose}>{tr("Fermer")}</button></Modal>);
  if (step === "send" && x) return (
    <Modal title={tr("Plus qu'un envoi")} onClose={onClose}>
      <p className="muted" style={{ margin: "0 0 14px" }}>{tr("Il prouve que le wallet est à toi. Orbit ne s'y connecte jamais.")}</p>
      <ol className="ws-steps">
        <li><div><h3>{tie(tr("Ouvre Keplr, touche « Envoyer »"))}</h3><p>{mine.length > 1 ? tr("Tes {1} sont sur plusieurs wallets : {0}. Chacun vote avec son propre envoi.", mine.map((m) => `${m.name} (${voices(m.votes)})`).join(", "), vote.symbol) : tie(tr("Envoie de l'ATOM depuis « {0} », le wallet qui détient tes {1}.", mine[0]?.name ?? "", vote.symbol))}</p></div></li>
        <li><div><h3>{tr("Colle cette adresse")}</h3><CopyLine value={vote.address} label={tr("Colle cette adresse")} /></div></li>
        <li><div><h3>{tr("Montant")}</h3><CopyLine value={AMOUNT} label={tr("Montant")} /><p>{tr("Le plus petit envoi possible. Ton wallet ajoute de petits frais de réseau.")}</p></div></li>
        <li><div><h3>{tr("Mémo, obligatoire")}</h3><CopyLine value={String(x.n)} label={tr("Mémo, obligatoire")} /></div></li>
      </ol>
      <button className="btn btn-primary ws-go" disabled={look === "busy"} onClick={() => void check()}>{look === "busy" ? <><Spinner /> {tr("Recherche de ton envoi…")}</> : tr("C'est envoyé")}</button>
      {look === "late" && <p className="notice" role="status">{tie(tr("Pas encore visible. Un envoi peut mettre une minute. Vérifie que le mémo est bien « {0} ».", x.n))}</p>}
      <p className="faint ws-small">{tr("Ton vote est public : on voit le wallet et son choix, jamais ton nom. Orbit ne demande aucune clé.")}</p>
    </Modal>);
  return (
    <Modal title={tr("Quelle idée en premier ?")} onClose={onClose}>
      <div className="ws-pick" role="radiogroup" aria-label={tr("Quelle idée en premier ?")}>{items.map((i) => (
        <button type="button" role="radio" key={i.id} aria-checked={id === i.id} style={hue(i)} onClick={() => setId(i.id)}><Orb x={i} /><span>{titleOf(i)}</span><i aria-hidden="true" /></button>))}</div>
      <button className="btn btn-primary ws-go" disabled={!x} onClick={() => setStep("send")}>{tr("Continuer")}</button>
    </Modal>);
}
