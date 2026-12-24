import { useEffect, useRef, useState } from "react";
import { useApp, useData } from "./context";
import { Modal, Spinner } from "./components";
import { tr } from "./i18n";
import { IN_APP } from "./save-file";
import { KEY_NAME, KEY_NETS, KEY_SITE, keyIn, keySetting, netLabel, stuckWallets, type KeyKind } from "./free-key-core";

const OPEN = "orbit:free-key";
type Ask = { kind: KeyKind; /** réseau lisible sans clé, où elle aide seulement */ optional?: string; /** clé déjà enregistrée : vérifier seulement les réseaux qu'elle ouvre */ check?: boolean; /** wallets à lire dès que la clé marche */ wallets?: string[] };
/** Ouvre la fenêtre « clé gratuite » (une demande à la fois, l'une après l'autre). */
export const openKeyDialog = (list: Ask[]) => { window.dispatchEvent(new CustomEvent<Ask[]>(OPEN, { detail: list })); };

const ANDROID = IN_APP && /android/i.test(navigator.userAgent);
/** Page du service, par-dessus Orbit sur téléphone (navigateur intégré), dans le navigateur sur ordinateur. */
export async function openSite(kind: KeyKind) {
  const url = KEY_SITE[kind];
  if (!IN_APP) { window.open(url, "_blank", "noopener,noreferrer"); return; }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  try { await openUrl(url, "inAppBrowser"); } catch { await openUrl(url); }
}
/** Texte copié depuis `since`, seulement s'il ressemble à une clé (filtré par Android lui-même). */
async function copied(kind: KeyKind, since: number): Promise<string> {
  if (ANDROID) {
    const { invoke } = await import("@tauri-apps/api/core");
    return ((await invoke("plugin:keepalive|copied_key", { kind, since })) as { text?: string } | undefined)?.text ?? "";
  }
  return "";
}

/** Fenêtre montée une fois dans App. */
export function KeyDialog() {
  const { app, toast, demo } = useApp();
  const s = useData(() => app.settings());
  const list = useData(() => app.repos.wallets.all());
  const [queue, setQueue] = useState<Ask[]>([]);
  const [text, setText] = useState("");
  const [since, setSince] = useState(0);
  const [guess, setGuess] = useState<string | null>(null);
  const [state, setState] = useState<"" | "busy" | "ok" | "closed">("");
  /** réseaux de l'utilisateur que la clé n'ouvre pas encore */
  const [closed, setClosed] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const tried = useRef("");
  const ask = queue[0];
  const reset = () => { setText(""); setSince(0); setGuess(null); setState(""); setErr(null); setClosed([]); tried.current = ""; };
  useEffect(() => {
    const on = (e: Event) => { reset(); setQueue((e as CustomEvent<Ask[]>).detail); };
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
  const next = () => { reset(); setQueue((q) => q.slice(1)); };

  const save = async (key: string) => {
    if (!ask || state || !key.trim()) return;
    tried.current = key; setGuess(null); setErr(null); setState("busy");
    const r = await app.setFreeKey(keySetting(ask.kind), key).catch(() => "silent" as const);
    if (r === "refused") { setState(""); setErr(tr("Clé refusée par le service : vérifie que tu l'as copiée en entier")); return; }
    if (r === "silent") toast(tr("Clé enregistrée, mais le service ne répond pas pour le moment"));
    setText(""); await verify(ask.kind);
  };
  /** La clé peut marcher sans ouvrir tous les réseaux de l'utilisateur : dit tout de suite, avec la marche à suivre. */
  const verify = async (k: KeyKind) => {
    setState("busy");
    const nets = k === "alchemy" ? [...new Set((await app.repos.wallets.all()).filter((w) => w.address && KEY_NETS.alchemy.includes(w.network)).map((w) => w.network))] : [];
    const shut = nets.length ? await app.alchemyClosed(nets).catch(() => []) : [];
    setClosed(shut); setState(shut.length ? "closed" : "ok");
  };
  const verifyRef = useRef(verify); verifyRef.current = verify;
  useEffect(() => { if (ask?.check) void verifyRef.current(ask.kind); }, [ask]);
  const saveRef = useRef(save); saveRef.current = save;
  const found = (t: string) => {
    if (!ask) return;
    const k = keyIn(ask.kind, t);
    if (!k || k.key === tried.current) return;
    if (k.sure) void saveRef.current(k.key); else setGuess(k.key);
  };
  const foundRef = useRef(found); foundRef.current = found;
  // après « Créer ma clé » : la clé copiée est reconnue dès le retour dans Orbit
  const kind = ask?.kind;
  useEffect(() => {
    if (!kind || !since || state) return;
    const look = () => { if (document.visibilityState === "visible") copied(kind, since).then((t) => { if (t) foundRef.current(t); }).catch(() => {}); };
    const every = setInterval(look, 1200);
    return () => clearInterval(every);
  }, [kind, since, state]);

  if (!ask || demo) return null;
  const name = KEY_NAME[ask.kind], nets = ask.optional ? ask.optional : ask.kind === "alchemy" ? "Base" : "Arbitrum, Optimism, Scroll, Unichain";
  const wallets = [...new Set([...(ask.wallets ?? []), ...stuckWallets(ask.kind, list.data ?? [], s.data ?? {})])];
  const done = state === "ok";
  if (state === "closed") {
    const names = closed.map(netLabel).join(", ");
    return (
      <Modal title={tr("Active {0} sur ta clé", names)} onClose={next} foot={<>
        <button className="btn" onClick={next}>{tr("Plus tard")}</button>
        <button className="btn btn-primary" onClick={() => void verify(ask.kind)}>{tr("C'est fait, vérifier")}</button>
      </>}>
        <div className="free-key">
          <p style={{ margin: 0 }}>{tr("Ta clé est bonne, mais Alchemy demande d'activer chaque réseau. Il manque : {0}.", names)}</p>
          <ol>
            <li>{tr("Touche « Ouvrir Alchemy » et ouvre ton app.")}</li>
            <li>{tr("Dans la page « Endpoints » (ou « Networks »), active : {0}.", closed.map((n) => `${netLabel(n)} Mainnet`).join(", "))}</li>
            <li>{tr("Reviens ici : la clé reste la même.")}</li>
          </ol>
          <button className="btn" onClick={() => void openSite(ask.kind).catch((e: Error) => toast(e.message, true))}>{tr("Ouvrir Alchemy")}</button>
        </div>
      </Modal>
    );
  }
  if (ask.check && !done) return <Modal title={tr("Vérification de ta clé")} onClose={next} foot={<button className="btn" onClick={next}>{tr("Fermer")}</button>}><Spinner /></Modal>;
  return (
    <Modal title={done ? (ask.check ? tr("Aucun réseau bloqué sur ta clé") : tr("Clé enregistrée")) : tr("Une clé gratuite pour {0}", nets)} onClose={next}
      foot={done ? <>
        <button className="btn" onClick={next}>{tr("Fermer")}</button>
        {wallets.length > 0 && <button className="btn btn-primary" onClick={() => { for (const id of wallets) void app.syncOne(id).catch((e: Error) => toast(e.message, true)); next(); }}>{tr("Synchroniser maintenant")}</button>}
      </> : <button className="btn" onClick={next}>{tr("Plus tard")}</button>}>
      {done ? <p style={{ margin: 0 }}>{tr("Tu n'auras plus à y revenir : Orbit la garde, et ta sauvegarde aussi.")}</p> : (
        <div className="free-key">
          <p style={{ margin: 0 }}>{ask.optional ? tr("Facultatif : Orbit lit {1} sans clé, mais les serveurs publics refusent parfois. Avec un compte {0} gratuit, il peut aussi passer par ce service. Une seule fois, et sans aucun accès à tes cryptos.", name, ask.optional) : tr("Le service {0} demande un compte gratuit pour lire ces réseaux. Une seule fois, et sans aucun accès à tes cryptos.", name)}</p>
          <ol>
            <li>{ANDROID ? tr("Touche « Créer ma clé » : la page s'ouvre par-dessus Orbit.") : tr("Touche « Créer ma clé » : la page s'ouvre dans ton navigateur.")}</li>
            <li>{tr("Crée ton compte, puis copie la clé (« API key »).")}</li>
            <li>{ANDROID ? tr("Ferme la page : Orbit reconnaît la clé copiée.") : tr("Reviens ici et colle-la : elle s'enregistre toute seule.")}</li>
          </ol>
          {ask.kind === "blockscout" && <p className="faint" style={{ margin: 0, fontSize: 12 }}>{tr("Blockscout arrête Scroll le 6 janvier 2027 : après cette date, l'historique Scroll ne sera plus mis à jour.")}</p>}
          <button className="btn btn-primary" disabled={state === "busy"} onClick={() => { setSince(Date.now()); void openSite(ask.kind).catch((e: Error) => setErr(e.message)); }}>{tr("Créer ma clé")}</button>
          {guess && <div className="notice compact" role="status">{tr("Est-ce ta clé {0} ? {1}", name, `${guess.slice(0, 5)}…${guess.slice(-4)}`)}<div className="btn-row" style={{ marginTop: 8 }}><button className="btn btn-sm btn-primary" onClick={() => void save(guess)}>{tr("Oui, l'utiliser")}</button><button className="btn btn-sm" onClick={() => { tried.current = guess; setGuess(null); }}>{tr("Non")}</button></div></div>}
          <div className="btn-row">
            <input className="input mono" aria-label={tr("Clé {0}", name)} placeholder={tr("Coller la clé")} autoComplete="off" spellCheck={false} value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => { const k = keyIn(ask.kind, e.clipboardData.getData("text")); if (k) { e.preventDefault(); void save(k.key); } }} />
            <button className="btn" disabled={!text.trim() || state === "busy"} onClick={() => void save(keyIn(ask.kind, text)?.key ?? text)}>{state === "busy" ? <Spinner /> : tr("Enregistrer")}</button>
          </div>
          {err && <div className="notice error compact" role="alert">{err}</div>}
          {s.data?.[keySetting(ask.kind)] && <p className="faint" style={{ margin: 0, fontSize: 12 }}>{tr("Une clé est déjà enregistrée : la nouvelle la remplacera.")}</p>}
        </div>
      )}
    </Modal>
  );
}
