// Écrit data/fiscalite.json d'après src/core/tax/rates.ts (à relancer après chaque modification des taux).
import { mkdirSync, writeFileSync } from "node:fs";
import { ratesToJson } from "../src/core/tax/rates";
mkdirSync("data", { recursive: true });
writeFileSync("data/fiscalite.json", JSON.stringify(ratesToJson(), null, 1) + "\n");
