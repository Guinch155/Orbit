import { useApp } from "./context";
import { explorerAddressUrl, explorerName } from "../services/explorers";
import { openExternal } from "./open-external";
import { tr } from "./i18n";

/** Adresse publique bien visible, copiable, avec lien vers l'explorateur. */
export function AddressPill({ address, network }: { address: string; network: string }) {
  const { toast } = useApp();
  const url = explorerAddressUrl(network, address);
  return (
    <span className="address-pill">
      <span className="address-text" title={address}>{address}</span>
      <button className="address-btn" title={tr("Copier l'adresse")} aria-label={tr("Copier l'adresse")} onClick={async (e) => { e.stopPropagation(); try { await navigator.clipboard.writeText(address); toast(tr("Adresse copiée")); } catch { toast(tr("Copie impossible"), true); } }}>⧉</button>
      {url && <button className="address-btn" title={tr("Voir sur {0}", explorerName(network))} aria-label={tr("Voir sur {0}", explorerName(network))} onClick={(e) => { e.stopPropagation(); void openExternal(url); }}>↗</button>}
    </span>
  );
}
