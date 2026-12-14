import { ORPCError } from "@orpc/server";
import { z } from "zod";
import type { clients } from "../database/schema";
import { isPdf, PDF_TYPE, privatePdfStorage } from "./private-pdfs";
import { SERVICES } from "../shared/constants";

export function getProposalCrmConfig() {
  const token = process.env.PROPOSAL_CRM_TOKEN?.trim();
  const value = process.env.PROPOSAL_CRM_ENDPOINT?.trim();
  if (!token || !value) return null;
  try {
    const endpoint = new URL(value);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash)
      return null;
    return { endpoint, token };
  } catch {
    return null;
  }
}

type ProposalClient = Pick<
  typeof clients.$inferSelect,
  "id" | "name" | "nif" | "phone" | "email" | "address" | "services" | "consumption"
>;

const responseSchema = z.object({
  id: z.string().trim().min(1).max(200),
  url: z.string().max(2048).url(),
  attachmentCount: z.number().int().nonnegative().optional(),
});

export async function submitProposal(
  config: NonNullable<ReturnType<typeof getProposalCrmConfig>>,
  client: ProposalClient,
  attemptId: string,
  files: { key: string; name: string; size: number }[] = [],
) {
  const { endpoint, token } = config;
  // O RZEnergy guarda consumo, potência e fornecedor num único campo livre.
  const consumption = client.consumption.trim();
  if (consumption.length > 250) {
    throw new ORPCError("BAD_REQUEST", {
      message: "O Greencom aceita até 250 caracteres no campo de consumo. Encurte o campo de consumo, potência ou fornecedor, guarde a ficha e volte a enviar.",
    });
  }
  const failed = (reason: string, message: string, upstreamStatus?: number) => {
    // O diagnóstico não inclui URL, token, payload nem corpo da resposta.
    console.warn("[proposal-crm]", { reason, upstreamStatus, attemptId });
    return new ORPCError("BAD_GATEWAY", { message });
  };
  const payload = JSON.stringify({
    id: String(client.id), name: client.name, nif: client.nif, phone: client.phone,
    email: client.email, address: client.address,
    services: SERVICES.filter((service) => client.services.split(",").includes(service)),
    consumption,
  });
  let body: string | FormData = payload;
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: "application/json", "Idempotency-Key": attemptId };
  if (files.length) {
    try {
      const store = privatePdfStorage();
      const pdfs = await Promise.all(files.map(async file => {
        const bytes = await store.read(file.key, file.size);
        if (!isPdf(bytes)) throw new Error("Invalid PDF");
        return new File([new Uint8Array(bytes)], file.name, { type: PDF_TYPE });
      }));
      body = new FormData();
      body.set("proposal", payload);
      for (const pdf of pdfs) body.append("pdf", pdf);
    } catch {
      throw failed("attachment_read", "Não foi possível ler os PDFs. Nenhum pedido foi enviado. Tente novamente.");
    }
  } else {
    headers["Content-Type"] = "application/json";
  }
  const timeouts = files.length ? [35_000, 45_000] : [20_000, 30_000];
  for (const [index, timeout] of timeouts.entries()) {
    const signal = AbortSignal.timeout(timeout);
    let result;
    try {
      const response = await fetch(endpoint, { method: "POST", redirect: "manual", signal, headers, body });
      const text = response.ok ? await response.text() : undefined;
      if (!response.ok) await response.body?.cancel().catch(() => undefined);
      result = { status: response.status, ok: response.ok, text };
    } catch {
      // O destino pode ter gravado o pedido antes de a ligação cair. Reutilizar
      // a mesma chave e o mesmo corpo permite recuperar a confirmação.
      if (index === 0) {
        console.warn("[proposal-crm] retry", { reason: signal.aborted ? "timeout" : "network", attemptId });
        continue;
      }
      throw failed(signal.aborted ? "timeout" : "network", signal.aborted
        ? "O CRM de propostas demorou demasiado a responder. Confirme no destino se o pedido foi criado antes de repetir."
        : "A ligação ao CRM de propostas foi interrompida. Confirme no destino se o pedido foi criado antes de repetir.");
    }
    return confirmProposal(result);
  }
  throw failed("network", "Não foi possível obter a confirmação do CRM de propostas.");

  function confirmProposal({ status, ok, text }: { status: number; ok: boolean; text?: string }) {
    if (!ok) {
      const message = status === 415 && files.length
        ? "O Greencom ainda não aceita anexos PDF. O pedido não foi enviado. Peça ao administrador para atualizar o Greencom."
        : status === 409 && files.length
          ? "Os PDFs deste reenvio não correspondem ao pedido anterior. Confirme no Greencom se o pedido anterior foi criado."
          : status === 413
            ? "O Greencom rejeitou o pedido por exceder o limite de tamanho. Reduza o tamanho total dos PDFs e tente novamente."
          : status >= 300 && status < 400
        ? "O endereço configurado redireciona para outra página. Use o endereço direto da API de propostas."
        : status === 401 || status === 403
          ? "O CRM de propostas recusou a autenticação. Peça ao administrador para verificar a configuração."
          : status === 404 || status === 405
            ? "O CRM de propostas não disponibiliza a operação de envio neste endereço. Peça ao administrador para verificar o endpoint."
            : status === 400 || status === 422
              ? "O CRM de propostas rejeitou os dados do pedido. Peça ao administrador para verificar os campos exigidos pelo destino."
              : `O CRM de propostas não confirmou o pedido (HTTP ${status}). Confirme no destino se foi criado antes de repetir.`;
      throw failed("http", message, status);
    }

    let json: unknown;
    try { json = JSON.parse(text ?? ""); } catch { /* Validação abaixo. */ }
    const parsed = responseSchema.safeParse(json);
    if (!parsed.success)
      throw failed("response_format", "O CRM de propostas respondeu sem o identificador ou a ligação esperados. Confirme no destino se o pedido foi criado antes de repetir.", status);
    if (files.length && parsed.data.attachmentCount !== files.length)
      throw failed("attachment_confirmation", "O Greencom não confirmou todos os PDFs. Verifique o pedido no destino antes de repetir.", status);
    const url = new URL(parsed.data.url);
    if (url.protocol !== "https:" || url.origin !== endpoint.origin || url.username || url.password)
      throw failed("response_url", "O CRM de propostas devolveu uma ligação que não pertence ao endereço autorizado. Confirme o pedido no CRM de destino.", status);
    return { requestId: parsed.data.id, requestUrl: url.href };
  }
}
