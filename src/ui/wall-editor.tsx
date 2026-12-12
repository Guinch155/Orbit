import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { setWallTransform, TF0, type WallTf } from "./theme";
import { tr } from "./i18n";

/**
 * Mode « Ajuster le fond » : l'interface s'efface et l'image se manipule directement à l'écran.
 *  - glisser (souris ou doigt) : déplacer ;
 *  - molette, ou pincer à deux doigts : zoomer ; deux doigts qui tournent : rotation ;
 *  - curseurs précis (zoom, rotation, voile), rotation par quart de tour, « Recentrer ».
 * Rien n'est enregistré avant « Terminé » ; « Annuler » (ou Échap) remet le cadrage d'avant.
 */
export function WallEditor({ initial, dim: dim0, onDone, onCancel }: { initial: WallTf; dim: number; onDone: (tf: WallTf, dim: number) => void; onCancel: () => void }) {
  const [tf, setTf] = useState<WallTf>(initial);
  const [dim, setDim] = useState(dim0);
  const tfRef = useRef(tf); tfRef.current = tf;
  // gestes en cours : pointeurs actifs et état au début du geste
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ tf: WallTf; pts: { x: number; y: number }[] } | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("wall-editing");
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") cancel(); };
    window.addEventListener("keydown", key);
    return () => { document.documentElement.classList.remove("wall-editing"); window.removeEventListener("keydown", key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setWallTransform(tf, dim); }, [tf, dim]);

  const cancel = () => { setWallTransform(initial, dim0); onCancel(); };
  const clampS = (s: number) => Math.max(0.2, Math.min(5, s));
  const normR = (r: number) => { let x = ((r + 180) % 360 + 360) % 360 - 180; if (x === -180) x = 180; return Math.round(x * 10) / 10; };

  const begin = () => { start.current = { tf: tfRef.current, pts: [...ptrs.current.values()] }; };
  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    begin();
  };
  const onMove = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId) || !start.current) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = [...ptrs.current.values()];
    const st = start.current;
    const W = window.innerWidth, H = window.innerHeight;
    if (now.length === 1 && st.pts.length >= 1) {
      const dx = now[0]!.x - st.pts[0]!.x, dy = now[0]!.y - st.pts[0]!.y;
      setTf({ ...st.tf, x: Math.max(-100, Math.min(100, st.tf.x + (dx / W) * 100)), y: Math.max(-100, Math.min(100, st.tf.y + (dy / H) * 100)) });
    } else if (now.length >= 2 && st.pts.length >= 2) {
      const [a0, b0] = st.pts as [{ x: number; y: number }, { x: number; y: number }];
      const [a1, b1] = now as [{ x: number; y: number }, { x: number; y: number }];
      const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1, d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
      const ang0 = Math.atan2(b0.y - a0.y, b0.x - a0.x), ang1 = Math.atan2(b1.y - a1.y, b1.x - a1.x);
      const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }, m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
      setTf({
        x: Math.max(-100, Math.min(100, st.tf.x + ((m1.x - m0.x) / W) * 100)),
        y: Math.max(-100, Math.min(100, st.tf.y + ((m1.y - m0.y) / H) * 100)),
        s: clampS(st.tf.s * (d1 / d0)),
        r: normR(st.tf.r + ((ang1 - ang0) * 180) / Math.PI),
      });
    }
  };
  const onUp = (e: React.PointerEvent) => { ptrs.current.delete(e.pointerId); begin(); };
  const onWheel = (e: React.WheelEvent) => {
    // Maj + molette : rotation ; molette : zoom
    if (e.shiftKey) setTf((t) => ({ ...t, r: normR(t.r + (e.deltaY > 0 ? 2 : -2)) }));
    else setTf((t) => ({ ...t, s: clampS(t.s * Math.exp(-e.deltaY * 0.0015)) }));
  };

  return createPortal(
    <>
      <div className="wall-edit-surface" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel} aria-label={tr("Zone d'ajustement du fond")} />
      <div className="wall-edit-panel" role="dialog" aria-label={tr("Ajuster le fond d'écran")}>
        <h3>{tr("Ajuster le fond d'écran")}</h3>
        <p className="hint">{tr("Glisse l'image pour la déplacer · molette ou pincement pour zoomer · deux doigts (ou Maj + molette) pour tourner")}</p>
        <label className="wall-edit-row"><span>{tr("Zoom")}</span>
          <input type="range" min={20} max={500} step={1} value={Math.round(tf.s * 100)} onChange={(e) => setTf({ ...tf, s: clampS(Number(e.target.value) / 100) })} />
          <span className="val">{Math.round(tf.s * 100)} %</span></label>
        <label className="wall-edit-row"><span>{tr("Rotation")}</span>
          <input type="range" min={-180} max={180} step={1} value={Math.round(tf.r)} onChange={(e) => setTf({ ...tf, r: normR(Number(e.target.value)) })} />
          <span className="val">{Math.round(tf.r)}°</span></label>
        <label className="wall-edit-row"><span>{tr("Voile")}</span>
          <input type="range" min={0} max={85} step={5} value={dim} onChange={(e) => setDim(Number(e.target.value))} />
          <span className="val">{dim} %</span></label>
        <div className="wall-edit-foot">
          <div className="btn-row">
            <button type="button" className="btn" title={tr("Quart de tour à gauche")} onClick={() => setTf({ ...tf, r: normR(tf.r - 90) })}>{tr("↺ 90°")}</button>
            <button type="button" className="btn" title={tr("Quart de tour à droite")} onClick={() => setTf({ ...tf, r: normR(tf.r + 90) })}>{tr("↻ 90°")}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setTf({ ...TF0 })}>{tr("Recentrer")}</button>
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-ghost" onClick={cancel}>{tr("Annuler")}</button>
            <button type="button" className="btn btn-primary" onClick={() => onDone(tf, dim)}>{tr("Terminé")}</button>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
