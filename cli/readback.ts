/** npm run check -- "Take 1 tablet once a day." "Tome 1 tableta once al día." */
import { loadReader } from "../bench/load.ts";

const [source, target] = process.argv.slice(2);
if (!source || !target) {
  console.error('Usage: npm run check -- "<original direction>" "<translation>"');
  process.exit(2);
}
const report = await (await loadReader()).check(source, target);
console.log(`${{ match: "MATCHES", mismatch: "DO NOT USE", unsure: "ASK A TRANSLATOR" }[report.verdict]}  ${report.headline}\n${report.reason}`);
for (const f of report.findings) {
  console.log(`  ${f.label}: ${f.prescribed} -> ${f.patient}${f.words?.length ? `  (from "${f.words.join('", "')}")` : ""}`);
}
process.exit({ match: 0, mismatch: 1, unsure: 3 }[report.verdict]);
