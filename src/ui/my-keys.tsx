import { useApp, useData } from "./context";
import { Modal } from "./components";
import { tr } from "./i18n";
import { openKeyDialog, openSite } from "./free-key";
import { KEY_NAME, keySetting, type KeyKind } from "./free-key-core";

const NETS: Record<KeyKind, string> = { blockscout: "Arbitrum, Optimism, Scroll, Unichain, et aussi Ethereum", alchemy: "Base, Solana plus rapide, et secours pour Ethereum, Arbitrum, Optimism, Scroll et Unichain" };

/** Les clés gratuites enregistrées : la retrouver, retourner sur le site, la remplacer. Même liste dans Wallets et dans Réglages. */
export function KeyRows({ onLeave }: { onLeave?: () => void }) {
  const { app, toast, demo } = useApp();
  const s = useData(() => app.settings());
  return (
    <div className="rows my-keys">
      {(["blockscout", "alchemy"] as const).map((k) => {
        const key = s.data?.[keySetting(k)]?.trim();
        return (
          <div className="row" key={k} data-key={k} style={{ flexWrap: "wrap" }}>
            <div className="grow" style={{ minWidth: 190 }}>
              <div style={{ fontWeight: 600 }}>{KEY_NAME[k]}{key ? " ✓" : ""}</div>
              <div className="muted" style={{ fontSize: 13 }}>{tr(NETS[k])}</div>
              <div className="faint" style={{ fontSize: 12 }}>{key ? tr("Enregistrée, finit par {0}", key.slice(-4)) : tr("Pas encore de clé")}</div>
            </div>
            <div className="btn-row">
              {key && <button className="btn btn-sm" onClick={() => void navigator.clipboard.writeText(key).then(() => toast(tr("Clé copiée")), () => toast(tr("Copie impossible"), true))}>{tr("Copier")}</button>}
              {key && <button className="btn btn-sm" onClick={() => void openSite(k).catch((e: Error) => toast(e.message, true))}>{tr("Ouvrir le site")}</button>}
              {key && k === "alchemy" && <button className="btn btn-sm" disabled={demo} onClick={() => { onLeave?.(); openKeyDialog([{ kind: k, check: true }]); }}>{tr("Vérifier mes réseaux")}</button>}
              <button className={"btn btn-sm" + (key ? "" : " btn-primary")} disabled={demo} onClick={() => { onLeave?.(); openKeyDialog([{ kind: k }]); }}>{key ? tr("Remplacer") : tr("Obtenir une clé")}</button>
              {key && <button className="btn btn-sm btn-ghost btn-danger" disabled={demo} onClick={async () => {
                if (!confirm(tr("Supprimer cette clé ? Les réseaux qui l'exigent ne seront plus lus tant que tu n'en remets pas une."))) return;
                await app.setFreeKey(keySetting(k), ""); s.reload(); toast(tr("Clé supprimée"));
              }}>{tr("Supprimer")}</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MyKeys({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={tr("Mes clés gratuites")} onClose={onClose} foot={<button className="btn" onClick={onClose}>{tr("Fermer")}</button>}>
      <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>{tr("Une seule clé par service, pour tous tes wallets. Ethereum fonctionne sans clé.")}</p>
      <KeyRows onLeave={onClose} />
    </Modal>
  );
}
