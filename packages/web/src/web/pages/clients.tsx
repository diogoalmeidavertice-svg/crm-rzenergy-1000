import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "wouter";
import { ChevronLeft, ChevronRight, Mail, Phone, Plus, Search, Trash2, UserPlus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "../components/layout";
import { Button } from "../components/ui/button";
import { ServiceChips, Spinner, StatusBadge } from "../components/status";
import { useMe } from "../components/me";
import { useFeedback } from "../components/feedback";
import { ClientFormModal } from "../components/client-form";
import { useAssignClients, useClientBatchOptions, useClients, useDeleteClient, useDeleteSelectedClients, type ClientFilters } from "../queries/clients";
import { useUserOptions } from "../queries/users";
import { errorMessage } from "../lib/api";
import { SERVICES, SERVICE_LABEL, STATUSES, STATUS_LABEL, type ClientStatus, type Service } from "../../api/shared/constants";
import { importBatchId } from "../../api/shared/client-import";

export default function ClientsPage() {
  const me = useMe();
  const isAdmin = me.role === "admin";
  const showOwner = me.role !== "comercial";
  const { toast, confirm } = useFeedback();
  const [searchInput, setSearchInput] = useState("");
  const [params, setParams] = useSearchParams();
  const assignment = isAdmin ? params.get("atribuicao") ?? "" : "";
  const ownerFilter = assignment === "pendente" || (/^[1-9]\d*$/.test(assignment) && Number.isSafeInteger(Number(assignment))) ? assignment : "";
  const batchFilter = importBatchId.safeParse(params.get("base")).data ?? "";
  const [filters, setFilters] = useState<ClientFilters>({ search: "", status: null, service: null, page: 1 });
  const [openId, setOpenId] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignTo, setAssignTo] = useState<string>("");
  const list = useClients({ ...filters, unassigned: ownerFilter === "pendente", ownerId: ownerFilter && ownerFilter !== "pendente" ? Number(ownerFilter) : undefined, importBatchId: batchFilter || undefined });
  const batches = useClientBatchOptions();
  const users = useUserOptions();
  const del = useDeleteClient();
  const deleteSelected = useDeleteSelectedClients();
  const assign = useAssignClients();
  const busy = del.isPending || deleteSelected.isPending || assign.isPending;
  const stale = list.isPlaceholderData || searchInput.trim() !== filters.search || list.isError;
  const setUrlFilter = (key: "atribuicao" | "base", value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    setSelected(new Set());
    setFilters((f) => f.page === 1 ? f : { ...f, page: 1 });
  }, [ownerFilter, batchFilter]);

  // pesquisa com pequeno atraso; volta à página 1
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.search === searchInput.trim() ? f : { ...f, search: searchInput.trim(), page: 1 })), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const pageIds = useMemo(() => items.map((i) => i.id), [items]);
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));

  const toggleAll = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allSelected) pageIds.forEach((id) => n.delete(id));
      else pageIds.forEach((id) => n.add(id));
      return n;
    });
  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const remove = async (c: { id: number; name: string }) => {
    const ok = await confirm({
      title: "Apagar cliente",
      message: (
        <>
          Tem a certeza que quer apagar <b className="text-foreground">{c.name}</b>? Os reports deste cliente também serão
          apagados e os eventos do calendário deixam de estar associados.
        </>
      ),
      confirmLabel: "Apagar cliente",
      danger: true,
    });
    if (!ok) return;
    try {
      await del.mutateAsync({ id: c.id });
      setSelected((s) => {
        const n = new Set(s);
        n.delete(c.id);
        return n;
      });
      toast("Cliente apagado.");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const removeSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    if (ids.length > 1000) return toast("Selecione até 1000 clientes de cada vez.", "error");
    const ok = await confirm({
      title: "Apagar clientes selecionados",
      message: <>
        Vai apagar definitivamente <b className="text-foreground">{ids.length} {ids.length === 1 ? "cliente" : "clientes"}</b>.
        Os respetivos reports serão apagados e os eventos do calendário deixarão de estar associados. Esta ação não pode ser desfeita.
      </>,
      confirmLabel: "Confirmar eliminação",
      danger: true,
    });
    if (!ok) return;
    try {
      const { deleted } = await deleteSelected.mutateAsync({ ids });
      setSelected(new Set());
      toast(deleted === 0 ? "Os clientes selecionados já não existem." : deleted === 1 ? "1 cliente apagado." : `${deleted} clientes apagados.`);
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const doAssign = async () => {
    if (!assignTo) return toast("Escolha o responsável.", "error");
    const target = users.data?.find((u) => u.id === Number(assignTo));
    const ok = await confirm({
      title: "Atribuir clientes",
      message: (
        <>
          Atribuir <b className="text-foreground">{selected.size}</b> cliente(s) a{" "}
          <b className="text-foreground">{target?.name}</b>?
        </>
      ),
      confirmLabel: "Atribuir",
    });
    if (!ok) return;
    try {
      await assign.mutateAsync({ ids: [...selected], ownerId: Number(assignTo) });
      toast(`${selected.size} cliente(s) atribuído(s) a ${target?.name}.`);
      setSelected(new Set());
      setAssignTo("");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const setFilter = (patch: Partial<ClientFilters>) => {
    setSelected(new Set());
    setFilters((f) => ({ ...f, ...patch, page: 1 }));
  };
  const hasFilters = !!(searchInput || filters.status || filters.service || ownerFilter || batchFilter);
  const selectedOnOtherPages = selected.size - pageIds.filter((id) => selected.has(id)).length;

  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle={isAdmin ? "Todos os clientes de eletricidade, gás e solar." : me.role === "call_center" ? "Consulte e edite as fichas de todos os clientes." : "Os clientes que lhe estão atribuídos."}
        actions={
          <Button onClick={() => setOpenId(0)}>
            <Plus /> Novo cliente
          </Button>
        }
      />

      <div className="card rise mb-4 flex flex-col gap-3 p-3 sm:flex-row sm:flex-wrap sm:items-center" style={{ animationDelay: "60ms" }}>
        <div className="relative flex-1 sm:min-w-56">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input aria-label="Pesquisar por nome, NIF, telefone ou email…"
            className="field pl-9"
            placeholder="Pesquisar por nome, NIF, telefone ou email…"
            value={searchInput}
            onChange={(e) => { setSearchInput(e.target.value); setSelected(new Set()); }}
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <select
            aria-label="Filtrar por estado"
            className="field w-auto max-w-full flex-1 sm:w-44 sm:flex-none"
            value={filters.status ?? ""}
            onChange={(e) => setFilter({ status: (e.target.value || null) as ClientStatus | null })}
          >
            <option value="">Todos os estados</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por serviço"
            className="field w-auto max-w-full flex-1 sm:w-44 sm:flex-none"
            value={filters.service ?? ""}
            onChange={(e) => setFilter({ service: (e.target.value || null) as Service | null })}
          >
            <option value="">Todos os serviços</option>
            {SERVICES.map((s) => (
              <option key={s} value={s}>
                {SERVICE_LABEL[s]}
              </option>
            ))}
          </select>
          {isAdmin && (
            <select aria-label="Filtrar por responsável" className="field w-full sm:w-52" value={ownerFilter}
              onChange={(e) => setUrlFilter("atribuicao", e.target.value)}>
              <option value="">Todos os responsáveis</option>
              <option value="pendente">Sem responsável</option>
              {ownerFilter && ownerFilter !== "pendente" && !users.data?.some((u) => String(u.id) === ownerFilter) && (
                <option value={ownerFilter}>{users.isLoading ? "A carregar responsável…" : "Responsável indisponível"}</option>
              )}
              {(users.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
          <select aria-label="Filtrar por base de dados" className="field w-full sm:w-56" value={batchFilter}
            onChange={(e) => setUrlFilter("base", e.target.value)}>
            <option value="">Todas as bases de dados</option>
            {batchFilter && !batches.data?.some((batch) => batch.id === batchFilter) && (
              <option value={batchFilter}>{batches.isPending ? "A carregar base…" : "Base indisponível"}</option>
            )}
            {!batchFilter && !batches.data?.length && (
              <option disabled>{batches.isPending ? "A carregar bases…" : batches.isError ? "Não foi possível carregar as bases" : "Sem bases disponíveis"}</option>
            )}
            {(batches.data ?? []).map((batch) => <option key={batch.id} value={batch.id}>{batch.name} · {batch.createdAt.toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Lisbon" })}</option>)}
          </select>
        </div>
        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete("atribuicao");
              next.delete("base");
              setParams(next, { replace: true });
              setSelected(new Set());
              setSearchInput("");
              setFilters({ search: "", status: null, service: null, page: 1 });
            }}
          >
            <X /> Limpar
          </Button>
        )}
      </div>

      {isAdmin && selected.size > 0 && (
        <div className="rise mb-4 flex flex-col gap-3 rounded-xl border border-primary/40 bg-accent px-4 py-3 sm:flex-row sm:items-center">
          <span className="text-sm font-semibold text-accent-foreground">
            {selected.size} {selected.size === 1 ? "cliente selecionado" : "clientes selecionados"}
            {selectedOnOtherPages > 0 && <span className="block text-xs font-normal">{selectedOnOtherPages} noutras páginas</span>}
          </span>
          <div className="flex flex-1 flex-wrap items-center gap-2 sm:justify-end">
            <select aria-label="Responsável" className="field h-9 w-auto min-w-48" value={assignTo} disabled={busy || users.isLoading || users.isError} onChange={(e) => setAssignTo(e.target.value)}>
              <option value="">Escolher responsável…</option>
              {(users.data ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <Button size="sm" onClick={doAssign} disabled={busy || stale || !assignTo}>
              {assign.isPending ? <Spinner /> : <UserPlus />} Atribuir selecionados
            </Button>
            <Button size="sm" variant="destructive" onClick={removeSelected} disabled={busy || stale}>
              {deleteSelected.isPending ? <Spinner /> : <Trash2 />} Apagar selecionados
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(new Set())}>
              Limpar seleção
            </Button>
          </div>
        </div>
      )}

      <div className="card rise overflow-hidden" style={{ animationDelay: "120ms" }}>
        {list.isLoading ? (
          <div className="grid h-64 place-items-center text-primary">
            <Spinner className="size-6" />
          </div>
        ) : list.isError ? (
          <p className="py-16 text-center text-sm text-red-600">{errorMessage(list.error)}</p>
        ) : items.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-semibold">{hasFilters ? "Nenhum cliente encontrado." : "Ainda não existem clientes."}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {hasFilters ? "Experimente outros filtros." : "Crie o primeiro cliente para começar."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {isAdmin && (
                    <th className="w-10 py-3 pl-4">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--primary)]"
                        checked={allSelected}
                        onChange={toggleAll}
                        disabled={busy || stale}
                        aria-label="Selecionar todos nesta página"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3">Nome / NIF</th>
                  <th className="px-4 py-3">Contactos</th>
                  <th className="px-4 py-3">Serviços</th>
                  <th className="px-4 py-3">Estado</th>
                  {showOwner && <th className="px-4 py-3">Responsável</th>}
                </tr>
              </thead>
              <tbody className={cn("divide-y divide-border", list.isPlaceholderData && "opacity-60")}>
                {items.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setOpenId(c.id)}
                    className={cn("cursor-pointer transition-colors hover:bg-muted/50", selected.has(c.id) && "bg-accent/60")}
                  >
                    {isAdmin && (
                      <td className="py-3 pl-4" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--primary)]"
                          checked={selected.has(c.id)}
                          disabled={busy || stale}
                          onChange={() => toggle(c.id)}
                          aria-label={`Selecionar ${c.name}`}
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="font-semibold">{c.name}</div>
                      <div className="text-xs text-muted-foreground">{c.nif ? `NIF ${c.nif}` : "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {c.phone && (
                        <div className="flex items-center gap-1.5">
                          <Phone className="size-3 text-muted-foreground" />
                          {c.phone}
                        </div>
                      )}
                      {c.email && (
                        <div className="mt-0.5 flex items-center gap-1.5 text-muted-foreground">
                          <Mail className="size-3" />
                          <span className="max-w-[200px] truncate">{c.email}</span>
                        </div>
                      )}
                      {!c.phone && !c.email && <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <ServiceChips services={c.services} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.status} />
                    </td>
                    {showOwner && (
                      <td className="px-4 py-3" aria-label="Responsável">
                        <div className="flex items-center justify-between gap-2">
                          <span className={cn("text-sm", !c.ownerName && "italic text-muted-foreground")}>
                            {c.ownerName ?? "Sem responsável"}
                          </span>
                          {isAdmin && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void remove(c);
                              }}
                              disabled={busy || stale}
                              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold text-red-600 hover:bg-red-500/10"
                            >
                              <Trash2 className="size-3.5" /> Apagar
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.data && list.data.total > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm sm:flex-row">
            <span className="text-muted-foreground">
              {list.data.total} cliente{list.data.total === 1 ? "" : "s"} - página {list.data.page} de {list.data.pages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy || stale || list.data.page <= 1}
                onClick={() => setFilters((f) => ({ ...f, page: Math.max(1, list.data!.page - 1) }))}
              >
                <ChevronLeft /> Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || stale || list.data.page >= list.data.pages}
                onClick={() => setFilters((f) => ({ ...f, page: list.data!.page + 1 }))}
              >
                Seguinte <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </div>

      <ClientFormModal clientId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
