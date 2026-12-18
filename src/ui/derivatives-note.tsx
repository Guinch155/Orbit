import { useState } from "react";
import { Dec } from "../core/decimal/decimal";
import { qty } from "./format";
import { tr } from "./i18n";

/**
 * Encart court « Futures et perpétuels » : ce qui a été trouvé, et où c'est rangé.
 * Une ligne ; l'explication s'ouvre au toucher (« Qu'est-ce que c'est ? »).
 */
export function DerivativesNote({ byCoin, days, platform }: { byCoin: { coin: string; net: Dec; gains: Dec; losses: Dec }[]; days: number; platform?: string }) {
  const [open, setOpen] = useState(false);
  if (!byCoin.length) return null;
  const nets = byCoin.map((c) => `${c.net.isNeg() ? "−" : "+"}${qty(c.net.abs())} ${c.coin}`).join(" · ");
  return (
    <div className="deriv-note">
      <div>
        <strong>{tr("Futures et perpétuels")}</strong>
        {platform ? ` (${platform})` : ""}{" : "}
        {tr("{0} jours de résultat, net {1}.", days, nets)}{" "}
        <button className="link-btn" onClick={() => setOpen(!open)}>{open ? tr("Masquer") : tr("Qu'est-ce que c'est ?")}</button>
      </div>
      {open && (
        <ul className="deriv-explain">
          <li>{tr("Une position à levier (long, short) ne fait pas acheter ni vendre de cryptos : seul son résultat (gain ou perte à la clôture, frais, financement, liquidation) arrive sur ton compte ou en part.")}</li>
          <li>{tr("Orbit l'enregistre une fois par jour : « Gain de trading » ou « Perte de trading », dans la monnaie du contrat (souvent USDT). Le total est exactement celui du fichier.")}</li>
          <li>{tr("C'est rangé à part : accueil → « Ton résultat » → « Futures et perpétuels ». Ça ne touche pas au prix de revient de tes cryptos.")}</li>
          <li>{tr("Impôts : ce ne sont pas des ventes de cryptos (pas dans l'annexe 2086). Fiscalité les montre à part, avec leur régime à vérifier.")}</li>
        </ul>
      )}
    </div>
  );
}
