import { useState } from "react";
import { ArrowRight, Download, FileSpreadsheet, Upload } from "lucide-react";
import { Link } from "wouter";
import { PageHeader } from "../components/layout";
import { Spinner } from "../components/status";
import { Button } from "../components/ui/button";
import { useImportClients } from "../queries/clients";
import { useUserOptions } from "../queries/users";
import { errorMessage } from "../lib/api";
import { readClientExcel } from "../lib/client-excel";
import { ROLE_LABEL } from "../../api/shared/constants";
import { IMPORT_COLUMNS, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, importColumns } from "../../api/shared/client-import";

const pendingUrl = "/clientes?atribuicao=pendente";
const previewLimit = 12;

export default function DatabasePage() {
  const users = useUserOptions();
  const importer = useImportClients();
  const [owner, setOwner] = useState("");
  const [fileName, setFileName] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof readClientExcel>> | null>(null);
  const busy = reading || importer.isPending;
  const result = importer.data;

  const load = async (file: File) => {
    importer.reset();
    setFileName(file.name);
    setReading(true);
    setError("");
    setPreview(null);
    try {
      setPreview(await readClientExcel(file));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setReading(false);
    }
  };

  const save = async () => {
    if (!preview?.rows.length || preview.errors.length || busy) return;
    setError("");
    const input = { rows: preview.rows, ownerId: owner ? Number(owner) : null };
    if (new TextEncoder().encode(JSON.stringify(input)).byteLength > IMPORT_MAX_BYTES) {
      setError("Os dados excedem 2 MB. Divida o Excel por ficheiros menores.");
      return;
    }
    try {
      await importer.mutateAsync(input);
      setPreview(null);
      setFileName("");
      setOwner("");
    } catch (e) {
      setError(errorMessage(e));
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
            <label htmlFor="database-owner" className="label">Atribuir a</label>
            <select aria-label="Atribuir a" id="database-owner" className="field" value={owner} onChange={(e) => setOwner(e.target.value)} disabled={busy || users.isLoading || users.isError}>
              <option value="">Atribuir mais tarde</option>
              {(users.data ?? []).map((u) => <option value={u.id} key={u.id}>{u.name} · {ROLE_LABEL[u.role]}</option>)}
            </select>
            <p className="mt-2 text-xs text-muted-foreground">
              {users.isLoading ? "A carregar a equipa…" : users.isError ? "Não foi possível carregar a equipa. Pode importar sem responsável." : "O responsável verá os clientes atribuídos na aba Clientes."}
            </p>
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
              <p className="mt-1 text-sm text-muted-foreground">{preview.rows.length} cliente(s) para importar{preview.rows.length > previewLimit ? ` · a mostrar os primeiros ${previewLimit}` : ""}. Os duplicados serão ignorados sem alterar fichas existentes.</p>
            </div>
            <Button onClick={save} disabled={busy || !preview.rows.length || !!preview.errors.length || (!!owner && users.isError)}>
              {importer.isPending ? <Spinner /> : <Upload />} {importer.isPending ? "A importar…" : "Confirmar importação"}
            </Button>
          </div>
          {!!preview.errors.length && <div role="alert" className="border-y border-red-600/30 bg-red-600/5 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            <p className="font-semibold">Corrija as {preview.errors.length} linha(s) indicadas no Excel e carregue o ficheiro novamente.</p>
            <ul className="mt-1 list-inside list-disc">
              {preview.errors.slice(0, 8).map(({ line, message }) => <li key={line}>Linha {line}: {message}</li>)}
              {preview.errors.length > 8 && <li>Mais {preview.errors.length - 8} linha(s) com erros.</li>}
            </ul>
          </div>}
          {!!preview.rows.length && <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr><th className="px-3 py-2">Linha</th>{importColumns.map((key) => <th key={key} className="whitespace-nowrap px-3 py-2">{IMPORT_COLUMNS[key].label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-border">
                {preview.rows.slice(0, previewLimit).map((row) => <tr key={row.line}>
                  <td className="px-3 py-2 text-muted-foreground">{row.line}</td>
                  {importColumns.map((key) => <td key={key} className="max-w-60 truncate px-3 py-2" title={row[key]}>{row[key] || "—"}</td>)}
                </tr>)}
              </tbody>
            </table>
          </div>}
        </section>
      )}
      {result && <section className="card mt-5 p-4 sm:p-5">
        <h2 className="font-bold">Importação concluída</h2>
        <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">{result.imported} cliente(s) importado(s) · {result.duplicates.length} duplicado(s) ignorado(s).
          {result.imported > 0 && (result.ownerId === null ? " Os novos clientes aguardam atribuição." : " Os novos clientes já estão atribuídos.")}</p>
        {!!result.duplicates.length && <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold">Ver linhas duplicadas</summary>
          <p className="mt-1 text-muted-foreground">{result.duplicates.join(", ")}</p>
        </details>}
        <Button className="mt-3" asChild variant="outline"><Link to={result.ownerId === null ? pendingUrl : "/clientes"}>Ver clientes <ArrowRight /></Link></Button>
      </section>}
    </>
  );
}
