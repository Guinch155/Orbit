// Tests de la partie fiscale, sans rien montrer de son contenu (les journaux de construction sont publics).
// En local, le détail : npx tsx --test "src/fiscal/tests/*.test.ts"
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { HAS_FISCAL } from "./fiscal-path.mjs";
if (!HAS_FISCAL) { console.error("Partie fiscale absente"); process.exit(1); }
const files = readdirSync("src/fiscal/tests").filter((f) => f.endsWith(".test.ts")).map((f) => `src/fiscal/tests/${f}`);
const r = spawnSync("npx", ["tsx", "--test", "--test-reporter=tap", ...files], { encoding: "utf8", shell: process.platform === "win32", maxBuffer: 1 << 28 });
const n = (k) => Number(new RegExp(`^# ${k} (\\d+)`, "m").exec(r.stdout ?? "")?.[1] ?? NaN);
console.log(`Partie fiscale : ${n("pass")} test(s) réussi(s), ${n("fail")} échec(s)`);
if (r.status !== 0 || n("fail") !== 0 || !(n("pass") > 0)) process.exit(1);
