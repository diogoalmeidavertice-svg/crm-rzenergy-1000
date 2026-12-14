import { useRef, useState } from "react";
import { Send } from "lucide-react";
import { errorMessage } from "../lib/api";
import { useProposalAvailability, useRequestProposal } from "../queries/proposals";
import { useClientPdfs } from "../queries/client-pdfs";
import { Spinner } from "./status";
import { ClientPdfs } from "./client-pdfs";
import { Button } from "./ui/button";

export function ProposalAction({ clientId }: { clientId: number }) {
  const availability = useProposalAvailability();
  const request = useRequestProposal();
  const files = useClientPdfs(clientId);
  const readyPdfs = files.data?.filter(file => file.ready).length ?? 0;
  const [filesBusy, setFilesBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sent, setSent] = useState(false);
  const attempt = useRef<string | null>(null);
  const sending = useRef(false);
  const pdfsReady = files.isSuccess && !filesBusy && !files.data.some(file => !file.ready);
  const ready = availability.data?.configured && !availability.isError;
  const message = errorMessage(request.error);
  const proposalError = /^Bad Gateway$/i.test(message)
    ? "Não foi possível confirmar o pedido. Verifique no CRM de propostas se foi criado antes de repetir."
    : message;

  const send = async () => {
    if (!ready || !pdfsReady || sending.current) return;
    sending.current = true;
    try {
      attempt.current ??= crypto.randomUUID();
      await request.mutateAsync({ clientId, attemptId: attempt.current });
      setSent(true);
      setConfirming(false);
    } catch {
      // A mutação mantém o erro visível na confirmação.
    } finally {
      sending.current = false;
    }
  };

  return (
    <>
      <ClientPdfs clientId={clientId} locked={request.isPending} onBusy={setFilesBusy} />
    <section aria-label="Propostas" className="mt-5 rounded-lg border border-border bg-muted/40 p-3.5">
      <output className={sent ? "block text-sm font-semibold" : "sr-only"}>
        {sent ? "Pedido Enviado" : null}
      </output>
      {sent ? null : confirming ? (
        <>
          <p className="text-sm text-muted-foreground">
            Serão enviados o nome, NIF, contactos, morada, serviços e dados de consumo guardados nesta ficha{readyPdfs ? ` e ${readyPdfs} ${readyPdfs === 1 ? "PDF" : "PDFs"}` : ""}. As notas internas e os reports não serão enviados.
          </p>
          {files.isSuccess && files.data.some(file => !file.ready) && <p className="mt-2 text-sm text-muted-foreground">Remova os carregamentos incompletos antes de enviar.</p>}
          {request.isError && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{proposalError}</p>}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={request.isPending} onClick={() => setConfirming(false)}>Cancelar</Button>
            <Button type="button" disabled={!ready || !pdfsReady || request.isPending} onClick={() => void send()}>
              {request.isPending && <Spinner />}
              {request.isPending ? "A enviar…" : "Enviar pedido"}
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-sm text-muted-foreground">
            {availability.isLoading ? "A verificar a ligação…" : availability.isError ? "Não foi possível verificar a ligação." : ready ? "Enviar os dados guardados para o CRM de propostas." : "A ligação ao CRM de propostas ainda não está configurada."}
          </p>
          <Button type="button" variant="outline" disabled={!ready || !pdfsReady} onClick={() => setConfirming(true)}>
            <Send className="size-4" /> Pedir Propostas
          </Button>
        </div>
      )}
    </section>
    </>
  );
}
