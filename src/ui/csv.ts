/** Minimal CSV/TSV reader: quotes, embedded commas and newlines. */
export function parseRows(text: string): string[][] {
  const sep = text.split("\n", 1)[0].includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === sep) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell.trim() || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some(Boolean));
}

/** Two columns: original, translation. A header row is skipped when it looks like one. */
export function parsePairs(text: string): { source: string; target: string }[] {
  const rows = parseRows(text.replace(/^\ufeff/, ""));
  if (rows.length && /^(source|original|english|prescribed|direction)$/i.test(rows[0][0])) rows.shift();
  return rows.filter((r) => r[0] && r[1]).map((r) => ({ source: r[0], target: r[1] }));
}

export function toCsv(rows: string[][]): string {
  // A leading =, +, - or @ would run as a formula in a spreadsheet, so it is neutralised.
  const cell = (v: string) => `"${v.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  return "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
