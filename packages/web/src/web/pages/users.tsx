import { ROLE_LABEL, type Role } from "../../api/shared/constants";
import { useState } from "react";
import { ArrowRight, KeyRound, Pencil, Shield, Trash2, UserPlus, Users } from "lucide-react";
import { PageHeader } from "../components/layout";
import { Button } from "../components/ui/button";
import { Modal } from "../components/ui/modal";
import { Spinner } from "../components/status";
import { useMe } from "../components/me";
import { useFeedback } from "../components/feedback";
import { useCreateUser, useDeleteUser, useResetPassword, useTransferClients, useUpdateUserAccess, useUsers } from "../queries/users";
import { errorMessage } from "../lib/api";

export default function UsersPage() {
  const me = useMe();
  const { toast, confirm } = useFeedback();
  const users = useUsers();
  const create = useCreateUser();
  const del = useDeleteUser();
  const updateAccess = useUpdateUserAccess();
  const reset = useResetPassword();
  const transfer = useTransferClients();

  const [form, setForm] = useState({ name: "", username: "", password: "", role: "comercial" as Role });
  const [formError, setFormError] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<{ id: number; name: string; role: Role; active: boolean } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<{ id: number; name: string } | null>(null);
  const [newPass, setNewPass] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.name.trim()) return setFormError("Indique o nome.");
    if (form.username.trim().length < 3) return setFormError("O utilizador deve ter pelo menos 3 caracteres.");
    if (form.password.length < 6) return setFormError("A palavra-passe deve ter pelo menos 6 caracteres.");
    try {
      await create.mutateAsync(form);
      toast(`Utilizador ${form.name} criado.`);
      setForm({ name: "", username: "", password: "", role: "comercial" });
    } catch (err) {
      setFormError(errorMessage(err));
    }
  };

  const closeEdit = () => {
    if (!updateAccess.isPending) setEditFor(null);
  };

  const saveAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFor || updateAccess.isPending) return;
    setEditError(null);
    try {
      const { id, role, active } = editFor;
      await updateAccess.mutateAsync({ id, role, active });
      toast(`Acesso de ${editFor.name} atualizado.`);
      setEditFor(null);
    } catch (err) {
      setEditError(errorMessage(err));
    }
  };

  const remove = async (u: { id: number; name: string; clientCount: number }) => {
    const ok = await confirm({
      title: "Apagar utilizador",
      message: (
        <>
          Tem a certeza que quer apagar <b className="text-foreground">{u.name}</b>?
          {u.clientCount > 0 && (
            <>
              {" "}
              Os seus <b className="text-foreground">{u.clientCount}</b> cliente(s) ficarão sem comercial (pode transferi-los
              antes).
            </>
          )}{" "}
          Os eventos do calendário deste utilizador serão apagados.
        </>
      ),
      confirmLabel: "Apagar",
      danger: true,
    });
    if (!ok) return;
    try {
      await del.mutateAsync({ id: u.id });
      toast("Utilizador apagado.");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const doReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetFor) return;
    setResetError(null);
    if (newPass.length < 6) return setResetError("A palavra-passe deve ter pelo menos 6 caracteres.");
    try {
      await reset.mutateAsync({ id: resetFor.id, password: newPass });
      toast(`Palavra-passe de ${resetFor.name} reposta.`);
      setResetFor(null);
      setNewPass("");
    } catch (err) {
      setResetError(errorMessage(err));
    }
  };

  const doTransfer = async () => {
    if (!fromId || !toId) return toast("Escolha o comercial de origem e o de destino.", "error");
    if (fromId === toId) return toast("Escolha comerciais diferentes.", "error");
    const from = users.data?.find((u) => u.id === Number(fromId));
    const to = users.data?.find((u) => u.id === Number(toId));
    const ok = await confirm({
      title: "Transferir clientes",
      message: (
        <>
          Transferir todos os clientes de <b className="text-foreground">{from?.name}</b> ({from?.clientCount ?? 0}) para{" "}
          <b className="text-foreground">{to?.name}</b>?
        </>
      ),
      confirmLabel: "Transferir",
    });
    if (!ok) return;
    try {
      const r = await transfer.mutateAsync({ fromId: Number(fromId), toId: Number(toId) });
      toast(`${r.moved} cliente(s) transferido(s) para ${to?.name}.`);
      setFromId("");
      setToId("");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  return (
    <>
      <PageHeader title="Utilizadores" subtitle="Gerir perfis, acesso, palavras-passe e carteiras de clientes." />
      <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-6">
          <form onSubmit={submit} className="card rise overflow-hidden" style={{ animationDelay: "60ms" }}>
            <div className="brand-line h-1" />
            <div className="space-y-4 p-5">
              <h2 className="flex items-center gap-2 font-bold">
                <UserPlus className="size-4 text-primary" /> Criar utilizador
              </h2>
              <div>
                <label className="label" htmlFor="users-f1">Nome</label>
                <input aria-label="Nome" id="users-f1" className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="label" htmlFor="users-f2">Utilizador</label>
                <input aria-label="Utilizador" id="users-f2"
                  className="field"
                  value={form.username}
                  autoCapitalize="none"
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="users-f3">Palavra-passe</label>
                <input aria-label="Palavra-passe" id="users-f3"
                  type="password"
                  className="field"
                  value={form.password}
                  autoComplete="new-password"
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="users-f4">Perfil</label>
                <select aria-label="Perfil" id="users-f4"
                  className="field"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                >
                  <option value="comercial">Comercial</option>
                  <option value="admin">Admin</option>
                  <option value="call_center">Call Center</option>
                </select>
              </div>
              {formError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                  {formError}
                </div>
              )}
              <Button type="submit" className="w-full" disabled={create.isPending}>
                {create.isPending && <Spinner />} Criar utilizador
              </Button>
            </div>
          </form>

          <div className="card rise p-5" style={{ animationDelay: "120ms" }}>
            <h2 className="flex items-center gap-2 font-bold">
              <ArrowRight className="size-4 text-orange-500" /> Transferir clientes
            </h2>
            <p className="mt-1 mb-4 text-sm text-muted-foreground">
              Passa todos os clientes de um comercial para outro — útil quando alguém sai ou está de férias.
            </p>
            <div className="space-y-3">
              <div>
                <label className="label" htmlFor="users-f5">De</label>
                <select aria-label="De" id="users-f5" className="field" value={fromId} onChange={(e) => setFromId(e.target.value)}>
                  <option value="">Comercial de origem…</option>
                  {(users.data ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.clientCount})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="users-f6">Para</label>
                <select aria-label="Para" id="users-f6" className="field" value={toId} onChange={(e) => setToId(e.target.value)}>
                  <option value="">Comercial de destino…</option>
                  {(users.data ?? [])
                    .filter((u) => String(u.id) !== fromId)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </div>
              <Button variant="outline" className="w-full" onClick={doTransfer} disabled={transfer.isPending}>
                {transfer.isPending && <Spinner />} Transferir clientes
              </Button>
            </div>
          </div>
        </div>

        <section className="card rise h-fit overflow-hidden" style={{ animationDelay: "90ms" }}>
          <div className="flex items-center gap-2 border-b border-border px-5 py-3">
            <Users className="size-4 text-primary" />
            <h2 className="font-bold">Equipa</h2>
            <span className="ml-auto text-xs text-muted-foreground">{users.data?.length ?? 0} utilizadores</span>
          </div>
          {users.isLoading ? (
            <div className="grid h-48 place-items-center text-primary">
              <Spinner className="size-6" />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {(users.data ?? []).map((u) => (
                <li key={u.id} className="flex flex-col gap-3 px-5 py-3.5 xl:flex-row xl:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#12a097] to-[#1ba3e0] font-display text-sm font-bold text-white">
                      {u.name
                        .split(" ")
                        .map((p) => p[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold">{u.name}</span>
                        {u.role === "admin" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/12 px-2 py-0.5 text-[11px] font-bold text-orange-600 dark:text-orange-300">
                            <Shield className="size-3" /> Admin
                          </span>
                        ) : (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">{ROLE_LABEL[u.role]}</span>
                        )}
                        {!u.active && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">Inativo</span>
                        )}
                        {u.id === me.id && <span className="text-xs text-muted-foreground">(eu)</span>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        @{u.username} · {u.clientCount} cliente{u.clientCount === 1 ? "" : "s"}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 xl:shrink-0">
                    {u.id !== me.id && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditFor({ id: u.id, name: u.name, role: u.role, active: u.active });
                          setEditError(null);
                        }}
                      >
                        <Pencil /> Editar
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setResetFor({ id: u.id, name: u.name });
                        setNewPass("");
                        setResetError(null);
                      }}
                    >
                      <KeyRound /> Repor senha
                    </Button>
                    {u.id !== me.id && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-600 hover:bg-red-500/10 hover:text-red-600"
                        onClick={() => remove(u)}
                      >
                        <Trash2 /> Apagar
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Modal open={!!editFor} onClose={closeEdit} title="Editar utilizador" size="sm">
        {editFor && (
          <form onSubmit={saveAccess} className="space-y-4">
            <p className="text-sm text-muted-foreground">Gerir o acesso de <b className="text-foreground">{editFor.name}</b>.</p>
            <div>
              <label className="label" htmlFor="edit-user-role">Perfil</label>
              <select id="edit-user-role" className="field" value={editFor.role} disabled={updateAccess.isPending}
                onChange={(e) => setEditFor({ ...editFor, role: e.target.value as Role })}>
                {Object.entries(ROLE_LABEL).map(([role, label]) => <option value={role} key={role}>{label}</option>)}
              </select>
            </div>
            <div className="rounded-lg border border-border p-3">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" aria-labelledby="edit-user-inactive-label" className="size-4 accent-primary" checked={!editFor.active} disabled={updateAccess.isPending}
                  onChange={(e) => setEditFor({ ...editFor, active: !e.target.checked })} aria-describedby="edit-user-access-help" />
                <span id="edit-user-inactive-label">Inativar conta</span>
              </label>
              <p id="edit-user-access-help" className="mt-1 text-xs text-muted-foreground">
                Ao guardar, a conta inativa deixa de poder entrar no CRM e as sessões abertas são invalidadas. Os dados são mantidos.
              </p>
            </div>
            {editError && <p role="alert" className="text-sm text-red-600">{editError}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeEdit} disabled={updateAccess.isPending}>Cancelar</Button>
              <Button type="submit" disabled={updateAccess.isPending}>
                {updateAccess.isPending && <Spinner />} Guardar alterações
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!resetFor} onClose={() => setResetFor(null)} title="Repor senha" size="sm">
        <form onSubmit={doReset} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Nova palavra-passe para <b className="text-foreground">{resetFor?.name}</b>.
          </p>
          <input
            aria-label="Nova palavra-passe"
            type="password"
            className="field"
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            placeholder="Mínimo 6 caracteres"
           
            autoComplete="new-password"
          />
          {resetError && <p className="text-sm text-red-600">{resetError}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setResetFor(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={reset.isPending}>
              {reset.isPending && <Spinner />} Guardar
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
