// Partie fiscale : le vrai module s'il est là (dépôt privé déposé dans src/fiscal), sinon son remplaçant public.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const at = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
export const HAS_FISCAL = existsSync(at("src/fiscal/index.ts"));
const pick = (real, absent) => at(HAS_FISCAL ? real : absent);
/** du plus précis au plus général : « #fiscal » commence aussi « #fiscal/ui » */
export const FISCAL_ALIAS = [
  { find: /^#fiscal\/ui$/, replacement: pick("src/fiscal/ui/index.ts", "src/fiscal-absent/ui.tsx") },
  { find: /^#fiscal\/en$/, replacement: pick("src/fiscal/ui/en.ts", "src/fiscal-absent/en.ts") },
  { find: /^#fiscal$/, replacement: pick("src/fiscal/index.ts", "src/fiscal-absent/index.ts") },
];
