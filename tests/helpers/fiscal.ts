import { PortfolioApp } from "../../src/services/app";

/** La partie fiscale est-elle là ? Sans elle (dépôt public seul), les contrôles d'impôt des tests mélangés sont sautés. */
export const FISCAL = "taxReport" in PortfolioApp.prototype;
