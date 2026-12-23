// Écrit data/plateformes-3916.json d'après src/core/tax/platforms.ts (à relancer après chaque modification de la liste).
import { mkdirSync, writeFileSync } from "node:fs";
import { listToJson } from "../src/core/tax/platforms";
mkdirSync("data", { recursive: true });
writeFileSync("data/plateformes-3916.json", JSON.stringify(listToJson(), null, 1) + "\n");
