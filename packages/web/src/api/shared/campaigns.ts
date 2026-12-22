import { z } from "zod";

export const POWERS = [1.15, 2.3, 3.45, 4.6, 5.75, 6.9, 10.35, 13.8, 17.25, 20.7, 27.6, 34.5, 41.4] as const;
export const SEGMENTS = { lr: "Luz — Residencial", ln: "Luz — Negócios", lc: "Luz — Condomínios", gr: "Gás — Residencial", gn: "Gás — Negócios" };
export const TYPES = { consult: "Só consulta", fixed: "Luz · fixa", index: "Luz · simples indexada", triIndex: "Luz · tri-horária indexada", smart: "Luz · Poupança Inteligente", gas: "Gás · fixo" };
export const PRICE_LABELS = ["Sem extras", "FE ou DD", "FE + DD / serviço", "FE ou DD + serviço", "FE + DD + serviço"];
const price = z.number().min(0).max(20).nullable();
const vector = z.array(price).max(5);
const priceKey = z.string().regex(/^(p(?:[0-9]|1[0-2])|s|fv|v|ex|base|term[0-3]|energy[0-3]|loss[PCV]?|access[PCV]?|mfrr|q)$/);
export const emptyReview = { name: "", ref: "", start: "", end: "", segment: "lr", type: "consult", detectedTri: false, service: null, bonus: null, notes: "", prices: {} } as const;
export const reviewSchema = z.object({
  name: z.string().trim().max(100), ref: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{0,48}$/),
  start: z.union([z.literal(""), z.iso.date()]), end: z.union([z.literal(""), z.iso.date()]),
  segment: z.enum(["lr", "ln", "lc", "gr", "gn"]), type: z.enum(["consult", "fixed", "index", "triIndex", "smart", "gas"]),
  detectedTri: z.boolean(), campaignB: z.boolean().optional(), dualGas: z.boolean().optional(), service: z.number().min(0).max(200).nullable(),
  bonus: z.object({ total: z.number().min(0).max(5000), per: z.number().min(0).max(5000) }).nullable(),
  notes: z.string().trim().max(1500), prices: z.record(priceKey, vector),
});
export type Review = z.infer<typeof reviewSchema>;
// This reference was already published before the classification field existed.
export const isCampaignB = (r: Pick<Review, "ref" | "campaignB">) => r.campaignB ?? r.ref === "MCASA264B100";
export function priceRows(r: Review): [string, string][] {
  if (r.type === "consult") return [];
  if (r.type === "gas") return Array.from({ length: 4 }, (_, i): [string, string][] => [[`term${i}`, `Escalão ${i + 1} · fixo (€/dia)`], [`energy${i}`, `Escalão ${i + 1} · energia (€/kWh)`]]).flat();
  const rows = POWERS.flatMap((p, i): [string, string][] => i < 10 || r.type === "triIndex" ? [[`p${i}`, `${p.toLocaleString("pt-PT")} kVA (€/dia)`]] : []);
  if (r.type === "triIndex") {
    for (const [key, period] of [["P", "Ponta"], ["C", "Cheias"], ["V", "Vazio"]]) rows.push([`loss${key}`, `${period} · coeficiente de perdas`], [`access${key}`, `${period} · acesso (€/kWh)`]);
    rows.push(["mfrr", "mFRR (€/kWh)"], ["q", "Q (€/kWh)"]);
  }
  if (r.type === "fixed") rows.push(["s", "Simples (€/kWh)"], ["fv", "Fora de vazio (€/kWh)"], ["v", "Vazio (€/kWh)"]);
  if (r.type === "smart") rows.push(["ex", "Preço exclusivo (€/kWh)"], ["base", "Preço restante (€/kWh)"]);
  if (r.type === "index") rows.push(["loss", "Coeficiente de perdas"], ["access", "Acesso energia (€/kWh)"], ["mfrr", "mFRR (€/kWh)"], ["q", "Q (€/kWh)"]);
  return rows;
}
export const columns = (r: Review) => (r.type === "index" || r.type === "triIndex") ? 1 : r.service === null ? 3 : 5;
export const isTriReference = (v: string) => /\bTRIHO(?:IND)?\d|^TRIHO/i.test(v);
export const portugalDate = (date = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
export function publicationError(r: Review) {
  if (!r.name || !r.ref || !r.end) return "Indique o nome, a referência e a data de fim da validade.";
  if (r.start && r.start > r.end) return "O início da vigência não pode ser posterior ao fim.";
  if (r.dualGas && (r.segment !== "gr" || r.type !== "gas")) return "Só uma campanha de Gás — Residencial com preços de gás pode ser marcada como Dual.";
  if (r.type === "consult") return null;
  if ((r.detectedTri || isTriReference(r.ref)) && r.type !== "triIndex") return "Selecione o modelo tri-horário indexado ou publique a ficha só para consulta.";
  if ((r.type === "gas") !== r.segment.startsWith("g")) return "O tipo de preço não corresponde ao segmento.";
  if ((r.type === "index" || r.type === "triIndex" || r.type === "smart") && r.service !== null) return "Este modelo não admite descontos de serviço.";
  if (r.service !== null && r.service < 0.01) return "Indique a mensalidade confirmada do serviço adicional ou desative-o.";
  if (r.bonus && (r.bonus.total <= 0 || r.bonus.per <= 0)) return "Indique o total e o valor por fatura do bónus ou desative-o.";
  if (r.bonus && r.bonus.per > r.bonus.total) return "O bónus por fatura não pode exceder o total.";
  const required = columns(r), has = (k: string) => r.prices[k]?.slice(0, required).some(v => v !== null);
  for (const [key, label] of priceRows(r)) {
    const row = r.prices[key];
    if (has(key) && (!row || Array.from({ length: required }, (_, i) => row[i]).some(v => v == null))) return `Complete todos os preços da linha «${label}», ou deixe a linha toda vazia se não for aplicável.`;
  }
  if (r.type !== "gas" && !POWERS.some((_, i) => (i < 10 || r.type === "triIndex") && has(`p${i}`))) return "Preencha pelo menos uma potência contratada.";
  if (r.type === "fixed" && (!(has("s") || has("fv") && has("v")) || Boolean(has("fv")) !== Boolean(has("v")))) return "Indique o preço simples ou os dois preços bi-horários.";
  if (r.type === "smart" && !(has("ex") && has("base"))) return "Indique os dois preços de energia.";
  if (r.type === "index" && (!(r.prices.loss?.[0] && has("access") && has("mfrr") && has("q")))) return "Indique perdas, acesso, mFRR e Q da ficha.";
  if (r.type === "triIndex" && (!["P", "C", "V"].every(k => (r.prices[`loss${k}`]?.[0] ?? 0) > 0 && has(`access${k}`)) || !has("mfrr") || !has("q"))) return "Indique perdas e acesso para ponta, cheias e vazio, bem como mFRR e Q da ficha.";
  if (r.type === "gas") {
    const pairs = Array.from({ length: 4 }, (_, i) => [Boolean(has(`term${i}`)), Boolean(has(`energy${i}`))]);
    if (!pairs.some(([a, b]) => a && b) || pairs.some(([a, b]) => a !== b)) return "Preencha termo fixo e energia para cada escalão elegível.";
  }
  return null;
}
export function campaignCatalog(rows: { id: string; review: Review }[], today = portugalDate()) {
  type Campaign = Review & { id: string };
  const result = { lr: [] as Campaign[], ln: [] as Campaign[], lc: [] as Campaign[], gr: [] as Campaign[], gn: [] as Campaign[] };
  for (const { id, review: r } of rows) if (r.type !== "consult" && (!r.start || r.start <= today) && r.end >= today && !publicationError(r)) result[r.segment].push({ ...r, id, campaignB: isCampaignB(r) });
  return result;
}
