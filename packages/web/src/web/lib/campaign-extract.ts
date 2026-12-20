import { emptyReview, isTriReference, POWERS, reviewSchema, type Review } from "../../api/shared/campaigns";

const simplify = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const decimal = (s: string) => /^\d[,.]\d{4,5}$/.test(s) ? Number(s.replace(",", ".")) : null;
const cents = (s: string) => Number(s.replace(",", "."));
const tokens = (s: string) => s.trim().split(/\s+/);
const ptDate = (s: string) => {
  const m = s.match(/\b(\d{2})\s*\/\s*(\d{2})\s*\/\s*(20\d{2})\b/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  const byName = simplify(s).match(/\b(\d{1,2}) de (\w+) de (20\d{2})/);
  if (!byName) return "";
  const month = "janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro".split(" ").indexOf(byName[2]) + 1;
  return month ? `${byName[3]}-${String(month).padStart(2,"0")}-${byName[1].padStart(2,"0")}` : "";
};

export function parseCampaign(text: string, ocr: string, filename: string): Review {
  const source = `${ocr}\n${text}`, normalized = simplify(source), lines = ocr.split("\n");
  const refPattern = /Refer[eê]ncia\s+da Campanha\s*:\s*([A-Z0-9_-]{4,48})/i;
  const ref = (text.match(refPattern)?.[1] ?? ocr.match(refPattern)?.[1] ?? filename.match(/^([A-Z][A-Z0-9]+(?:_DAZN)?)(?=_|\.pdf$)/i)?.[1] ?? "").toUpperCase();
  const isDazn = /\bDAZN\b/i.test(source) || /_DAZN/i.test(filename);
  const dates = [...source.matchAll(/(?:Validade da Proposta\s*:\s*|Oferta v[aá]lida at[eé]\s*)([^\n]{5,65})/gi)].map(m => ptDate(m[1])).filter(d => d && reviewSchema.shape.end.safeParse(d).success);
  const detectedTri = isTriReference(ref) || isTriReference(filename) || /plano\s+tri[-\s]*horario/.test(normalized);
  const isIndex = /\bomie\b/.test(normalized);
  const smart = /poupanca inteligente/.test(normalized);
  const ve = /veiculo eletrico/.test(normalized) || /^VE\d/.test(ref);
  const fixed = /preco\s+(?:da\s+)?potencia/.test(normalized) && /preco\s+(?:da\s+)?energia/.test(normalized) && !/\bgas natural\b/.test(simplify(lines.slice(0, 4).join(" ")));
  const type = detectedTri ? isIndex ? "triIndex" : "consult" : isIndex ? "index" : smart ? "smart" : fixed ? "fixed" : "consult";
  const title = source.match(/^\s*(Plano [^\n]{3,72})/im)?.[1]?.trim();
  const name = (title || ref || filename.replace(/\.pdf$/i, "")) + (isDazn && !/DAZN/i.test(title ?? "") ? " · DAZN" : "");
  const r: Review = { ...emptyReview, name: name.slice(0, 100), ref: isDazn && !ref.endsWith("DAZN") && ref ? `${ref.slice(0,43)}_DAZN` : ref, end: dates.sort()[0] ?? "", type, detectedTri, prices: {}, notes: isDazn ? "A ficha inclui um voucher DAZN; o valor do voucher não entra na simulação." : "" };
  const offer = normalized.match(/beneficio de campanha de\s*(\d+[.,]\d{2})\s*€[\s\S]{0,110}?desconto de\s*(\d+[.,]\d{2})\s*€\s*por fatura/);
  if (offer && cents(offer[1]) >= cents(offer[2]) && cents(offer[2]) > 0) r.bonus = { total: cents(offer[1]), per: cents(offer[2]) };
  // These are published column prices, not undiscounted prices. Never apply the printed percentage again.
  const fiveColumns = type === "fixed" && /pel\s*\//.test(normalized);
  const set = (key: string, row: (number | null)[]) => {
    if (row.some(v => v !== null) && !r.prices[key]) r.prices[key] = row;
  };
  const powerAliases = POWERS.map(n => n.toString().replace(".", ""));
  if (type !== "consult") for (const line of lines) {
    const row = tokens(line), alias = (row[0] ?? "").replace(/[,.]/g, "");
    const idx = powerAliases.indexOf(alias);
    const count = type === "index" || type === "triIndex" ? 1 : fiveColumns ? 5 : 3;
    if (idx >= 0 && (type === "triIndex" || idx < 10) && row.length >= count + 1 && (type === "index" || row.length === count + 1)) set(`p${idx}`, row.slice(1, count + 1).map(decimal));
    const low = simplify(line);
    const key = /simples\s*\/\s*simples/.test(low) ? "s" : /\/\s*fora\s+(?:de\s+)?vazio/.test(low) ? "fv" : /\/\s*vazio/.test(low) ? "v" : null;
    if (type === "fixed" && key) {
      const entries = tokens(line.replace(/^.*?\/\s*(?:simples|fora\s+(?:de\s+)?vazio|vazio)\s+/i, ""));
      if (entries.length === count) set(key, entries.map(decimal));
    }
    if (type === "fixed" && ve && row.length === 10 && row.filter(t => decimal(t) !== null).length >= 4) {
      set("fv", row.slice(0, 5).map(decimal)); set("v", row.slice(5).map(decimal));
    }
    if (type === "smart") {
      const values = row.slice(-3).map(decimal);
      if (/aplicavel nas 8 horas|maior consumo/.test(low) && !/\benergia\b/.test(low)) set("ex", values);
      if (/aplicavel nas restantes horas|^\s*o\s+\d[,.]/.test(low)) set("base", values);
    }
    if (type === "triIndex" && idx >= 0 && row.length === 8 && /^pomie(?:p|pj)?$/i.test(row[6])) {
      const values = [row[2], row[3], row[4], row[7]].map(decimal);
      if (values.every(v => v !== null)) ["accessP", "accessC", "accessV", "q"].forEach((key, i) => set(key, [values[i]]));
    }
    if (type === "index" && /pomie/.test(low)) {
      const i = row.findIndex(t => /^pomie/i.test(t));
      if (i >= 2 && i === row.length - 2) {
        set("access", [decimal(row[i-2])]); set("mfrr", [decimal(row[i-1])]); set("q", [decimal(row[i+1])]);
      }
    }
  }
  if (type === "triIndex") {
    // Take the labelled coefficients from the text layer. Shared table cells and
    // any conflicting figures must be checked against the original by the reviewer.
    const loss = simplify(text).match(/ponta\s*\((\d[,.]\d{4,5})\)\s*;\s*cheias\s*\((\d[,.]\d{4,5})\)\s*;\s*vazio\s*\((\d[,.]\d{4,5})\)/);
    if (loss) ["P", "C", "V"].forEach((key, i) => set(`loss${key}`, [decimal(loss[i + 1])]));
  }
  if (type === "index") {
    const loss = normalized.match(/coeficiente de perdas[\s\S]{0,180}?\berse\s*:\s*(\d[,.]\d{4,5})/);
    if (loss) set("loss", [decimal(loss[1])]);
    const mfrr = normalized.match(/sobrecusto da banda de mfrr[\s\S]{0,450}?no valor de\s+(\d[,.]\d{4,5})\s*€/);
    if (mfrr && decimal(mfrr[1]) !== null) r.prices.mfrr = [decimal(mfrr[1])];
  }
  return r;
}
