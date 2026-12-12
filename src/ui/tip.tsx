import { useState } from "react";
import { useApp } from "./context";
import { Modal } from "./components";
import { qrSvg } from "./qr";
import { openExternal } from "./open-external";
import { tr } from "./i18n";

/** Support : Telegram de l'auteur (pseudo public, jamais le numéro). */
export const SUPPORT_TELEGRAM = "Guinch_Roze";

/**
 * Soutien facultatif : un petit « ♥ » discret à côté de la version, rien d'autre (aucune
 * fenêtre qui s'ouvre seule, aucun rappel). Adresses PUBLIQUES d'un wallet dédié aux tips,
 * sans lien avec les wallets personnels. Vides : rien n'est affiché.
 */
export const TIP_ADDRESSES: { id: string; token: string; network: string; address: string }[] = [
  { id: "atom", token: tr("ATOM ou hATOM"), network: tr("Cosmos Hub"), address: "cosmos1tn6qshm8h2thphu5sk3adgg9tc0kvmeje4u8xq" },
  { id: "eth", token: tr("ETH ou stETH"), network: "Ethereum", address: "0xa1D97C8Dd8c8Ca23ec6a909289B8c2cb0f431333" },
];
const tips = () => TIP_ADDRESSES.filter((t) => t.address);

export function TipLink({ onOpen }: { onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  if (!tips().length) return null;
  return (
    <>
      <button className="tip-link" onClick={() => { onOpen?.(); setOpen(true); }} title={tr("Soutenir Orbit par un don (facultatif)")} aria-label={tr("Soutenir Orbit")}>♥</button>
      {open && <TipModal onClose={() => setOpen(false)} />}
    </>
  );
}

function TipModal({ onClose }: { onClose: () => void }) {
  const { toast } = useApp();
  const [qr, setQr] = useState<string | null>(null);
  const copy = async (a: string) => { try { await navigator.clipboard.writeText(a); toast(tr("Adresse copiée")); } catch { toast(tr("Copie impossible"), true); } };
  return (
    <Modal title={tr("Soutenir Orbit par un don")} onClose={onClose} foot={<button className="btn" onClick={onClose}>{tr("Fermer")}</button>}>
      <p className="muted" style={{ marginTop: 0 }}>{tr("Orbit est gratuit et le restera. Si l'appli t'est utile, tu peux faire un don en crypto, du montant que tu veux : il aide à continuer de l'améliorer. Ce n'est jamais obligatoire.")}</p>
      <div className="tip-list">
        {tips().map((t) => (
          <div key={t.id} className="tip-row">
            <div className="tip-head"><strong>{t.token}</strong><span className="faint">{tr(" · à envoyer sur le réseau ")}{t.network}</span></div>
            <code className="tip-addr">{t.address}</code>
            <div className="btn-row" style={{ gap: 8 }}>
              <button className="btn btn-sm" onClick={() => copy(t.address)}>{tr("Copier l'adresse")}</button>
              <button className="btn btn-sm btn-ghost" onClick={() => setQr(qr === t.id ? null : t.id)}>{qr === t.id ? tr("Masquer le QR code") : tr("Afficher le QR code")}</button>
            </div>
            {qr === t.id && <div className="tip-qr" dangerouslySetInnerHTML={{ __html: qrSvg(t.address) }} />}
          </div>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 13 }}>{tr("Une question, un souci avec Orbit ? Contacte ")}<a href={`https://t.me/${SUPPORT_TELEGRAM}`} onClick={(e) => { e.preventDefault(); void openExternal(`https://t.me/${SUPPORT_TELEGRAM}`); }}><strong>@{SUPPORT_TELEGRAM}</strong></a>{tr(" sur Telegram.")}</p>
      <p className="faint" style={{ fontSize: 12, marginBottom: 0 }}>{tr("Important : envoie ton don uniquement sur le réseau indiqué (")}{tips().map((t) => tr("{0} sur {1}", t.token, t.network)).join(", ")}{tr(") ; un envoi par un autre réseau risque d'être perdu. Merci pour ton soutien 🙏")}</p>
    </Modal>
  );
}
