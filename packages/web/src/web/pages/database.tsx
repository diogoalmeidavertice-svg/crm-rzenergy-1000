import { useState } from "react";
import { ArrowRight, Check, Download, FileSpreadsheet, Plus, Trash2, Upload, X } from "lucide-react";
import { Link } from "wouter";
import { useFeedback } from "../components/feedback";
import { PageHeader } from "../components/layout";
import { Spinner } from "../components/status";
import { Button } from "../components/ui/button";
import { Modal } from "../components/ui/modal";
import { useCheckClientImport, useClientImportBatches, useDeleteClientImportBatch, useImportClients } from "../queries/clients";
import { useUsers } from "../queries/users";
import { errorMessage } from "../lib/api";
import { readClientExcel } from "../lib/client-excel";
import { ROLE_LABEL } from "../../api/shared/constants";
import { IMPORT_BATCH_NAME_MAX, IMPORT_COLUMNS, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, importColumns, type ImportAllocation } from "../../api/shared/client-import";

const pendingUrl = "/clientes?atribuicao=pendente";
const batchUrl = (id: string) => `/clientes?base=${id}`;
type Quota = { key: number; owner: string; count: string };
type DuplicateCheck = { newCount: number; duplicates: number[] };

export default function DatabasePage() {
  const { toast } = useFeedback();
  const users = useUsers();
  const importer = useImportClients();
  const checker = useCheckClientImport();
  const batches = useClientImportBatches();
  const deleteBatch = useDeleteClientImportBatch();
  const [batchToDelete, setBatchToDelete] = useState<{ id: string; name: string } | null>(null);
  const [deleteMode, setDeleteMode] = useState<"keep" | "delete" | null>(null);
  const [owner, setOwner] = useState("");
  const [mode, setMode] = useState<ImportAllocation["mode"]>("all");
  const [quotas, setQuotas] = useState<Quota[]>([]);
  const [appliedQuotas, setAppliedQuotas] = useState<Quota[] | null>(null);
  const [duplicateCheck, setDuplicateCheck] = useState<DuplicateCheck | null>(null);
  const [included, setIncluded] = useState(new Set<number>());
  const [selected, setSelected] = useState(new Set<number>());
  const [manual, setManual] = useState(new Map<number, number>());
  const [groupOwner, setGroupOwner] = useState("");
  const [fileName, setFileName] = useState("");
  const [batchName, setBatchName] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof readClientExcel>> | null>(null);
  const busy = reading || checker.isPending || importer.isPending;
  const result = importer.data;
  const rows = preview?.rows ?? [];
  const duplicateLines = new Set(duplicateCheck?.duplicates);
  const importCount = duplicateCheck ? duplicateCheck.newCount + included.size : 0;
  const isEligible = (line: number) => !duplicateLines.has(line) || included.has(line);
  const team = (users.data ?? []).filter((u) => u.active);
  const names = new Map(team.map((u) => [u.id, u.name]));
  const quotaTotal = quotas.reduce((total, q) => total + (Number(q.count) || 0), 0);
  const quotaOverflow = quotaTotal > rows.length;
  const quotaInvalid = quotas.some((q) => !q.owner || !names.has(Number(q.owner)) || !Number.isInteger(Number(q.count)) || Number(q.count) < 1);
  const invalidOwner = mode === "all" ? !!owner && !names.has(Number(owner)) : mode === "manual" && [...manual.values()].some((id) => !names.has(id));
  const quotaShortfall = !!duplicateCheck && quotaTotal > importCount;
  const quotasApplied = appliedQuotas === quotas;
  const canApplyQuotas = !!duplicateCheck && !!quotas.length && !quotaInvalid && !quotaShortfall && !preview?.errors.length;
  const canImport = !busy && !!batchName.trim() && importCount > 0 && !preview?.errors.length && !invalidOwner
    && (mode !== "quantity" || (canApplyQuotas && quotasApplied))
    && (mode !== "manual" || !selected.size);
  const teamOptions = (exclude = new Set<string>()) => team.filter((u) => !exclude.has(String(u.id)))
    .map((u) => <option value={u.id} key={u.id}>{u.name} · {ROLE_LABEL[u.role]}</option>);

  const resetAllocation = () => {
    setMode("all"); setOwner(""); setQuotas([]); setAppliedQuotas(null); setDuplicateCheck(null); setIncluded(new Set()); setManual(new Map()); setSelected(new Set()); setGroupOwner("");
  };
  const chooseDuplicates = (next: Set<number>) => {
    const remainsEligible = (line: number) => !duplicateLines.has(line) || next.has(line);
    setIncluded(next);
    setAppliedQuotas(null);
    setSelected((current) => new Set([...current].filter(remainsEligible)));
    setManual((current) => new Map([...current].filter(([line]) => remainsEligible(line))));
  };
  const editQuota = (key: number, change: Partial<Pick<Quota, "owner" | "count">>) => {
    setQuotas((current) => current.map((q) => q.key === key ? { ...q, ...change } : q));
  };
  const toggleLine = (line: number, checked: boolean) => setSelected((current) => {
    const next = new Set(current);
    if (checked) next.add(line); else next.delete(line);
    return next;
  });
  const applyGroup = () => {
    setManual((current) => {
      const next = new Map(current);
      for (const line of selected) {
        if (groupOwner) next.set(line, Number(groupOwner)); else next.delete(line);
      }
      return next;
    });
    setSelected(new Set());
  };

  const load = async (file: File) => {
    importer.reset();
    setFileName(file.name);
    setBatchName("");
    setReading(true);
    setError("");
    setPreview(null);
    resetAllocation();
    try {
      const parsed = await readClientExcel(file);
      setPreview(parsed);
      if (parsed.rows.length && !parsed.errors.length) {
        setReading(false);
        await checkDuplicates(parsed.rows);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setReading(false);
    }
  };

  const checkDuplicates = async (validRows: typeof rows) => {
    setError("");
    setDuplicateCheck(null);
    setIncluded(new Set());
    setAppliedQuotas(null);
    setManual(new Map());
    setSelected(new Set());
    try {
      setDuplicateCheck(await checker.mutateAsync({ rows: validRows }));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const save = async () => {
    if (!preview || !duplicateCheck || !canImport) return;
    setError("");
    const allocation: ImportAllocation = mode === "quantity"
      ? { mode, quotas: quotas.map((q) => ({ ownerId: Number(q.owner), count: Number(q.count) })) }
      : mode === "manual"
        ? { mode, assignments: [...manual].map(([line, ownerId]) => ({ line, ownerId })) }
        : { mode, ownerId: owner ? Number(owner) : null };
    const input = { batchName: batchName.trim(), rows: preview.rows, allocation, checkedDuplicates: duplicateCheck.duplicates, includeDuplicates: [...included] };
    if (new TextEncoder().encode(JSON.stringify(input)).byteLength > IMPORT_MAX_BYTES) {
      setError("Os dados excedem 2 MB. Divida o Excel por ficheiros menores.");
      return;
    }
    try {
      await importer.mutateAsync(input);
      setPreview(null);
      setFileName("");
      setBatchName("");
      resetAllocation();
    } catch (e) {
      if ((e as { code?: string }).code === "CONFLICT") {
        setDuplicateCheck(null);
        setIncluded(new Set());
        setAppliedQuotas(null);
      }
      setError(errorMessage(e));
    }
  };

  const removeBatch = async () => {
    if (!batchToDelete || !deleteMode || deleteBatch.isPending) return;
    try {
      const { deleted } = await deleteBatch.mutateAsync({ id: batchToDelete.id, mode: deleteMode });
      if (result?.batch.id === batchToDelete.id) importer.reset();
      setBatchToDelete(null);
      toast(deleteMode === "keep" ? "Base eliminada. Os clientes foram mantidos no CRM." :
        `Base eliminada. ${deleted} ${deleted === 1 ? "cliente eliminado" : "clientes eliminados"}.`);
    } catch {
      // Keep the dialog open to show the error and allow retrying.
    }
  };

  return (
    <>
      <PageHeader title="Base de Dados" subtitle="Importe clientes de um Excel e distribua-os pela equipa para contacto."
        actions={<Button asChild variant="outline"><Link to={pendingUrl}>Clientes sem responsável <ArrowRight /></Link></Button>}
      />
      <div className="card rise space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <h2 className="font-bold">Importar do Excel</h2>
              <p className="mt-1 text-sm text-muted-foreground">Use a primeira folha de um ficheiro .xlsx, com cabeçalhos na primeira linha e até {IMPORT_MAX_ROWS.toLocaleString("pt-PT")} clientes por ficheiro.</p>
            </div>
          </div>
          <Button asChild variant="outline"><a href="/modelos/modelo-clientes-rzenergy.xlsx" download><Download /> Descarregar modelo</a></Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="database-file" className="label">Ficheiro Excel</label>
            <input aria-label="Ficheiro Excel" id="database-file" className="field file:mr-3 file:font-semibold" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy}
              onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) void load(file); }} />
            <p className="mt-2 break-words text-xs text-muted-foreground">{fileName || "O nome ou a empresa é obrigatório. As restantes colunas são opcionais."}</p>
          </div>
          <div>
            <label id="database-batch-label" htmlFor="database-batch-name" className="label">Nome da base de dados</label>
            <input id="database-batch-name" aria-labelledby="database-batch-label" className="field" value={batchName} maxLength={IMPORT_BATCH_NAME_MAX} required
              placeholder="Ex.: BTN Negocio - Esposende" disabled={busy || !fileName} onChange={(e) => setBatchName(e.target.value)} />
            <p className="mt-2 text-xs text-muted-foreground">Obrigatório. É o nome que aparece no histórico de importações.</p>
          </div>
        </div>
        {reading && <output className="flex items-center gap-2 text-sm"><Spinner /> A ler o ficheiro…</output>}
        {error && <p role="alert" className="rounded-lg border border-red-600/30 bg-red-600/5 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      </div>
      {preview && (
        <section className="card mt-5 overflow-hidden" aria-label="Pré-visualização da importação">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
            <div>
              <h2 className="font-bold">Pré-visualização</h2>
              <p className="mt-1 text-sm text-muted-foreground">{rows.length} cliente(s) no Excel{duplicateCheck ? ` · ${importCount} a importar` : ""}. Percorra a tabela para ver todas as linhas válidas.</p>
            </div>
            <Button onClick={save} disabled={!canImport}>
              {importer.isPending ? <Spinner /> : <Upload />} {importer.isPending ? "A importar…" : "Confirmar importação"}
            </Button>
          </div>
          {checker.isPending && <output className="flex items-center gap-2 px-4 pb-4 text-sm sm:px-5"><Spinner /> A verificar duplicados…</output>}
          {!duplicateCheck && !busy && !!rows.length && !preview.errors.length && <div className="px-4 pb-4 sm:px-5">
            <Button variant="outline" size="sm" onClick={() => checkDuplicates(rows)}>Verificar duplicados</Button>
          </div>}
          {!!preview.errors.length && <div role="alert" className="border-y border-red-600/30 bg-red-600/5 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            <p className="font-semibold">Corrija as {preview.errors.length} linha(s) indicadas no Excel e carregue o ficheiro novamente.</p>
            <ul className="mt-1 list-inside list-disc">
              {preview.errors.slice(0, 8).map(({ line, message }) => <li key={line}>Linha {line}: {message}</li>)}
              {preview.errors.length > 8 && <li>Mais {preview.errors.length - 8} linha(s) com erros.</li>}
            </ul>
          </div>}
          {!!rows.length && <>
            <div className="space-y-3 border-y border-border bg-muted/20 p-4 sm:px-5">
              {!!duplicateCheck?.duplicates.length && <section aria-label="Decisão sobre duplicados" className="space-y-2 rounded-lg border border-border bg-background p-3">
                <h3 className="font-semibold">Duplicados detetados</h3>
                <p className="text-sm text-muted-foreground">Por defeito são ignorados. Marque na tabela os que quer importar, ou escolha todos. Cada duplicado incluído cria uma nova ficha; nenhuma ficha existente é alterada.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" disabled={busy || included.size === duplicateLines.size} onClick={() => chooseDuplicates(new Set(duplicateLines))}>Incluir todos os duplicados</Button>
                  <Button variant="outline" size="sm" disabled={busy || !included.size} onClick={() => chooseDuplicates(new Set())}>Ignorar todos os duplicados</Button>
                </div>
                <p className="text-sm text-muted-foreground" aria-live="polite">{duplicateCheck.newCount} clientes novos · {duplicateLines.size} linhas duplicadas · {included.size} duplicados a incluir.</p>
              </section>}
              <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="database-mode" className="label">Como atribuir clientes</label>
                  <select aria-label="Como atribuir clientes" id="database-mode" className="field" value={mode} disabled={busy}
                    onChange={(e) => { setMode(e.target.value as ImportAllocation["mode"]); setSelected(new Set()); }}>
                    <option value="all">Toda a lista / sem responsável</option>
                    <option value="quantity">Por quantidade</option>
                    <option value="manual">Selecionar linha a linha</option>
                  </select>
                </div>
                {mode === "all" && <div>
                  <label htmlFor="database-owner" className="label">Atribuir toda a lista a</label>
                  <select aria-label="Atribuir toda a lista a" id="database-owner" className="field" value={owner} disabled={busy || users.isLoading} onChange={(e) => setOwner(e.target.value)}>
                    <option value="">Sem responsável</option>{teamOptions()}
                  </select>
                </div>}
              </div>
              {users.isLoading && <p className="text-xs text-muted-foreground">A carregar a equipa…</p>}
              {users.isError && <p className="text-xs text-muted-foreground">Não foi possível atualizar a equipa.</p>}
              {invalidOwner && <p role="alert" className="text-sm text-red-600">Um responsável deixou de estar disponível. Atualize a atribuição antes de importar.</p>}
              {mode === "quantity" && <div className="space-y-2">
                <p className="text-sm text-muted-foreground">A distribuição segue a ordem do Excel e conta apenas as linhas a importar, incluindo os duplicados que marcar. Se não houver linhas suficientes, ajuste as quantidades.</p>
                {quotas.map((quota, i) => <div key={quota.key} className="grid max-w-2xl grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto]">
                  <div>
                    <label htmlFor={`quota-owner-${quota.key}`} className="label">Responsável {i + 1}</label>
                    <select aria-label={`Responsável ${i + 1}`} id={`quota-owner-${quota.key}`} className="field" value={quota.owner} disabled={busy} onChange={(e) => editQuota(quota.key, { owner: e.target.value })}>
                      <option value="">Escolher…</option>{teamOptions(new Set(quotas.filter((q) => q.key !== quota.key).map((q) => q.owner)))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`quota-count-${quota.key}`} className="label">Quantidade</label>
                    <input aria-label={`Quantidade ${i + 1}`} id={`quota-count-${quota.key}`} type="number" min="1" max={rows.length} step="1" className="field" value={quota.count} disabled={busy} onChange={(e) => editQuota(quota.key, { count: e.target.value })} />
                  </div>
                  <Button variant="ghost" size="icon" aria-label={`Remover distribuição ${i + 1}`} disabled={busy} onClick={() => setQuotas((current) => current.filter((q) => q.key !== quota.key))}><X /></Button>
                </div>)}
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="outline" size="sm" disabled={busy || quotas.length >= team.length || quotas.length >= rows.length}
                    onClick={() => setQuotas((current) => [...current, { key: (current.at(-1)?.key ?? 0) + 1, owner: "", count: "" }])}><Plus /> Adicionar responsável</Button>
                  <Button size="sm" disabled={busy || !canApplyQuotas || quotasApplied} onClick={() => setAppliedQuotas(quotas)}>
                    <Check /> Atribuir por quantidade
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  {quotaTotal} atribuições pedidas. {quotasApplied && canApplyQuotas
                    ? "Distribuição verificada. Confirme a importação para guardar."
                    : "Verifique a distribuição antes de confirmar a importação."}
                </p>
                {quotasApplied && canApplyQuotas && <ul className="flex flex-wrap gap-2" aria-label="Distribuição planeada">
                  {quotas.map((q) => <li key={q.key} className="rounded-full bg-primary/10 px-3 py-1 text-sm">{names.get(Number(q.owner))}: <b>{Number(q.count)}</b></li>)}
                  {quotaTotal < importCount && <li className="rounded-full bg-muted px-3 py-1 text-sm">Sem responsável: <b>{importCount - quotaTotal}</b></li>}
                </ul>}
                {quotaOverflow && <p role="alert" className="text-sm text-red-600">As quantidades ultrapassam o total de clientes no Excel.</p>}
                {quotaShortfall && !quotaOverflow && <p role="alert" className="text-sm text-red-600">
                  Pediu {quotaTotal} atribuições, mas só há {importCount} linhas a importar. Ajuste as quantidades ou reveja os duplicados a incluir.
                </p>}
              </div>}
              {mode === "manual" && <div className="space-y-2">
                <p className="text-sm text-muted-foreground">Marque as linhas na tabela e aplique um responsável. Repita para outros grupos. As restantes ficam sem responsável.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label="Responsável das linhas selecionadas" className="field max-w-72" value={groupOwner} disabled={busy} onChange={(e) => setGroupOwner(e.target.value)}>
                    <option value="">Sem responsável</option>{teamOptions()}
                  </select>
                  <Button variant="outline" size="sm" disabled={busy || !selected.size || (!!groupOwner && !names.has(Number(groupOwner)))} onClick={applyGroup}>Aplicar às linhas selecionadas</Button>
                  <Button variant="ghost" size="sm" disabled={busy || !selected.size} onClick={() => setSelected(new Set())}>Limpar seleção</Button>
                </div>
                <p className="text-xs text-muted-foreground" aria-live="polite">{selected.size} selecionadas · {manual.size} de {importCount} com responsável{selected.size > 0 ? " · Aplique ou limpe a seleção antes de importar." : ""}</p>
              </div>}
            </div>
            {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The scroll area must be reachable by keyboard. */}
            <section className="max-h-[65vh] overflow-auto" aria-label="Lista completa de clientes no Excel" tabIndex={0}>
              <table className="w-full min-w-[960px] text-sm">
                <thead className="sticky top-0 z-10 bg-muted text-left text-xs text-muted-foreground">
                  <tr>
                    {mode === "manual" && <th className="px-3 py-2"><input aria-label="Selecionar todas as linhas a importar" type="checkbox" checked={importCount > 0 && selected.size === importCount} disabled={busy || !importCount}
                      onChange={(e) => setSelected(e.target.checked ? new Set(rows.filter((r) => isEligible(r.line)).map((r) => r.line)) : new Set())} /></th>}
                    <th className="px-3 py-2">Linha</th>
                    {duplicateLines.size > 0 && <th className="px-3 py-2">Duplicado</th>}
                    {mode === "manual" && <th className="px-3 py-2">Responsável</th>}
                    {importColumns.map((key) => <th key={key} className="whitespace-nowrap px-3 py-2">{IMPORT_COLUMNS[key].label}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => <tr key={row.line} className={mode === "manual" && selected.has(row.line) ? "bg-primary/8" : undefined}>
                    {mode === "manual" && <td className="px-3 py-2"><input aria-label={`Selecionar linha ${row.line}: ${row.name}`} type="checkbox" checked={selected.has(row.line)} disabled={busy || !duplicateCheck || !isEligible(row.line)}
                      onChange={(e) => toggleLine(row.line, e.target.checked)} /></td>}
                    <td className="px-3 py-2 text-muted-foreground">{row.line}</td>
                    {duplicateLines.size > 0 && <td className="px-3 py-2">{duplicateLines.has(row.line) ? <label className="flex items-center gap-2 whitespace-nowrap">
                      <input type="checkbox" aria-label={`Incluir duplicado da linha ${row.line}: ${row.name}`} checked={included.has(row.line)} disabled={busy} onChange={(e) => {
                        const next = new Set(included);
                        if (e.target.checked) next.add(row.line); else next.delete(row.line);
                        chooseDuplicates(next);
                      }} /> Incluir
                    </label> : "—"}</td>}
                    {mode === "manual" && <td className="whitespace-nowrap px-3 py-2">{manual.has(row.line) ? names.get(manual.get(row.line)!) ?? "Indisponível" : "—"}</td>}
                    {importColumns.map((key) => <td key={key} className="max-w-60 truncate px-3 py-2" title={row[key]}>{row[key] || "—"}</td>)}
                  </tr>)}
                </tbody>
              </table>
            </section>
          </>}
        </section>
      )}
      {result && <section className="card mt-5 p-4 sm:p-5">
        <h2 className="font-bold">Importação concluída</h2>
        <p className="mt-1 break-words text-sm font-semibold">{result.batch.name}</p>
        <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">{result.imported} cliente(s) importado(s) · {result.duplicates.length} duplicado(s) ignorado(s)
          {result.importedDuplicates > 0 && ` · ${result.importedDuplicates} duplicado(s) incluído(s)`}
          {result.imported > 0 && ` · ${result.unassigned} sem responsável`}.</p>
        {!!result.assigned.length && <ul className="mt-2 flex flex-wrap gap-2" aria-label="Clientes atribuídos por responsável">
          {result.assigned.map((u) => <li key={u.ownerId} className="rounded-full bg-primary/10 px-3 py-1 text-sm">{u.name}: <b>{u.count}</b></li>)}
        </ul>}
        {!!result.duplicates.length && <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold">Ver linhas duplicadas ignoradas</summary>
          <p className="mt-1 text-muted-foreground">{result.duplicates.join(", ")}</p>
        </details>}
        <Button className="mt-3" asChild variant="outline"><Link to={batchUrl(result.batch.id)}>Ver clientes desta base <ArrowRight /></Link></Button>
      </section>}
      <section className="card mt-5 space-y-3 p-4 sm:p-5" aria-label="Histórico de importações">
        <h2 className="font-bold">Histórico de importações</h2>
        {batches.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner /> A carregar importações…</p>}
        {batches.isError && <p role="alert" className="text-sm text-muted-foreground">Não foi possível carregar o histórico.</p>}
        {batches.data?.length === 0 && <p className="text-sm text-muted-foreground">As próximas importações com nome aparecem aqui.</p>}
        {!!batches.data?.length && <ul className="max-h-96 divide-y divide-border overflow-auto">
          {batches.data.map((batch) => <li key={batch.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold">{batch.name}</p>
              <p className="text-xs text-muted-foreground">{batch.createdAt.toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Lisbon" })} · {batch.importedCount} {batch.importedCount === 1 ? "cliente importado" : "clientes importados"}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm"><Link to={batchUrl(batch.id)} aria-label={`Ver clientes da base ${batch.name}`}>Ver clientes <ArrowRight /></Link></Button>
              <Button variant="outline" size="sm" className="text-destructive" aria-label={`Eliminar base ${batch.name}`} disabled={busy || deleteBatch.isPending}
                onClick={() => { deleteBatch.reset(); setDeleteMode(null); setBatchToDelete(batch); }}><Trash2 /> Eliminar base</Button>
            </div>
          </li>)}
        </ul>}
      </section>
      <Modal open={!!batchToDelete} onClose={() => { if (!deleteBatch.isPending) setBatchToDelete(null); }} title="Eliminar base importada" size="sm">
        {batchToDelete && <div className="space-y-4">
          <p className="break-words text-sm text-muted-foreground">A base <strong>{batchToDelete.name}</strong> será removida do histórico. Escolha o que fazer com os clientes desta base.</p>
          <fieldset className="space-y-2" disabled={deleteBatch.isPending}>
            <legend className="mb-2 text-sm font-semibold">O que fazer com os clientes?</legend>
            <label className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm">
              <input type="radio" className="mt-1 accent-primary" name="delete-batch-mode" aria-label="Manter os clientes" checked={deleteMode === "keep"} onChange={() => setDeleteMode("keep")} />
              <span><strong className="block">Manter os clientes</strong><span className="text-muted-foreground">As fichas e os responsáveis mantêm-se no CRM. Só perdem a associação a esta base.</span></span>
            </label>
            <label className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm">
              <input type="radio" className="mt-1 accent-primary" name="delete-batch-mode" aria-label="Eliminar também os clientes" checked={deleteMode === "delete"} onChange={() => setDeleteMode("delete")} />
              <span><strong className="block">Eliminar também os clientes</strong><span className="text-muted-foreground">Elimina as fichas e os respetivos reports. Os eventos mantêm-se, mas deixam de estar associados às fichas. Esta ação não pode ser anulada.</span></span>
            </label>
          </fieldset>
          {deleteBatch.error && <p role="alert" className="text-sm text-destructive">{errorMessage(deleteBatch.error)}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={deleteBatch.isPending} onClick={() => setBatchToDelete(null)}>Cancelar</Button>
            <Button variant="destructive" disabled={!deleteMode || deleteBatch.isPending} onClick={() => void removeBatch()}>
              {deleteBatch.isPending ? <Spinner /> : <Trash2 />}
              {deleteMode === "delete" ? "Eliminar base e clientes" : deleteMode === "keep" ? "Eliminar só a base" : "Confirmar eliminação"}
            </Button>
          </div>
        </div>}
      </Modal>
    </>
  );
}
