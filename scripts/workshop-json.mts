// Écrit data/atelier.json d'après src/core/workshop.ts (à relancer après chaque modification de la liste).
import { mkdirSync, writeFileSync } from "node:fs";
import { workshopToJson } from "../src/core/workshop";
mkdirSync("data", { recursive: true });
writeFileSync("data/atelier.json", JSON.stringify(workshopToJson(), null, 1) + "\n");
