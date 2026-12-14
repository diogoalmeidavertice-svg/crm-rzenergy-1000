import { afterEach, expect, test } from "bun:test";
import { submitProposal } from "../packages/web/src/api/lib/proposal-crm";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const settings = { endpoint: new URL("https://greencom.example/api/webhooks/proposal-requests"), token: "fake" };
const client = { id: 123, name: "Teste", nif: "", phone: "", email: "", address: "", consumption: "", services: "eletricidade" };
const attemptId = "79faad35-5f9a-402c-b992-39555518f713";
const confirmed = { id: "request-1", url: "https://greencom.example/pedidos-de-propostas/request-1" };

function mockFetch(handler: typeof fetch) { globalThis.fetch = handler; }

test("recovers a lost confirmation with the same key and payload", async () => {
  const requests: RequestInit[] = [];
  mockFetch((async (_, init) => {
    requests.push(init!);
    if (requests.length === 1) {
      return new Response(new ReadableStream({ start(c) { c.error(new Error("connection lost")); } }), { status: 201 });
    }
    return Response.json(confirmed, { status: 200 });
  }) as typeof fetch);
  expect(await submitProposal(settings, client, attemptId)).toEqual({ requestId: confirmed.id, requestUrl: confirmed.url });
  expect(requests).toHaveLength(2);
  expect(requests[0]!.body).toEqual(requests[1]!.body);
  for (const req of requests) expect(new Headers(req.headers).get("Idempotency-Key")).toBe(attemptId);
});

test("does not retry an explicit rejection", async () => {
  let calls = 0;
  mockFetch((async () => { calls++; return new Response(null, { status: 413 }); }) as typeof fetch);
  await expect(submitProposal(settings, client, attemptId)).rejects.toThrow("limite de tamanho");
  expect(calls).toBe(1);
});

test("stops after two connection failures without confirming the request", async () => {
  let calls = 0;
  mockFetch((async () => { calls++; throw new Error("connection lost"); }) as unknown as typeof fetch);
  await expect(submitProposal(settings, client, attemptId)).rejects.toThrow("Confirme no destino");
  expect(calls).toBe(2);
});
