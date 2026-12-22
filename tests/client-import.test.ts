import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("CRM integration: named imports, Call Center permissions, shared templates, internal chat and energy campaigns", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rz-quantity-"));
  const path = join(dir, "test.sqlite");
  const sqlite = new Database(path);
  const env = { DATABASE_URL: pathToFileURL(path).href, DATABASE_AUTH_TOKEN: "", JWT_SECRET: "only-for-the-isolated-import-test", S3_ENDPOINT: "" };
  const prior = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    sqlite.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, username TEXT, role TEXT, active INTEGER, session_version INTEGER);
      INSERT INTO users VALUES (1, 'Admin A', 'admin-a', 'admin', 1, 0), (2, 'Admin B', 'admin-b', 'admin', 1, 0), (3, 'Comercial', 'sales', 'comercial', 1, 0),
        (4, 'Call Center', 'call', 'call_center', 1, 0), (5, 'Inativo', 'disabled', 'comercial', 0, 0);
      CREATE TABLE clients (id INTEGER PRIMARY KEY, name TEXT, nif TEXT DEFAULT '', phone TEXT DEFAULT '',
        email TEXT DEFAULT '', address TEXT DEFAULT '', cpe TEXT DEFAULT '', cui TEXT DEFAULT '', potencia TEXT DEFAULT '',
        escalao TEXT DEFAULT '', services TEXT DEFAULT '', consumption TEXT DEFAULT '', status TEXT DEFAULT 'em_espera',
        owner_id INTEGER, created_by_id INTEGER, notes TEXT DEFAULT '', created_at INTEGER, updated_at INTEGER);
      CREATE TABLE reports (id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, author_id INTEGER,
        author_name TEXT DEFAULT 'Teste', status TEXT DEFAULT 'em_espera', text TEXT DEFAULT 'Histórico privado', created_at INTEGER DEFAULT 0);
      CREATE TABLE events (id INTEGER PRIMARY KEY, client_id INTEGER, owner_id INTEGER,
        title TEXT DEFAULT '', date TEXT DEFAULT '', time TEXT DEFAULT '', notes TEXT DEFAULT '', created_at INTEGER DEFAULT 0);
    `);
    sqlite.exec(await Bun.file(new URL("../migrations/001-client-pdfs.sql", import.meta.url)).text());
    sqlite.exec(await Bun.file(new URL("../migrations/004-client-import-batches.sql", import.meta.url)).text());
    sqlite.exec(await Bun.file(new URL("../migrations/005-chat.sql", import.meta.url)).text());
    sqlite.exec(await Bun.file(new URL("../migrations/006-script-templates.sql", import.meta.url)).text());
    sqlite.exec(`INSERT INTO script_templates VALUES ('7ce0aa8e-4f00-4c48-a6a8-2ff98261a903', 'email', 'Assunto anterior', 'Corpo anterior', 0)`);
    sqlite.exec(await Bun.file(new URL("../migrations/007-script-template-email-title.sql", import.meta.url)).text());
    sqlite.exec(await Bun.file(new URL("../migrations/008-energy-campaigns.sql", import.meta.url)).text());
    sqlite.exec(await Bun.file(new URL("../migrations/009-client-simulations.sql", import.meta.url)).text());
    sqlite.exec(await Bun.file(new URL("../migrations/010-standalone-proposals.sql", import.meta.url)).text());
    const { default: app } = await import("../packages/web/src/api");
    const { signSession } = await import("../packages/web/src/api/lib/session");
    const admin = await signSession(1, 0);
    const sales = await signSession(3, 0);
    const call = await signSession(4, 0);
    const request = (path: string, input: unknown, token = admin) => app.request(`/api/rpc/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ json: input }),
    });
    const rpc = (method: "check" | "import", input: object, token = admin) => request(`clientImport/${method}`,
      method === "import" ? { batchName: "BTN Negocio - Esposende", ...input } : input, token);
    const rowsFor = (prefix: string) => Array.from({ length: 132 }, (_, i) => ({
      line: i + 2, name: `${prefix}-${i}`, cpe: `${prefix}-${i}`, cui: "", nif: "",
      phone: "", email: "", address: "", potencia: "", escalao: "", notes: "",
    }));
    const allocation = { mode: "quantity", quotas: [{ ownerId: 1, count: 50 }, { ownerId: 2, count: 82 }] };
    const rows = rowsFor("fresh");
    const getOwners = (prefix: string) => sqlite.query<{ owner_id: number }, [string]>("SELECT owner_id FROM clients WHERE cpe LIKE ? ORDER BY id")
      .all(`${prefix}-%`).map((r) => r.owner_id);

    expect((await rpc("check", { rows }, "")).status).toBe(401);
    expect((await rpc("check", { rows }, sales)).status).toBe(403);
    expect((await rpc("import", { rows, ownerId: 1 })).status).toBe(400);
    expect((await rpc("import", { rows, allocation })).status).toBe(400);
    expect((await rpc("import", { rows, allocation, checkedDuplicates: [], batchName: "   " })).status).toBe(400);
    expect((await (await rpc("check", { rows })).json()).json).toEqual({ newCount: 132, duplicates: [] });
    expect(getOwners("fresh")).toEqual([]);
    const success = await rpc("import", { rows, allocation, checkedDuplicates: [] });
    expect(success.status).toBe(200);
    const first = (await success.json()).json;
    expect(first.assigned.map((u: { count: number }) => u.count)).toEqual([50, 82]);
    expect(getOwners("fresh")).toEqual([...Array(50).fill(1), ...Array(82).fill(2)]);

    const mixed = rowsFor("mixed");
    const seed = sqlite.query("INSERT INTO clients (name, cpe, owner_id) VALUES (?, ?, 1)");
    for (const row of mixed.slice(0, 90)) seed.run(row.name, row.cpe);
    const checked = (await (await rpc("check", { rows: mixed })).json()).json;
    expect(checked).toEqual({ newCount: 42, duplicates: mixed.slice(0, 90).map((r) => r.line) });
    expect((await rpc("import", { rows: mixed, allocation, checkedDuplicates: checked.duplicates })).status).toBe(400);
    const smaller = { mode: "quantity", quotas: [{ ownerId: 1, count: 20 }, { ownerId: 2, count: 21 }] };
    seed.run(mixed[90].name, mixed[90].cpe); // another import after the check
    expect((await rpc("import", { rows: mixed, allocation: smaller, checkedDuplicates: checked.duplicates })).status).toBe(409);
    expect(getOwners("mixed")).toEqual(Array(91).fill(1));
    const rechecked = (await (await rpc("check", { rows: mixed })).json()).json;
    expect((await rpc("import", { rows: mixed, allocation: smaller, checkedDuplicates: rechecked.duplicates })).status).toBe(200);
    expect(getOwners("mixed")).toEqual([...Array(111).fill(1), ...Array(21).fill(2)]);

    const optional = rowsFor("optional").slice(0, 4);
    seed.run(optional[0].name, optional[0].cpe);
    optional[3].cpe = optional[2].cpe;
    const options = (await (await rpc("check", { rows: optional })).json()).json;
    expect(options).toEqual({ newCount: 2, duplicates: [2, 5] });
    const input = { rows: optional, allocation: { mode: "all", ownerId: 2 }, checkedDuplicates: options.duplicates };
    expect((await rpc("import", { ...input, includeDuplicates: [3] })).status).toBe(400);
    const chosen = await rpc("import", { ...input, includeDuplicates: [2] });
    expect(chosen.status).toBe(200);
    expect((await chosen.json()).json).toMatchObject({ imported: 3, duplicates: [5], importedDuplicates: 1 });
    expect(getOwners("optional")).toEqual([1, 2, 2, 2]);

    const full = rowsFor("include-all");
    for (const row of full.slice(0, 90)) seed.run(row.name, row.cpe);
    const fullCheck = (await (await rpc("check", { rows: full })).json()).json;
    const fullResponse = await rpc("import", { batchName: "  BTN Negocio - Braga  ", rows: full, allocation, checkedDuplicates: fullCheck.duplicates, includeDuplicates: fullCheck.duplicates });
    expect(fullResponse.status).toBe(200);
    const last = (await fullResponse.json()).json;
    expect(last).toMatchObject({ batch: { name: "BTN Negocio - Braga" }, imported: 132, duplicates: [], importedDuplicates: 90, assigned: [{ count: 50 }, { count: 82 }] });
    expect(getOwners("include-all")).toEqual([...Array(140).fill(1), ...Array(82).fill(2)]);
    expect(last.batch.id).not.toBe(first.batch.id);
    expect((await request("clientImport/listBatches", undefined, "")).status).toBe(401);
    expect((await request("clientImport/listBatches", undefined, sales)).status).toBe(403);
    const batches = (await (await request("clientImport/listBatches", undefined)).json()).json;
    expect(batches).toHaveLength(4);
    expect(batches.find((b: { id: string }) => b.id === first.batch.id)).toMatchObject({ name: "BTN Negocio - Esposende", importedCount: 132 });
    const jsonOf = async (path: string, input?: unknown, token = admin) => {
      const response = await request(path, input, token);
      expect(response.status).toBe(200);
      return (await response.json()).json;
    };
    expect((await request("clients/batchOptions", undefined, "")).status).toBe(401);
    expect((await request("clientImport/listBatches", undefined, call)).status).toBe(403);
    expect((await jsonOf("clients/batchOptions")).map(({ id }: { id: string }) => id))
      .toEqual(batches.map(({ id }: { id: string }) => id));
    expect((await jsonOf("clients/batchOptions", undefined, call)).map(({ id }: { id: string }) => id))
      .toEqual(batches.map(({ id }: { id: string }) => id));
    expect(await jsonOf("clients/batchOptions", undefined, sales)).toEqual([]);
    const batchFilter = { importBatchId: last.batch.id };
    expect(await jsonOf("clients/list", batchFilter, sales)).toMatchObject({ total: 0, items: [] });
    expect(await jsonOf("clients/list", { ...batchFilter, ownerId: 2 }, call)).toMatchObject({ total: 132 });
    expect(await jsonOf("clients/list", { ...batchFilter, search: "not-present" }, call)).toMatchObject({ total: 0 });
    const salesClient = sqlite.query<{ id: number }, [string]>("SELECT id FROM clients WHERE import_batch_id = ? AND owner_id = 2 LIMIT 1").get(last.batch.id)!;
    expect((await request("clients/assign", { ids: [salesClient.id], ownerId: 3 })).status).toBe(200);
    expect(await jsonOf("clients/batchOptions", undefined, sales))
      .toEqual([{ id: last.batch.id, name: last.batch.name, createdAt: expect.anything() }]);
    expect(await jsonOf("clients/list", { ...batchFilter, ownerId: 2 }, sales)).toMatchObject({
      total: 1, items: [expect.objectContaining({ id: salesClient.id, ownerId: 3 })],
    });
    expect(await jsonOf("clients/list", { importBatchId: first.batch.id }, sales)).toMatchObject({ total: 0, items: [] });
    expect((await request("clients/assign", { ids: [salesClient.id], ownerId: 2 })).status).toBe(200);
    expect(await jsonOf("clients/batchOptions", undefined, sales)).toEqual([]);
    const filtered = (await (await request("clients/list", { importBatchId: last.batch.id, ownerId: 2 })).json()).json;
    expect(filtered.total).toBe(82);
    expect(filtered.items.every((r: { name: string }) => r.name.startsWith("include-all-"))).toBe(true);
    expect(sqlite.query("SELECT count(*) AS n FROM clients WHERE cpe LIKE 'include-all-%' AND import_batch_id IS NULL").get()).toEqual({ n: 90 });

    const remove = (id: string, mode: string, token = admin) => request("clientImport/deleteBatch", { id, mode }, token);
    expect((await remove(first.batch.id, "delete", "")).status).toBe(401);
    expect((await remove(first.batch.id, "delete", sales)).status).toBe(403);
    expect((await request("clientImport/deleteBatch", { id: first.batch.id })).status).toBe(400);

    const freshId = sqlite.query<{ id: number }, [string]>("SELECT id FROM clients WHERE import_batch_id = ? LIMIT 1").get(first.batch.id)!.id;
    const targetId = sqlite.query<{ id: number }, [string]>("SELECT id FROM clients WHERE import_batch_id = ? LIMIT 1").get(last.batch.id)!.id;
    for (const id of [freshId, targetId]) {
      sqlite.query("INSERT INTO reports (id, client_id) VALUES (?, ?)").run(id, id);
      sqlite.query("INSERT INTO events (id, client_id) VALUES (?, ?)").run(id, id);
      sqlite.query("INSERT INTO client_pdfs (id, client_id, slot, name, size) VALUES (?, ?, 1, 'Teste.pdf', 10)").run(String(id), id);
    }

    const keep = await remove(first.batch.id, "keep");
    expect(keep.status).toBe(200);
    expect((await keep.json()).json).toEqual({ deleted: 0 });
    expect(getOwners("fresh")).toEqual([...Array(50).fill(1), ...Array(82).fill(2)]);
    expect(sqlite.query("SELECT count(*) AS n FROM clients WHERE cpe LIKE 'fresh-%' AND import_batch_id IS NULL").get()).toEqual({ n: 132 });

    const resolveWeb = createRequire(new URL("../packages/web/package.json", import.meta.url)).resolve;
    const { createORPCClient } = await import(resolveWeb("@orpc/client"));
    const { RPCLink } = await import(resolveWeb("@orpc/client/fetch"));
    const makeRpc = (token: string, site = "same-origin") => createORPCClient(new RPCLink({
      url: "http://crm.test/api/rpc", headers: { Authorization: `Bearer ${token}`, "Sec-Fetch-Site": site },
      fetch: request => Promise.resolve(app.request(request)),
    })).clientSimulations;
    const objects = new Map<string, ArrayBuffer>();
    const store = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req) {
      const { pathname } = new URL(req.url);
      if (req.method === "PUT") { objects.set(pathname, await req.arrayBuffer()); return new Response(null); }
      if (req.method === "DELETE") { objects.delete(pathname); return new Response(null, { status: 204 }); }
      const file = objects.get(pathname);
      return file ? new Response(file) : new Response(null, { status: 404 });
    } });
    const storageEnv = { S3_ENDPOINT: `http://127.0.0.1:${store.port}`, S3_BUCKET: "test", S3_ACCESS_KEY_ID: "test", S3_SECRET_ACCESS_KEY: "test" };
    const priorStorage = Object.fromEntries(Object.keys(storageEnv).map(key => [key, process.env[key]]));
    Object.assign(process.env, storageEnv);
    try {
      const simulations = makeRpc(admin);
      const pdf = new File(["%PDF-1.3 synthetic test"], "Simulação.pdf", { type: "application/pdf" });
      const input = { clientId: targetId, pdf, simulator: "res-neg" as const };
      expect((await request("clientSimulations/list", { clientId: targetId }, "")).status).toBe(401);
      expect((await request("clientSimulations/list", { clientId: targetId }, sales)).status).toBe(403);
      await expect(makeRpc(sales).save(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(makeRpc(admin, "cross-site").save(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(simulations.save({ ...input, pdf: new File(["not a PDF"], "invalid.pdf", { type: "application/pdf" }) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      const [first, second] = await Promise.all([simulations.save(input), simulations.save(input)]);
      expect(second).toEqual(first);
      expect(objects.size).toBe(1);
      expect(await simulations.list({ clientId: targetId })).toEqual([expect.objectContaining({ ...first, name: pdf.name, simulator: "res-neg" })]);
      expect(await simulations.list({ clientId: freshId })).toEqual([]);
      await expect(makeRpc(sales).download({ clientId: targetId, ...first })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(simulations.download({ clientId: freshId, ...first })).rejects.toMatchObject({ code: "NOT_FOUND" });
      const { url } = await simulations.download({ clientId: targetId, ...first });
      expect(new URL(url).searchParams.get("X-Amz-Expires")).toBe("60");
      expect(await (await fetch(url)).text()).toBe(await pdf.text());
      const history = { simulator: "res-neg" as const };
      expect((await request("clientSimulations/history", history, "")).status).toBe(401);
      expect((await request("clientSimulations/clientOptions", { search: "" }, "")).status).toBe(401);
      expect((await request("clientSimulations/download", { clientId: null, ...first }, "")).status).toBe(401);
      expect(await simulations.history(history)).toEqual({ items: [expect.objectContaining({ ...first, clientId: targetId, name: pdf.name, createdAt: expect.any(Date) })], hasMore: false });
      expect((await makeRpc(sales).history(history)).items).toEqual([]);
      const target = sqlite.query<{ name: string }, [number]>("SELECT name FROM clients WHERE id = ?").get(targetId)!;
      expect((await simulations.clientOptions({ search: target.name })).items).toContainEqual(expect.objectContaining({ id: targetId }));
      expect((await makeRpc(call).clientOptions({ search: target.name })).items).toEqual([]);
      expect((await simulations.clientOptions({ search: "%" })).items).toEqual([]);
      const standaloneInput = { ...input, clientId: null, simulator: "medem" as const };
      const [detached, duplicate] = await Promise.all([makeRpc(sales).save(standaloneInput), makeRpc(sales).save(standaloneInput)]);
      expect(duplicate).toEqual(detached);
      expect(objects.size).toBe(2);
      const medem = { simulator: "medem" as const };
      expect((await makeRpc(sales).history(medem)).items).toEqual([expect.objectContaining({ ...detached, clientId: null, clientName: null, name: pdf.name })]);
      expect((await simulations.history(medem)).items).toHaveLength(1);
      expect((await makeRpc(call).history(medem)).items).toEqual([]);
      await expect(makeRpc(call).download({ clientId: null, ...detached })).rejects.toMatchObject({ code: "NOT_FOUND" });
      const detachedDownload = await makeRpc(sales).download({ clientId: null, ...detached });
      expect(await (await fetch(detachedDownload.url)).text()).toBe(await pdf.text());
      sqlite.query("UPDATE clients SET owner_id = 3 WHERE id = ?").run(targetId);
      expect(await makeRpc(sales).list({ clientId: targetId })).toHaveLength(1);
      sqlite.query("UPDATE clients SET owner_id = 2 WHERE id = ?").run(targetId);
      const linkedId = { clientId: targetId, ...first };
      const standaloneId = { clientId: null, ...detached };
      expect((await request("clientSimulations/remove", linkedId, "")).status).toBe(401);
      await expect(makeRpc(admin, "cross-site").remove(linkedId)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(makeRpc(sales).remove(linkedId)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(simulations.remove({ ...linkedId, clientId: freshId })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(makeRpc(call).remove(standaloneId)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(objects.size).toBe(2);
      expect(await simulations.remove(linkedId)).toEqual({ ok: true });
      expect(await simulations.list({ clientId: targetId })).toEqual([]);
      expect((await simulations.history(history)).items).toEqual([]);
      await expect(simulations.download(linkedId)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect((await fetch(url)).status).toBe(404);
      await simulations.save(input); // keep exercising client deletion cleanup as well
      expect((await remove(last.batch.id, "delete", sales)).status).toBe(403);
      const purge = await remove(last.batch.id, "delete");
      expect(purge.status).toBe(200);
      expect((await purge.json()).json).toEqual({ deleted: 132 });
      expect(sqlite.query("SELECT client_id FROM client_simulations").all()).toEqual([]);
      expect(objects.size).toBe(1); // Removing a client never deletes standalone proposals.
      expect(await makeRpc(sales).remove(standaloneId)).toEqual({ ok: true });
      expect((await makeRpc(sales).history(medem)).items).toEqual([]);
      expect((await fetch(detachedDownload.url)).status).toBe(404);
      expect(objects.size).toBe(0);
      expect((await simulations.history(history)).items).toEqual([]);
    } finally {
      store.stop(true);
      for (const [key, value] of Object.entries(priorStorage)) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
      }
    }
    expect(getOwners("include-all")).toEqual(Array(90).fill(1)); // Original duplicates survive.
    expect(getOwners("mixed")).toEqual([...Array(111).fill(1), ...Array(21).fill(2)]);
    expect(sqlite.query("SELECT client_id FROM reports").all()).toEqual([{ client_id: freshId }]);
    expect(sqlite.query("SELECT client_id FROM client_pdfs").all()).toEqual([{ client_id: freshId }]);
    expect(sqlite.query("SELECT client_id FROM events ORDER BY id").all()).toEqual([{ client_id: freshId }, { client_id: null }]);
    expect((await remove(last.batch.id, "delete")).status).toBe(404);
    const remaining = (await (await request("clientImport/listBatches", undefined)).json()).json;
    expect(remaining.map((b: { id: string }) => b.id).sort()).toEqual(batches.map((b: { id: string }) => b.id)
      .filter((id: string) => id !== first.batch.id && id !== last.batch.id).sort());

    const inactive = await signSession(5, 0);
    const chat = (action: string, input?: unknown, token = admin) => request(`chat/${action}`, input, token);
    const resultOf = async (response: Promise<Response>) => {
      const r = await response;
      expect(r.status).toBe(200);
      return (await r.json()).json;
    };
    const { id: otherClientId } = await resultOf(request("clients/create", { name: "Ficha de outra equipa", ownerId: 2 }));
    const { id: otherEventId } = await resultOf(request("events/create", {
      title: "Contacto de outra equipa", date: "2026-12-21", clientId: otherClientId, ownerId: 2,
    }));
    sqlite.query("INSERT INTO reports (client_id, author_id) VALUES (?, 2)").run(otherClientId);
    const editClient = { id: otherClientId, name: "Ficha revista", phone: "910000000", ownerId: 4 };
    const editEvent = { id: otherEventId, title: "Contacto remarcado", date: "2026-12-22", time: "14:30", notes: "Confirmado", ownerId: 4 };
    const range = { from: "2026-12-01", to: "2026-12-31", ownerId: 2 };
    for (const [path, input] of [
      ["clients/list", { search: "Ficha de outra equipa" }], ["clients/options", undefined], ["clients/get", { id: otherClientId }],
      ["clients/update", editClient], ["events/list", range], ["events/upcoming", { today: range.from }], ["events/update", editEvent],
    ] as const) expect((await request(path, input, "")).status).toBe(401);
    expect((await resultOf(request("clients/list", { search: "Ficha de outra equipa" }, call))).items)
      .toEqual([expect.objectContaining({ id: otherClientId, ownerId: 2, ownerName: "Admin B" })]);
    expect(await resultOf(request("clients/options", undefined, call)))
      .toContainEqual(expect.objectContaining({ id: otherClientId }));
    expect(await resultOf(request("clients/get", { id: otherClientId }, call)))
      .toMatchObject({ ownerId: 2, createdById: 1, reports: [] });
    expect((await request("clients/get", { id: otherClientId }, sales)).status).toBe(403);
    expect((await request("clients/update", editClient, sales)).status).toBe(403);
    await resultOf(request("clients/update", editClient, call));
    expect(await resultOf(request("clients/get", { id: otherClientId }, call)))
      .toMatchObject({ name: "Ficha revista", phone: "910000000", ownerId: 2, reports: [] });
    expect(await resultOf(request("events/list", range, call))).toEqual([
      expect.objectContaining({ id: otherEventId, ownerId: 2, clientId: otherClientId, clientName: "Ficha revista" }),
    ]);
    expect((await request("events/update", editEvent, sales)).status).toBe(403);
    await resultOf(request("events/update", { ...editEvent, clientId: otherClientId }, call));
    await resultOf(request("events/update", editEvent, call)); // Omitting clientId must not unlink the client.
    expect(await resultOf(request("events/upcoming", { today: range.from }, call))).toEqual([
      expect.objectContaining({ ...editEvent, ownerId: 2, clientId: otherClientId }),
    ]);
    await resultOf(request("events/update", { ...editEvent, clientId: null }, call));
    expect(await resultOf(request("events/list", range, call))).toEqual([expect.objectContaining({ id: otherEventId, clientId: null })]);
    for (const [path, input] of [
      ["clients/delete", { id: otherClientId }], ["clients/deleteSelected", { ids: [otherClientId] }], ["clients/assign", { ids: [otherClientId], ownerId: 4 }],
      ["events/delete", { id: otherEventId }],
      ["reports/create", { clientId: otherClientId, status: "em_espera", text: "Teste" }],
      ["events/scheduleContact", { clientId: otherClientId, date: editEvent.date, time: editEvent.time }],
      ["clientSimulations/list", { clientId: otherClientId }], ["proposals/create", { clientId: otherClientId, attemptId: crypto.randomUUID() }],
    ] as const) expect((await request(path, input, call)).status).toBe(403);
    expect(await resultOf(request("reports/list", {}, call))).toEqual([]);
    expect((await request("clientAttachments/list", { clientId: freshId }, call)).status).toBe(403);

    const templates = (action: string, input: object, token = admin) => request(`scriptTemplates/${action}`, input, token);
    const guiao = { kind: "script", heading: "Primeiro contacto", body: "Bom dia!\n\nComo posso ajudar?" };
    const email = { kind: "email", emailTitle: "Informação", heading: "Envio de informação", body: "Olá,\n\nSegue a informação pedida.\nCumprimentos" };
    for (const token of ["", inactive]) {
      expect((await templates("list", { kind: "script" }, token)).status).toBe(401);
      expect((await templates("save", guiao, token)).status).toBe(401);
    }
    expect(await resultOf(templates("list", { kind: "script" }, call))).toEqual([]);
    expect((await templates("save", { ...guiao, body: " \n " })).status).toBe(400);
    expect((await templates("save", { ...email, heading: "Assunto\nSegunda linha" })).status).toBe(400);
    expect((await templates("save", { ...email, kind: "other" })).status).toBe(400);
    const firstScript = await resultOf(templates("save", guiao));
    const secondScript = await resultOf(templates("save", { ...guiao, heading: "Seguimento" }));
    expect((await templates("save", { ...email, emailTitle: undefined })).status).toBe(400);
    expect((await templates("save", { ...email, emailTitle: "   " })).status).toBe(400);
    const [legacy] = await resultOf(templates("list", { kind: "email" }, sales));
    expect(legacy).toMatchObject({ heading: "Assunto anterior", emailTitle: null, body: "Corpo anterior" });
    await resultOf(templates("save", { ...legacy, kind: "email", emailTitle: "Modelo antigo" }));
    expect(await resultOf(templates("list", { kind: "email" }, sales))).toEqual([{ ...legacy, emailTitle: "Modelo antigo" }]);
    const firstTemplate = await resultOf(templates("save", email));
    const secondTemplate = await resultOf(templates("save", { ...email, emailTitle: "Agradecer", heading: "Agradecimento" }));
    for (const token of [sales, call]) {
      expect((await templates("save", email, token)).status).toBe(403);
      expect((await templates("save", { ...guiao, id: firstScript.id }, token)).status).toBe(403);
      expect(await resultOf(templates("list", { kind: "script" }, token))).toEqual(expect.arrayContaining([
        { id: firstScript.id, heading: guiao.heading, emailTitle: null, body: guiao.body },
        { id: secondScript.id, heading: "Seguimento", emailTitle: null, body: guiao.body },
      ]));
      expect(await resultOf(templates("list", { kind: "email" }, token))).toEqual(expect.arrayContaining([
        { id: firstTemplate.id, heading: email.heading, emailTitle: email.emailTitle, body: email.body },
        { id: secondTemplate.id, heading: "Agradecimento", emailTitle: "Agradecer", body: email.body },
      ]));
    }
    expect((await templates("save", { ...email, id: firstScript.id })).status).toBe(404);
    await resultOf(templates("save", { ...email, id: firstTemplate.id, body: "Corpo revisto." }));
    expect(await resultOf(templates("list", { kind: "email" }, sales))).toEqual(expect.arrayContaining([
      { id: firstTemplate.id, heading: email.heading, emailTitle: email.emailTitle, body: "Corpo revisto." },
    ]));

    for (const [action, data] of Object.entries({ overview: undefined, messages: { peerId: null }, send: { peerId: null, body: "Teste" }, markRead: { peerId: null, through: 1 } })) {
      expect((await chat(action, data, "")).status).toBe(401);
      expect((await chat(action, data, inactive)).status).toBe(401);
    }
    expect((await chat("send", { peerId: 5, body: "Teste" }, sales)).status).toBe(404);
    expect((await chat("send", { peerId: 3, body: "Teste" }, sales)).status).toBe(400);
    expect((await chat("send", { peerId: null, body: "   " }, sales)).status).toBe(400);
    expect((await chat("send", { peerId: null, body: "x".repeat(2001) }, sales)).status).toBe(400);
    const general = await resultOf(chat("send", { peerId: null, body: "  Olá equipa  " }, sales));
    const dm1 = await resultOf(chat("send", { peerId: 4, body: "Mensagem privada" }, sales));
    const dm2 = await resultOf(chat("send", { peerId: 4, body: "Segunda mensagem" }, sales));
    const reply = await resultOf(chat("send", { peerId: 3, body: "Resposta" }, call));
    expect((await resultOf(chat("messages", { peerId: null }))).items).toEqual([expect.objectContaining({ id: general.id, body: "Olá equipa" })]);
    expect((await resultOf(chat("messages", { peerId: 3 }))).items).toEqual([]); // admins cannot read other people's messages
    expect((await resultOf(chat("messages", { peerId: 3 }, call))).items.map((m: { id: number }) => m.id)).toEqual([dm1.id, dm2.id, reply.id]);
    expect((await resultOf(chat("overview"))).totalUnread).toBe(1);
    expect((await resultOf(chat("overview", undefined, sales))).totalUnread).toBe(1);
    expect(await resultOf(chat("overview", undefined, call))).toMatchObject({ totalUnread: 3, generalUnread: 1, people: expect.arrayContaining([expect.objectContaining({ id: 3, unread: 2 })]) });
    expect((await chat("markRead", { peerId: 3, through: dm2.id })).status).toBe(404);
    expect((await chat("markRead", { peerId: null, through: dm2.id }, call)).status).toBe(404);
    await resultOf(chat("markRead", { peerId: 3, through: dm1.id }, call));
    expect((await resultOf(chat("overview", undefined, call))).totalUnread).toBe(2);
    await resultOf(chat("markRead", { peerId: 3, through: dm2.id }, call));
    await resultOf(chat("markRead", { peerId: 3, through: dm1.id }, call));
    expect((await resultOf(chat("overview", undefined, call))).totalUnread).toBe(1);
    await resultOf(chat("markRead", { peerId: null, through: general.id }, call));
    expect((await resultOf(chat("overview", undefined, call))).totalUnread).toBe(0);
    const seedChat = sqlite.query("INSERT INTO chat_messages (room, sender_id, sender_name, body, created_at) VALUES ('general', 1, 'Admin A', ?, 1000)");
    for (let i = 0; i < 55; i++) seedChat.run(`Histórico ${i}`);
    const latest = await resultOf(chat("messages", { peerId: null }, call));
    const older = await resultOf(chat("messages", { peerId: null, before: latest.nextBefore }, call));
    expect(latest.items).toHaveLength(50);
    expect(older.items).toHaveLength(6);
    expect(older.nextBefore).toBeNull();

    const { emptyReview } = await import("../packages/web/src/api/shared/campaigns");
    const newCampaign = sqlite.query("INSERT INTO energy_campaigns (id, filename, size, object_key, review, created_at) VALUES (?, 'ficha.pdf', 12, 'private/file.pdf', ?, '2026-01-01')");
    const id = crypto.randomUUID(), tri = crypto.randomUUID();
    newCampaign.run(id, JSON.stringify(emptyReview));
    newCampaign.run(tri, JSON.stringify({ ...emptyReview, detectedTri: true }));
    const energy = (method: string, input?: unknown, token = admin) => request(`campaigns/${method}`, input, token);
    const fixed = { ...emptyReview, name: "Campanha de teste", ref: "FIXEDTEST", end: "2099-12-31", type: "fixed", prices: { p5: [0.6, 0.55, 0.5], s: [0.2, 0.19, 0.18] } };
    const review = { id, revision: 0, evidence: "OCR: só para administradores", publish: true, confirmed: true, review: fixed };
    for (const [method, input] of Object.entries({ list: undefined, catalog: undefined, prepare: { filename: "ficha.pdf", size: 12 }, finish: { id }, save: review, archive: { id }, removeDraft: { id, revision: 0 }, download: { id, inline: true } })) {
      expect((await energy(method, input, "")).status).toBe(401);
      if (["prepare", "finish", "save", "archive", "removeDraft"].includes(method)) for (const token of [sales, call]) expect((await energy(method, input, token)).status).toBe(403);
    }
    expect((await energy("download", { id, inline: true }, sales)).status).toBe(404);
    expect((await resultOf(energy("list", undefined, sales))).items).toEqual([]);
    expect((await resultOf(energy("catalog", undefined, sales))).lr).toEqual([]);
    expect((await energy("save", { ...review, confirmed: false })).status).toBe(400);
    expect((await energy("save", { ...review, id: tri })).status).toBe(400);
    await resultOf(energy("save", { ...review, id: tri, review: { ...fixed, type: "consult", ref: "TRIHOIND264" } }));
    await resultOf(energy("save", review));
    expect((await energy("save", review)).status).toBe(409);
    expect((await resultOf(energy("list", undefined, sales))).items).toEqual(expect.arrayContaining([expect.objectContaining({ id, state: "published", evidence: "" })]));
    expect((await resultOf(energy("catalog", undefined, call))).lr).toEqual([{ ...fixed, id, campaignB: false }]);
    Object.assign(process.env, storageEnv);
    try {
      for (const inline of [true, undefined]) {
        const { url } = await resultOf(energy("download", { id, inline }, sales));
        const signed = new URL(url);
        expect(signed.pathname).toBe("/test/private/file.pdf");
        expect(signed.searchParams.get("response-content-type")).toBe(inline ? "application/pdf" : "application/octet-stream");
        expect(signed.searchParams.get("response-content-disposition")).toStartWith(inline ? "inline;" : "attachment;");
        expect(signed.searchParams.get("X-Amz-Expires")).toBe("60");
      }
    } finally {
      for (const [key, value] of Object.entries(priorStorage)) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
      }
    }
    const published = (await resultOf(energy("list"))).items.find((item: { id: string }) => item.id === id);
    const edited = { ...fixed, name: "Campanha de teste revista", campaignB: true };
    const edit = { ...review, revision: 1, review: edited };
    expect((await energy("save", edit, sales)).status).toBe(403);
    expect((await energy("save", { ...edit, confirmed: false })).status).toBe(400);
    expect((await energy("save", { ...edit, publish: false })).status).toBe(409);
    expect((await energy("save", { ...edit, review: { ...edited, prices: {} } })).status).toBe(400);
    expect((await energy("save", { ...edit, review: { ...edited, ref: "TRIHOIND264", type: "consult" } })).status).toBe(409);
    expect((await energy("save", { ...edit, id: tri })).status).toBe(400);
    expect((await resultOf(energy("catalog", undefined, sales))).lr).toEqual([{ ...fixed, id, campaignB: false }]);
    expect(await resultOf(energy("save", edit))).toEqual({ id, revision: 2 });
    expect((await energy("save", edit)).status).toBe(409);
    expect((await resultOf(energy("catalog", undefined, sales))).lr).toEqual([{ ...edited, id }]);
    expect((await resultOf(energy("list", undefined, sales))).items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id, review: edited, state: "published", publishedAt: published.publishedAt, filename: published.filename, ready: true, evidence: "" }),
    ]));
    expect(sqlite.query("SELECT object_key FROM energy_campaigns WHERE id = ?").get(id)).toEqual({ object_key: "private/file.pdf" });
    expect((await energy("removeDraft", { id, revision: 2 })).status).toBe(409);
    const gasA = crypto.randomUUID(), gasB = crypto.randomUUID();
    newCampaign.run(gasA, JSON.stringify(emptyReview));
    newCampaign.run(gasB, JSON.stringify(emptyReview));
    const dualGas = { ...emptyReview, name: "Gás Dual", ref: "GASDUALA", segment: "gr", type: "gas", end: "2099-12-31", dualGas: true, prices: { term0: [0.4, 0.35, 0.3], energy0: [0.15, 0.13, 0.1] } };
    const publishA = { ...review, id: gasA, review: dualGas };
    const publishB = { ...review, id: gasB, review: { ...dualGas, ref: "GASDUALB" } };
    expect((await energy("save", { ...publishA, review: { ...dualGas, segment: "gn" } })).status).toBe(400);
    expect((await energy("save", { ...publishA, review: { ...dualGas, type: "consult" } })).status).toBe(400);
    const parallelDual = await Promise.all([energy("save", publishA), energy("save", publishB)]);
    expect(parallelDual.map(r => r.status).sort()).toEqual([200, 409]);
    const winner = parallelDual[0]!.ok ? publishA : publishB;
    const loser = winner === publishA ? publishB : publishA;
    expect((await resultOf(energy("catalog", undefined, sales))).gr).toEqual([{ ...winner.review, id: winner.id, campaignB: false }]);
    expect(await resultOf(energy("save", { ...winner, revision: 1 }))).toEqual({ id: winner.id, revision: 2 });
    await resultOf(energy("save", { ...winner, revision: 2, review: { ...winner.review, dualGas: false } }));
    await resultOf(energy("save", loser));
    expect((await resultOf(energy("catalog", undefined, sales))).gr.filter((item: { dualGas?: boolean }) => item.dualGas).map((item: { ref: string }) => item.ref)).toEqual([loser.review.ref]);
    const upload = crypto.randomUUID();
    newCampaign.run(upload, JSON.stringify(emptyReview));
    expect((await energy("removeDraft", { id: upload, revision: 1 })).status).toBe(409);
    expect((await energy("removeDraft", { id: upload, revision: 0 })).status).toBe(200);
    expect((await energy("download", { id: upload })).status).toBe(404);
    expect((await energy("removeDraft", { id: upload, revision: 0 })).status).toBe(409);
    await resultOf(energy("archive", { id }));
    expect((await energy("save", { ...edit, revision: 2 })).status).toBe(409);
    expect((await resultOf(energy("catalog", undefined, sales))).lr).toEqual([]);
    expect((await resultOf(energy("list", undefined, sales))).items).toEqual(expect.arrayContaining([expect.objectContaining({ id, state: "archived", ready: true })]));

    const triReviewed = { ...fixed, ref: "TRIHOIND264", type: "triIndex", segment: "ln", detectedTri: true, prices: { p11: [1.65], lossP: [1.2], lossC: [1.18], lossV: [1.13], accessP: [0.25], accessC: [0.05], accessV: [0.015], mfrr: [0.002], q: [0.025] } };
    expect((await energy("save", { ...review, id: tri, revision: 1, review: triReviewed })).status).toBe(200);
    expect((await resultOf(energy("catalog", undefined, sales))).ln).toEqual([{ ...triReviewed, id: tri, campaignB: false }]);
    await resultOf(request("users/delete", { id: 4 }));
    expect((await chat("overview", undefined, call)).status).toBe(401);
    expect((await energy("catalog", undefined, call)).status).toBe(401);
    expect((await resultOf(chat("messages", { peerId: 4 }, sales))).items).toEqual([]);
  } finally {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    sqlite.close();
    await rm(dir, { recursive: true, force: true });
  }
});
