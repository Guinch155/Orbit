import { type ReactNode, useEffect, useState } from "react";
import type { SyncStatus } from "../services/app";
import { useApp } from "./context";
import { Spinner } from "./components";
import { relative } from "./format";
import { tr, locale } from "./i18n";

/**
 * Où en est la lecture d'UN wallet, sans ambiguïté : roue qui tourne seulement quand Orbit lit vraiment ce wallet
 * (avec l'étape), sablier quand il attend son tour, et « rien ne tourne » quand l'ancien historique reste à lire.
 */
export function WalletReading({ walletId, deepFrom, status, children }: { walletId: string; deepFrom?: string; status?: SyncStatus | null; children?: ReactNode }) {
  const { app } = useApp();
  const pick = () => { const w = app.progress.running ? app.progress.wallets.find((x) => x.id === walletId) : undefined; return w?.status === "running" ? `r${w.step}` : w?.status === "pending" ? "p" : ""; };
  const [live, setLive] = useState(pick);
  useEffect(() => app.onProgress(() => setLive(pick())), [app, walletId]);
  const [height, reached] = (deepFrom ?? "").split("|");
  const box = { margin: "0 0 12px", fontSize: 13 };
  const upTo = height && reached ? tr("lu jusqu'au {0}", new Date(reached).toLocaleDateString(locale())) : "";
  if (live.startsWith("r")) return (
    <div className="notice info wallet-reading" data-reading="running" style={box}>
      <Spinner />
      <span><strong>{tr("Lecture en cours")}</strong> : {tr(live.slice(1))}</span>
    </div>
  );
  return (
    <>
      {live === "p" && <div className="notice info wallet-reading" data-reading="pending" style={box}><span>⏳ {tr("En attente : ce wallet sera lu après les autres.")}</span></div>}
      {height && live !== "p" && (
        <div className="notice info wallet-reading" data-reading="idle" style={box}>
          <span><strong>{tr("Historique ancien incomplet")}</strong>{upTo ? ` (${upTo})` : ""}. {tr("Rien ne tourne en ce moment : la prochaine synchro reprendra là où elle s'est arrêtée, dès qu'un serveur d'archive répond.")}</span>
        </div>
      )}
      {status && (
        <div className={"notice " + (status.ok ? "info" : "error")} style={box}>
          <span>{status.ok ? tr("Dernière synchro réussie") : tr("Dernière synchro échouée")} ({relative(status.at)}) : {tr(status.message)}</span>
          {children}
        </div>
      )}
    </>
  );
}
