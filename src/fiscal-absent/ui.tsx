import { tr } from "../ui/i18n";

/** Page Fiscalité d'un Orbit construit depuis le seul dépôt public. */
export function Taxes(_: { settings: Record<string, string | undefined> | null }) {
  return (
    <div className="page">
      <div className="page-head"><h1 className="page-title">{tr("Fiscalité")}</h1></div>
      <section className="panel"><p>{tr("Cette version est construite depuis le code public, sans la partie fiscale. Elle est présente dans l'application officielle.")}</p></section>
    </div>
  );
}
/** Aucune nature fiscale à choisir sur une opération. */
export const useTaxNature = (_: unknown) => ({ problem: (): string | null => null, save: async (_app: unknown, _id: string) => {} });
export const TaxNature = (_: { t: unknown }) => null;
