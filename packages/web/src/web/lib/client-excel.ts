import { IMPORT_COLUMNS, IMPORT_MAX_ROWS, importColumns, importRow, type ImportRow } from "../../api/shared/client-import";

const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const asText = (value: unknown) => typeof value === "string" ? value.trim() : value === null || value === undefined ? "" : String(value).trim();

export async function readClientExcel(file: File) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Selecione um ficheiro Excel no formato .xlsx.");
  if (file.size > 5 * 1024 * 1024) throw new Error("O ficheiro excede 5 MB. Divida o Excel por ficheiros menores.");
  const { readSheet } = await import("read-excel-file/browser");
  let sheet;
  try {
    sheet = await readSheet(file, 1, { parseNumber: (value) => value });
  } catch {
    throw new Error("Não foi possível ler o Excel. Confirme que o ficheiro abre e não está protegido por palavra-passe.");
  }
  const [head = [], ...body] = sheet;
  const headers = head.map((value) => normalize(asText(value)));
  const indices = importColumns.map((key) => {
    const { label, aliases } = IMPORT_COLUMNS[key];
    const accepted = [label, ...aliases].map(normalize);
    const found = headers.flatMap((header, i) => accepted.includes(header) ? [i] : []);
    if (found.length > 1) throw new Error(`Há mais de uma coluna para «${label}». Mantenha apenas uma.`);
    return { key, index: found[0] ?? -1 };
  });
  if (indices[0].index === -1) throw new Error("A primeira linha tem de conter o cabeçalho «Nome / Empresa» (ou «Nome» / «Empresa»).");

  const rows: ImportRow[] = [];
  const errors: { line: number; message: string }[] = [];
  let count = 0;
  for (const [i, cells] of body.entries()) {
    const fields = Object.fromEntries(indices.map(({ key, index }) => [key, asText(cells[index])]));
    if (!Object.values(fields).some(Boolean)) continue;
    if (++count > IMPORT_MAX_ROWS) throw new Error(`Importe até ${IMPORT_MAX_ROWS.toLocaleString("pt-PT")} clientes de cada vez.`);
    const line = i + 2;
    const result = importRow.safeParse({ line, ...fields });
    if (result.success) rows.push(result.data);
    else errors.push({ line, message: result.error.issues.map((issue) => issue.message).join(" ") });
  }
  if (!count) throw new Error("Não há clientes preenchidos na primeira folha do Excel.");
  return { rows, errors };
}
