import { z } from "zod";

export const IMPORT_MAX_ROWS = 1000;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMPORT_COLUMNS = {
  name: { label: "Nome / Empresa", length: 200, aliases: ["Nome", "Empresa", "Nome do cliente", "Cliente", "Nome da empresa"] },
  nif: { label: "NIF", length: 30, aliases: ["NIPC", "Contribuinte", "Nº Contribuinte"] },
  phone: { label: "Telefone", length: 40, aliases: ["Telemóvel", "Contacto", "Telefone / Telemóvel"] },
  email: { label: "Email", length: 200, aliases: ["E-mail", "Correio eletrónico"] },
  address: { label: "Morada", length: 400, aliases: ["Endereço", "Morada de fornecimento"] },
  cpe: { label: "CPE", length: 60, aliases: [] },
  cui: { label: "CUI", length: 60, aliases: [] },
  potencia: { label: "Potência", length: 80, aliases: ["Potência contratada", "Potência (kVA)"] },
  escalao: { label: "Escalão", length: 80, aliases: ["Escalão de gás", "Escalão gás"] },
  notes: { label: "Observações", length: 5000, aliases: ["Notas"] },
} as const;

type Column = keyof typeof IMPORT_COLUMNS;
export const importColumns = Object.keys(IMPORT_COLUMNS) as Column[];
const textAt = (key: Column) => z.string().trim().max(IMPORT_COLUMNS[key].length, `${IMPORT_COLUMNS[key].label}: máximo de ${IMPORT_COLUMNS[key].length} caracteres.`);

export const importRow = z.object({
  line: z.number().int().min(2).max(1_048_576),
  name: textAt("name").min(1, "Preencha o nome ou a empresa."),
  nif: textAt("nif"),
  phone: textAt("phone"),
  email: textAt("email"),
  address: textAt("address"),
  cpe: textAt("cpe"),
  cui: textAt("cui"),
  potencia: textAt("potencia"),
  escalao: textAt("escalao"),
  notes: textAt("notes"),
});
export type ImportRow = z.infer<typeof importRow>;
