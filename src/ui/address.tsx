import { useState } from "react";
import { useApp } from "./context";
import { explorerAddressUrl, explorerName } from "../services/explorers";
import { openExternal } from "./open-external";
import { tr } from "./i18n";

/** Adresse publique bien visible, copiable, avec lien vers l'explorateur. */
export function AddressPill({ address, network }: { address: string; network: string }) {
  const { toast } = useApp();
  const url = explorerAddressUrl(network, address);
  // un clic sur l'adresse la copie (confirmation brève sur place)
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 1200); toast(tr("Adresse copiée")); }
    catch { toast(tr("Copie impossible"), true); }
  };
  return (
    <span className="address-pill">
      <span className={"address-text copyable" + (copied ? " copied" : "")} role="button" tabIndex={0} title={tr("Cliquer pour copier l'adresse")}
        onClick={async (e) => { e.stopPropagation(); await copy(); }} onKeyDown={async (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); await copy(); } }}>{address}</span>
      <button className="address-btn" title={tr("Copier l'adresse")} aria-label={tr("Copier l'adresse")} onClick={async (e) => { e.stopPropagation(); await copy(); }}>{copied ? "✓" : "⧉"}</button>
      {url && <button className="address-btn" title={tr("Voir sur {0}", explorerName(network))} aria-label={tr("Voir sur {0}", explorerName(network))} onClick={(e) => { e.stopPropagation(); void openExternal(url); }}>↗</button>}
    </span>
  );
}
