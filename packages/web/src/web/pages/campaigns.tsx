import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardList, FileDown, FilePlus2 } from "lucide-react";
import { emptyReview, columns, isCampaignB, isTriReference, priceRows, PRICE_LABELS, publicationError, SEGMENTS, TYPES, type Review } from "../../api/shared/campaigns";
import { useMe } from "../components/me";
import { client, errorMessage } from "../lib/api";
import { campaignListOptions, catalogOptions, useCampaigns } from "../queries/campaigns";

type Item = Awaited<ReturnType<typeof client.campaigns.list>>["items"][number];
type Editor = Pick<Item, "id" | "filename" | "revision" | "evidence"> & { state: "draft" | "published"; review: Review };
const box = "rounded-xl border border-border bg-card p-4 sm:p-5";
const input = "mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground";
const action = "inline-flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-45";
const primary = `${action} bg-primary text-primary-foreground hover:bg-primary/90`;
const label = "block text-sm font-medium";
const date = (s: string) => s ? s.split("-").reverse().join("/") : "—";
const status = (r: Item, today: string) => r.state === "draft" ? r.ready ? "Rascunho" : "Carregamento incompleto" : r.state === "archived" ? "Retirada" : r.review.end < today ? "Expirada" : r.review.type === "consult" ? "Só consulta" : r.review.start > today ? "Agendada" : "Ativa no RES/NEG";
const numberDisplay = (x: number | null | undefined) => x == null ? "" : String(x).replace(".", ",");
const numeric = (v: string) => v.trim() ? Number(v.trim().replace(",", ".")) : null;

function PriceInput({ value, onValue, title }: { value: number | null | undefined; onValue: (x: number | null) => void; title: string }) {
  const [focused, setFocused] = useState(false);
  const [raw, setRaw] = useState("");
  return <input className={`${input} mt-0 min-w-[5.5rem] px-2 text-right tabular-nums`} aria-label={title} inputMode="decimal" placeholder="—" value={focused ? raw : numberDisplay(value)}
    onFocus={() => { setRaw(numberDisplay(value)); setFocused(true); }}
    onBlur={() => setFocused(false)}
    onChange={e => { const s = e.target.value; if (!/^\d*(?:[.,]\d{0,5})?$/.test(s)) return; setRaw(s); const n = numeric(s); onValue(n !== null && !Number.isFinite(n) ? null : n); }} />;
}

export default function CampaignsPage() {
  const { role } = useMe();
  const admin = role === "admin";
  const qc = useQueryClient(), list = useCampaigns();
  const uploadRef = useRef<HTMLInputElement>(null), editorRef = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState<Editor | null>(null);
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [uploadNotices, setUploadNotices] = useState<string[]>([]);
  const [failure, setFailure] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [retire, setRetire] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [segmentFilter, setSegmentFilter] = useState("all");
  const [download, setDownload] = useState("");
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: campaignListOptions.queryKey }), qc.invalidateQueries({ queryKey: catalogOptions.queryKey })]);
  const edit = (next: Editor | null) => {
    setRetire(null); setDeleteTarget(null); setDraft(next); confirm(false); setFailure("");
    if (next) requestAnimationFrame(() => editorRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  const update = (patch: Partial<Review>) => {
    confirm(false); setDraft(d => d && ({ ...d, review: { ...d.review, ...patch } }));
  };
  const load = async (files: File[]) => {
    if (draft || busy) return;
    setFailure(""); setToast(""); setRetire(null); setDeleteTarget(null); setUploadNotices([]);
    let saved = 0;
    let single: Editor | null = null;
    for (const [i, file] of files.entries()) {
      const progress = (message: string) => setBusy(`${i + 1}/${files.length} · ${file.name} — ${message}`);
      const notice = (message: string) => setUploadNotices(previous => [...previous, `${file.name}: ${message}`]);
      progress("A carregar o PDF…");
      try {
        if (!/\.pdf$/i.test(file.name) || file.size < 5 || file.size > 2 * 1024 * 1024) throw new Error("Escolha um PDF até 2 MiB.");
        const { id, url } = await client.campaigns.prepare({ filename: file.name, size: file.size });
        const response = await fetch(url, { method: "PUT", headers: { "content-type": "application/pdf" }, body: file });
        if (!response.ok) throw new Error("Não foi possível carregar o PDF no armazenamento privado.");
        await client.campaigns.finish({ id });
        saved++;
        let next: Editor = { id, filename: file.name, state: "draft", revision: 0, review: { ...emptyReview, detectedTri: isTriReference(file.name) }, evidence: "" };
        try {
          const { extractCampaign } = await import("../lib/campaign-ocr");
          const result = await extractCampaign(file, progress);
          next = { ...next, ...result };
          const stored = await client.campaigns.save({ id, revision: 0, ...result, publish: false, confirmed: false });
          next = { ...next, revision: stored.revision };
        } catch { notice("PDF guardado em rascunho; não foi possível guardar a leitura automática. Reveja a ficha manualmente."); }
        if (files.length === 1) single = next;
      } catch (e) { notice(errorMessage(e)); }
    }
    try {
      await refresh();
      if (single) edit(single);
      else if (saved) { setFilter("draft"); setSegmentFilter("all"); }
      setToast(saved === 0 ? "Nenhum PDF foi guardado." : `${saved} de ${files.length} ${files.length === 1 ? "PDF guardado" : "PDFs guardados"} em rascunho. Reveja as fichas antes de publicar.`);
    } finally { setBusy(""); }
  };
  const save = async (publish: boolean) => {
    if (!draft) return;
    const editingPublished = draft.state === "published";
    const problem = publish && publicationError(draft.review);
    if (problem) { setFailure(problem); return; }
    setBusy(editingPublished ? "A guardar as alterações…" : publish ? "A publicar…" : "A guardar o rascunho…"); setFailure(""); setToast("");
    try {
      const { id, revision, review, evidence } = draft;
      const saved = await client.campaigns.save({ id, revision, review, evidence, publish, confirmed });
      if (publish) edit(null); else setDraft({ ...draft, revision: saved.revision, review: { ...review, campaignB: isCampaignB(review) } });
      confirm(false);
      setToast(editingPublished ? "Alterações guardadas na ficha publicada." : publish ? "Ficha publicada." : "Rascunho guardado.");
      await refresh();
    } catch (e) { setFailure(errorMessage(e)); }
    finally { setBusy(""); }
  };
  const downloadPdf = async (id: string) => {
    setFailure(""); setDownload(id);
    try {
      const { url } = await client.campaigns.download({ id });
      const a = document.createElement("a"); a.href = url; a.rel = "noopener noreferrer"; a.referrerPolicy = "no-referrer"; a.click();
    } catch (e) { setFailure(errorMessage(e)); }
    finally { setDownload(""); }
  };
  const archive = async (id: string) => {
    setFailure(""); setToast(""); setBusy("A retirar a campanha…");
    try { await client.campaigns.archive({ id }); setRetire(null); setToast("Campanha retirada do RES/NEG. O PDF continua disponível para consulta."); await refresh(); }
    catch (e) { setFailure(errorMessage(e)); }
    finally { setBusy(""); }
  };
  const removeDraft = async (item: Item) => {
    setFailure(""); setToast(""); setBusy("A eliminar o rascunho…");
    try {
      await client.campaigns.removeDraft({ id: item.id, revision: item.revision });
      setDeleteTarget(null); setToast("Rascunho eliminado."); await refresh();
    } catch (e) { setFailure(errorMessage(e)); await refresh(); }
    finally { setBusy(""); }
  };
  const r = draft?.review;
  const editingPublished = draft?.state === "published";
  const shown = list.data?.items.filter(item =>
    (segmentFilter === "all" || item.review.segment === segmentFilter) &&
    (filter === "all" || (filter === "active" ? status(item, list.data.today) === "Ativa no RES/NEG" : filter === item.state)));
  return <section className="space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3"><ClipboardList className="mt-1 size-6 text-primary" /><div><h1 className="text-2xl font-bold">Campanhas</h1><p className="text-sm text-muted-foreground">Consulte as fichas publicadas e veja quais estão disponíveis no simulador RES/NEG.</p></div></div>
      {admin && <div><input aria-label="PDFs das campanhas" type="file" accept="application/pdf,.pdf" multiple ref={uploadRef} className="hidden" onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length) void load(files); }} /><button type="button" className={primary} disabled={Boolean(busy || draft)} onClick={() => uploadRef.current?.click()}><FilePlus2 className="size-4" /> Carregar fichas PDF</button><p className="mt-1 text-xs text-muted-foreground">Até 2 MiB por PDF · seleção múltipla</p></div>}
    </header>
    {(toast || busy) && <output className="block rounded-lg border border-border bg-card px-4 py-2 text-sm">{busy || toast}</output>}
    {uploadNotices.length > 0 && <ul aria-label="Avisos do carregamento" className="list-disc space-y-1 rounded-lg border border-border bg-card py-2 pl-8 pr-4 text-sm">{uploadNotices.map((notice, i) => <li key={i} className="break-words">{notice}</li>)}</ul>}
    {failure && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-2 text-sm text-destructive">{failure}</p>}
    {admin && draft && r && <section ref={editorRef} className={`${box} scroll-mt-20 space-y-4`} aria-label="Revisão da ficha">
      <div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-bold">{editingPublished ? "Editar revisão da ficha publicada" : "Rever ficha antes de publicar"}</h2><p className="break-all text-sm text-muted-foreground">{draft.filename}</p></div><button className={action} onClick={() => void downloadPdf(draft.id)} disabled={download === draft.id}><FileDown className="size-4" /> PDF original</button></div>
      <p className="text-sm text-muted-foreground">Confirme a validade, o tipo de tarifa e todos os preços com o PDF. Os números nas colunas já incluem os descontos indicados. Não deduza o preço a partir de outra coluna.</p>
      {editingPublished && <p className="text-sm text-muted-foreground">A revisão atual mantém-se publicada até guardar as alterações. O PDF original não será substituído.</p>}
      <fieldset disabled={Boolean(busy)} className="min-w-0 space-y-4">
        {r.detectedTri && <p className="rounded-lg bg-muted p-3 text-sm">Foi detetado um plano tri-horário. Para o simular, selecione «Luz · tri-horária indexada» e confirme o preçário dos três períodos com a ficha original.</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={label}>Nome da campanha<input className={input} maxLength={100} aria-label="Nome da campanha" value={r.name} onChange={e => update({ name: e.target.value })} /></label>
          <label className={label}>Referência<input className={input} maxLength={48} aria-label="Referência" value={r.ref} onChange={e => update({ ref: e.target.value.toUpperCase() })} /></label>
          <label className={label}>Segmento<select className={input} value={r.segment} onChange={e => update({ segment: e.target.value as Review["segment"], ...(e.target.value !== "gr" && r.dualGas ? { dualGas: false } : {}) })}>{Object.entries(SEGMENTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className={label}>Início da validade (opcional)<input className={input} type="date" aria-label="Início da validade" value={r.start} onChange={e => update({ start: e.target.value })} /></label>
          <label className={label}>Fim da validade<input className={input} type="date" aria-label="Fim da validade" value={r.end} onChange={e => update({ end: e.target.value })} /></label>
          <label className={label}>Tipo de preço<select aria-label="Tipo de preço" className={input} value={r.type} onChange={e => update({ type: e.target.value as Review["type"], service: null, ...(e.target.value !== "gas" && r.dualGas ? { dualGas: false } : {}) })}>{Object.entries(TYPES).filter(([k]) => !r.detectedTri || k === "consult" || k === "triIndex").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <div className="space-y-1"><label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" aria-label="Campanha B" checked={isCampaignB(r)} onChange={e => update({ campaignB: e.target.checked })} /> Campanha B</label><p className="text-sm text-muted-foreground">A ficha só entra no RES/NEG quando «Incluir Campanha B» estiver ativo.</p></div>
        {r.segment === "gr" && r.type === "gas" && <div className="space-y-1"><label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" aria-label="Marcar como Dual" checked={Boolean(r.dualGas)} onChange={e => update({ dualGas: e.target.checked })} /> Marcar como Dual</label><p className="text-sm text-muted-foreground">Reservada ao Dual – Residencial; não aparece na simulação de gás individual. Apenas uma campanha publicada pode ter esta marcação.</p></div>}
        {r.type === "triIndex" && <p className="rounded-lg bg-muted p-3 text-sm">Preencha só as potências com tarifa indicada. Se a ficha indicar valores diferentes no texto e na tabela, confirme o valor aplicável antes de publicar. O OMIE estimado é introduzido no simulador por período.</p>}
        {r.type !== "consult" && <>
          {(r.type === "fixed" || r.type === "gas") && <div className="flex flex-wrap items-end gap-3">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" aria-label="Incluir colunas com serviço adicional" checked={r.service !== null} onChange={e => update({ service: e.target.checked ? 0 : null })} /> Incluir colunas com serviço adicional</label>
            {r.service !== null && <div className={label}>Mensalidade do serviço (€, sem IVA)<PriceInput value={r.service || null} title="Mensalidade do serviço" onValue={v => update({ service: v ?? 0 })} /></div>}
            {r.service === null && Object.values(r.prices).some(v => v.length === 5) && <p className="w-full text-sm text-muted-foreground">O OCR detetou cinco colunas. Para simular com serviço, ative-as e indique o preço mensal confirmado. Sem serviço só são usadas as primeiras três.</p>}
          </div>}
          <p className="text-sm text-muted-foreground">Deixe vazias as linhas que não se aplicam. Uma linha com preços tem de estar completa. FE = fatura eletrónica; DD = débito direto.</p>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm"><thead className="bg-muted"><tr><th scope="col" className="min-w-36 p-2 text-left">Potência / período</th>{Array.from({ length: columns(r) }, (_, i) => <th scope="col" key={i} className="min-w-24 p-2 text-right text-xs">{columns(r) === 1 ? "Preço / coeficiente" : i === 2 && r.service === null ? "FE + DD" : PRICE_LABELS[i]}</th>)}</tr></thead>
              <tbody>{priceRows(r).map(([key, name]) => <tr className="border-t border-border" key={key}><th scope="row" className="p-2 text-left font-medium">{name}</th>{Array.from({ length: columns(r) }, (_, i) => <td className="p-1.5" key={i}><PriceInput title={`${name} — ${columns(r) === 1 ? "valor" : i === 2 && r.service === null ? "FE + DD" : PRICE_LABELS[i]}`} value={r.prices[key]?.[i]} onValue={v => { const row = [...(r.prices[key] ?? [])]; while (row.length <= i) row.push(null); row[i] = v; update({ prices: { ...r.prices, [key]: row } }); }} /></td>)}</tr>)}</tbody>
            </table>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" aria-label="Incluir bónus em euros na fatura" checked={r.bonus !== null} onChange={e => update({ bonus: e.target.checked ? { total: 0, per: 0 } : null })} /> Incluir bónus em euros na fatura</label>
          {r.bonus && <div className="grid max-w-md grid-cols-2 gap-3"><div className={label}>Total (€)<PriceInput title="Bónus total" value={r.bonus.total || null} onValue={v => update({ bonus: { ...r.bonus!, total: v ?? 0 } })} /></div><div className={label}>Por fatura (€)<PriceInput title="Bónus por fatura" value={r.bonus.per || null} onValue={v => update({ bonus: { ...r.bonus!, per: v ?? 0 } })} /></div></div>}
        </>}
        <label className={label}>Notas / condições da ficha<textarea className={input} rows={2} maxLength={1500} aria-label="Notas / condições da ficha" value={r.notes} onChange={e => update({ notes: e.target.value })} /></label>
        {draft.evidence && <details className="rounded-lg border border-border p-3 text-sm"><summary className="cursor-pointer font-medium">Ver texto extraído (PDF e OCR)</summary><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words text-xs">{draft.evidence}</pre></details>}
        <label className="flex items-start gap-2 text-sm"><input className="mt-0.5" type="checkbox" aria-label="Confirmei os dados, os preços e as condições de elegibilidade com a ficha original." checked={confirmed} onChange={e => confirm(e.target.checked)} /> Confirmei os dados, os preços e as condições de elegibilidade com a ficha original.</label>
        <div className="flex flex-wrap gap-2"><button className={primary} disabled={Boolean(busy) || !confirmed} onClick={() => void save(true)}>{editingPublished ? "Guardar alterações" : "Publicar ficha"}</button>{!editingPublished && <button className={action} disabled={Boolean(busy)} onClick={() => void save(false)}>Guardar rascunho</button>}<button className={action} disabled={Boolean(busy)} onClick={() => edit(null)}>Fechar revisão</button></div>
      </fieldset>
      {failure && <p className="text-sm text-destructive">{failure}</p>}
    </section>}
    <section className={`${box} space-y-3`} aria-label="Fichas de campanha">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Fichas de campanha</h2>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Filtrar por segmento" className="max-w-full rounded-lg border border-border bg-background p-2 text-sm" value={segmentFilter} onChange={e => setSegmentFilter(e.target.value)}>
            <option value="all">Todos os segmentos</option>
            {Object.entries(SEGMENTS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          <select aria-label="Filtrar fichas" className="rounded-lg border border-border bg-background p-2 text-sm" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Todas</option><option value="active">Ativas no RES/NEG</option><option value="published">Publicadas</option><option value="archived">Retiradas</option>{admin && <option value="draft">Rascunhos</option>}</select>
        </div>
      </div>
      {list.isPending ? <p className="text-sm text-muted-foreground">A consultar fichas…</p> : list.isError ? <p className="text-sm">Não foi possível consultar as fichas. <button type="button" className="text-primary underline" onClick={() => void list.refetch()}>Tentar novamente</button></p> : !shown?.length ? <p className="text-sm text-muted-foreground">Não há fichas para mostrar.</p> : <ul className="divide-y divide-border">{shown.map(item => {
        const badge = status(item, list.data.today);
        return <li key={item.id} className="py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0"><h3 className="break-words font-semibold">{item.review.name || item.filename}</h3><p className="text-xs text-muted-foreground">{item.review.ref || "Sem referência"} · {SEGMENTS[item.review.segment]} · Validade: {date(item.review.end)}</p></div>
            <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-1 text-xs font-medium ${badge === "Ativa no RES/NEG" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{badge}</span>
              {item.review.dualGas && item.state === "published" && <span className="rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">Dual</span>}
              {item.review.campaignB && <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">Campanha B</span>}
              {item.ready && <button className={action} onClick={() => void downloadPdf(item.id)} disabled={download === item.id}><FileDown className="size-4" /> PDF</button>}
              {item.state !== "draft" && <button className={action} aria-expanded={detail === item.id} onClick={() => setDetail(detail === item.id ? null : item.id)}>Detalhes</button>}
              {admin && item.ready && (item.state === "draft" || item.state === "published") && <button className={action} disabled={Boolean(busy || draft)} onClick={() => { if (item.state !== "archived") edit({ ...item, state: item.state }); }}>{item.state === "published" ? "Editar revisão" : "Rever"}</button>}
              {admin && item.state === "draft" && <button className={`${action} text-destructive`} disabled={Boolean(busy || draft)} onClick={() => { setRetire(null); setDeleteTarget(deleteTarget === item.id ? null : item.id); }}>Eliminar rascunho</button>}
              {admin && item.state === "published" && <button className={action} disabled={Boolean(busy || draft)} onClick={() => { setDeleteTarget(null); setRetire(retire === item.id ? null : item.id); }}>Retirar</button>}
            </div>
          </div>
          {admin && item.state === "draft" && deleteTarget === item.id && <div className="mt-2 rounded-lg border border-destructive/40 p-3 text-sm"><p>Eliminar este rascunho e o respetivo PDF? Esta ação não pode ser desfeita.</p><div className="mt-2 flex gap-2"><button className={`${action} text-destructive`} disabled={Boolean(busy || draft)} onClick={() => void removeDraft(item)}>Confirmar eliminação</button><button className={action} disabled={Boolean(busy)} onClick={() => setDeleteTarget(null)}>Cancelar</button></div></div>}
          {retire === item.id && <div className="mt-2 rounded-lg border border-border p-3 text-sm"><p>A campanha deixa de estar disponível no simulador. O PDF permanece acessível.</p><div className="mt-2 flex gap-2"><button className={primary} disabled={Boolean(busy)} onClick={() => void archive(item.id)}>Confirmar retirada</button><button className={action} onClick={() => setRetire(null)}>Cancelar</button></div></div>}
          {detail === item.id && <div className="mt-2 space-y-1 rounded-lg bg-muted/60 p-3 text-sm"><p>{TYPES[item.review.type]} · Início: {date(item.review.start)}</p>{item.review.notes && <p className="whitespace-pre-wrap">{item.review.notes}</p>}<p className="text-muted-foreground">Consulte o PDF para confirmar os preços e as condições completas da oferta.</p></div>}
        </li>;
      })}</ul>}
    </section>
  </section>;
}
