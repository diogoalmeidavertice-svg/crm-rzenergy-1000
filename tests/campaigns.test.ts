import { expect, test } from "bun:test";
import { campaignCatalog, emptyReview, portugalDate, publicationError, type Review } from "../packages/web/src/api/shared/campaigns";
import { parseCampaign } from "../packages/web/src/web/lib/campaign-extract";

const fixture: Review = { ...emptyReview, ref: "FIXED01", name: "Fixa de teste", type: "fixed", end: "2026-12-31", prices: { p5: [0.6, 0.55, 0.5], s: [0.2, 0.19, 0.18] } };

test("catalogue uses Lisbon validity, compatible segments and fully reviewed rows only", () => {
  const rows = [fixture, { ...fixture, end: "2026-11-30" }, { ...fixture, start: "2027-01-01" },
    { ...fixture, type: "consult" as const }, { ...fixture, ref: "TRIHOIND264" }, { ...fixture, detectedTri: true },
    { ...fixture, segment: "gn" as const }, { ...fixture, prices: { ...fixture.prices, v: [0.13] } }];
  expect(campaignCatalog(rows.map(review => ({ review })), "2026-12-31")).toEqual({ lr: [{ ...fixture, campaignB: false }], ln: [], lc: [], gr: [], gn: [] });
  expect(portugalDate(new Date("2026-06-30T23:20:00Z"))).toBe("2026-07-01");
  expect(publicationError({ ...fixture, service: 0 })).toMatch(/mensalidade/);
  expect(publicationError({ ...fixture, service: 3 })).toMatch(/Complete/);
  expect(publicationError({ ...fixture, bonus: { total: 4, per: 5 } })).toMatch(/exceder/);
  expect(publicationError({ ...fixture, prices: { ...fixture.prices, p6: [null, null, null, 0.8, 0.7] } })).toBeNull();
});

test("OCR preserves columns and never fills missing or ambiguous digits", () => {
  const ocr = `Plano Exemplo\nPreço Potência\n6,9 0,6000 0,5500 0,5000 0,4900 0,4800\nPreço Energia (€/kWh)\nPEL/PEL+\nSimples / Simples 0,2000 0,1900 0,18] 0,1700 0,1600\nValidade da Proposta: 31 de dezembro de 2026`;
  const proposed = parseCampaign("Referência da Campanha: TEST2026", ocr, "ficha.pdf");
  expect(proposed).toMatchObject({ type: "fixed", ref: "TEST2026", end: fixture.end, prices: { p5: [0.6, 0.55, 0.5, 0.49, 0.48], s: [0.2, 0.19, null, 0.17, 0.16] } });
  expect(publicationError(proposed)).toMatch(/Complete/);
  expect(parseCampaign("Plano Tri-horário Indexado\nOMIE", ocr, "ficha.pdf")).toMatchObject({ type: "consult", detectedTri: true, prices: {} });
  expect(parseCampaign("Referência da Campanha: MCASA264DAZN\nOferta válida até 30/11/2026", ocr, "ficha.pdf")).toMatchObject({ ref: "MCASA264DAZN", end: "2026-11-30" });
  expect(parseCampaign("Validade da Proposta: 31/11/2026", "", "ficha.pdf").end).toBe("");
});


test("Campaign B is explicit, with a fallback only for the known legacy reference", () => {
  const rows: Review[] = [
    { ...fixture, ref: "MCASA264B100" },
    { ...fixture, ref: "MCASA264B100", campaignB: false },
    { ...fixture, ref: "ANOTHER", campaignB: true },
    { ...fixture, ref: "BONUS100", bonus: { total: 100, per: 10 } },
    { ...fixture, campaignB: true, end: "2026-11-30" },
    { ...fixture, campaignB: true, type: "consult" },
  ];
  const catalog = campaignCatalog(rows.map(review => ({ review })), "2026-12-31");
  expect(catalog.lr.map(({ ref, campaignB }) => [ref, campaignB])).toEqual([["MCASA264B100", true], ["MCASA264B100", false], ["ANOTHER", true], ["BONUS100", false]]);
  expect(catalog.lr[3]?.bonus).toEqual({ total: 100, per: 10 });
});
