import { useEffect, useState } from "react";
import { useApp } from "./context";

/** Vrai pendant une synchro ; ne change qu'au début et à la fin (pas à chaque étape). */
export function useSyncing(): boolean {
  const { app } = useApp();
  const [running, setRunning] = useState(app.progress.running);
  useEffect(() => app.onProgress((p) => setRunning((r) => (r === p.running ? r : p.running))), [app]);
  return running;
}
