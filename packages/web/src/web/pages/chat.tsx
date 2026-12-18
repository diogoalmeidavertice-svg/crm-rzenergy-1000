import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Hash, LockKeyhole, MessageCircle, Search, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABEL } from "../../api/shared/constants";
import { CHAT_MAX_LENGTH } from "../../api/shared/chat";
import { PageHeader } from "../components/layout";
import { useMe } from "../components/me";
import { Spinner } from "../components/status";
import { Button } from "../components/ui/button";
import { errorMessage } from "../lib/api";
import { useChatHistory, useChatMessages, useChatOverview, useMarkChatRead, useSendChatMessage } from "../queries/chat";

type Person = NonNullable<ReturnType<typeof useChatOverview>["data"]>["people"][number];
type Message = NonNullable<ReturnType<typeof useChatMessages>["data"]>["items"][number];
const clock = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" });
const calendar = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "long" });
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((s) => s[0]).join("").toUpperCase();
const normalize = (name: string) => name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function Unread({ count }: { count: number }) {
  return count > 0 && <span className="ml-auto shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground" aria-label={`${count} por ler`}>{count > 99 ? "99+" : count}</span>;
}

export default function ChatPage() {
  const overview = useChatOverview();
  const [peerId, setPeerId] = useState<number | null>(null);
  const [mobileList, setMobileList] = useState(false);
  const [search, setSearch] = useState("");
  const people = overview.data?.people ?? [];
  const peer = people.find((person) => person.id === peerId);
  const found = people.filter((person) => normalize(person.name).includes(normalize(search.trim())));
  const choose = (id: number | null) => { setPeerId(id); setMobileList(false); };
  return <>
    <PageHeader title="Chat" subtitle="Converse em privado ou escreva para toda a equipa no Canal Geral." />
    <div className="card rise min-w-0 overflow-hidden md:grid md:grid-cols-[minmax(220px,280px)_minmax(0,1fr)]">
      <aside className={cn("min-w-0 bg-muted/20 p-3 md:block md:border-r md:border-border", !mobileList && "hidden")} aria-label="Conversas">
        <h2 className="px-2 pb-3 pt-2 text-sm font-bold">Conversas</h2>
        <button type="button" aria-pressed={peerId === null} onClick={() => choose(null)}
          className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm font-semibold", peerId === null ? "bg-primary/10 text-primary" : "hover:bg-muted")}>
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Hash className="size-4" /></span>
          Canal Geral <Unread count={overview.data?.generalUnread ?? 0} />
        </button>
        <div className="mt-5 px-2 pb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Mensagens privadas</div>
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden="true" />
          <input className="field pl-9" aria-label="Pesquisar utilizadores" placeholder="Pesquisar utilizadores" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {overview.isPending && <p className="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground"><Spinner /> A carregar equipa…</p>}
        {overview.isError && <p role="alert" className="px-2 py-3 text-sm text-destructive">Não foi possível carregar a equipa.</p>}
        {overview.isSuccess && !found.length && <p className="px-2 py-3 text-sm text-muted-foreground">{search.trim() ? "Nenhum utilizador encontrado." : "Ainda não há outros utilizadores disponíveis."}</p>}
        <ul className="max-h-[54dvh] space-y-1 overflow-y-auto">
          {found.map((person) => <li key={person.id}>
            <button type="button" aria-pressed={peerId === person.id} onClick={() => choose(person.id)}
              className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left", peerId === person.id ? "bg-primary/10" : "hover:bg-muted")}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-bold" aria-hidden="true">{initials(person.name)}</span>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold">{person.name}</span><span className="block truncate text-xs text-muted-foreground">{person.active ? ROLE_LABEL[person.role] : "Conta inativa"}</span></span>
              <Unread count={person.unread} />
            </button>
          </li>)}
        </ul>
      </aside>
      <div className={cn("min-w-0 md:block", mobileList && "hidden")}>
        <Conversation key={peerId ?? "general"} peerId={peerId} peer={peer} mobileList={mobileList} showList={() => setMobileList(true)} />
      </div>
    </div>
  </>;
}

function Conversation({ peerId, peer, mobileList, showList }: { peerId: number | null; peer?: Person; mobileList: boolean; showList: () => void }) {
  const me = useMe();
  const query = useChatMessages(peerId);
  const history = useChatHistory();
  const send = useSendChatMessage();
  const read = useMarkChatRead();
  const markRead = read.mutate;
  const [draft, setDraft] = useState("");
  const [older, setOlder] = useState<{ items: Message[]; nextBefore: number | null } | null>(null);
  const [bottom, setBottom] = useState(true);
  const [visible, setVisible] = useState(document.visibilityState === "visible");
  const panel = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ height: number; top: number } | null>(null);
  const lastMarked = useRef(0);
  const live = query.data?.items ?? [];
  const newest = live.at(-1)?.id ?? 0;
  const nextBefore = older ? older.nextBefore : query.data?.nextBefore;
  const messages = [...new Map([...(older?.items ?? []), ...live].map((entry) => [entry.id, entry])).values()].sort((a, b) => a.id - b.id);
  const canSend = peerId === null || peer?.active === true;

  useEffect(() => {
    const sync = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useLayoutEffect(() => {
    const el = panel.current;
    if (!el || !el.getClientRects().length) return;
    if (anchor.current) {
      el.scrollTop = el.scrollHeight - anchor.current.height + anchor.current.top;
      anchor.current = null;
    } else if (bottom) el.scrollTop = el.scrollHeight;
  }, [newest, older, bottom, mobileList]);

  useEffect(() => {
    if (!visible || !bottom || !newest || newest <= lastMarked.current || !panel.current?.getClientRects().length) return;
    lastMarked.current = newest;
    markRead({ peerId, through: newest }, { onError: () => { lastMarked.current = 0; } });
  }, [visible, bottom, newest, peerId, mobileList, markRead, query.dataUpdatedAt]);

  const loadOlder = async () => {
    if (!nextBefore || history.isPending) return;
    try {
      const page = await history.mutateAsync({ peerId, before: nextBefore });
      const el = panel.current;
      if (el) anchor.current = { height: el.scrollHeight, top: el.scrollTop };
      setOlder((existing) => ({ items: [...page.items, ...(existing?.items ?? []), ...live], nextBefore: page.nextBefore }));
    } catch { /* Error shown next to the history button. */ }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || !canSend || send.isPending) return;
    try {
      await send.mutateAsync({ peerId, body: draft });
      setDraft("");
      setBottom(true);
    } catch { /* Keep the draft for retry. */ }
  };

  return <section className="flex h-[clamp(420px,70dvh,740px)] min-w-0 flex-col" aria-label={peerId === null ? "Canal Geral" : `Conversa privada com ${peer?.name ?? "utilizador"}`}>
    <div className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-3 sm:px-5">
      <Button variant="outline" size="sm" className="md:hidden" onClick={showList}><ArrowLeft /> Conversas</Button>
      <span className="hidden size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary sm:grid">{peerId === null ? <Hash className="size-5" /> : <LockKeyhole className="size-4" />}</span>
      <div className="min-w-0"><h2 className="truncate font-bold" title={peer?.name}>{peerId === null ? "Canal Geral" : peer?.name ?? "Utilizador indisponível"}</h2><p className="text-xs text-muted-foreground">{peerId === null ? "Toda a equipa pode ler e responder" : "Conversa privada"}</p></div>
    </div>
    <div ref={panel} onScroll={(e) => { const el = e.currentTarget; setBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 56); }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-muted/10 px-3 py-4 sm:px-5" aria-label="Mensagens" role="log" aria-live="off">
      {query.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner /> A carregar mensagens…</p>}
      {query.isError && <p role="alert" className="text-sm text-destructive">Não foi possível atualizar a conversa.</p>}
      {query.isSuccess && !messages.length && <div className="grid h-full min-h-32 place-content-center justify-items-center gap-2 text-center text-sm text-muted-foreground"><MessageCircle className="size-7 text-primary" /><p>Ainda não há mensagens.</p><p>{canSend ? "Escreva a primeira mensagem." : "Não é possível enviar novos textos para esta conta."}</p></div>}
      {nextBefore && <div className="mb-3 text-center">
        <Button size="sm" variant="outline" disabled={history.isPending} onClick={() => void loadOlder()}>{history.isPending && <Spinner />} Carregar mensagens anteriores</Button>
        {history.isError && <p role="alert" className="mt-1 text-xs text-destructive">Não foi possível carregar mensagens anteriores. Tente novamente.</p>}
      </div>}
      <ol className="space-y-3">
        {messages.map((message, i) => {
          const own = message.senderId === me.id;
          const day = calendar.format(message.createdAt);
          return <li key={message.id} className="min-w-0">
            {(i === 0 || day !== calendar.format(messages[i - 1]!.createdAt)) && <p className="mb-3 text-center text-xs font-medium text-muted-foreground">{day}</p>}
            <div className={cn("w-fit max-w-[92%] rounded-2xl px-3 py-2 text-sm sm:max-w-[78%]", own ? "ml-auto rounded-br-sm bg-primary/13" : "rounded-bl-sm border border-border bg-card")}>
              <p className="mb-1 flex flex-wrap items-baseline gap-x-2 text-xs"><span className="break-all font-semibold text-primary">{own ? "Eu" : message.senderName}</span><time className="text-muted-foreground" dateTime={message.createdAt.toISOString()}>{clock.format(message.createdAt)}</time></p>
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.body}</p>
            </div>
          </li>;
        })}
      </ol>
    </div>
    {!bottom && <div className="flex justify-center border-t border-border py-1"><Button size="sm" variant="ghost" onClick={() => setBottom(true)}>Ir para as mais recentes</Button></div>}
    <form onSubmit={(event) => void submit(event)} className="shrink-0 space-y-2 border-t border-border px-3 py-3 sm:px-5">
      {send.error && <p role="alert" className="text-sm text-destructive">{errorMessage(send.error)}</p>}
      {!canSend && <p className="text-sm text-muted-foreground">Este utilizador não está disponível para receber mensagens.</p>}
      <div className="flex items-end gap-2">
        <textarea aria-label="Mensagem" className="field min-w-0 flex-1 resize-none" rows={2} maxLength={CHAT_MAX_LENGTH} disabled={!canSend || send.isPending} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Escreva uma mensagem…" />
        <Button type="submit" aria-label="Enviar mensagem" disabled={!canSend || !draft.trim() || send.isPending}>{send.isPending ? <Spinner /> : <Send />} <span className="hidden sm:inline">Enviar</span></Button>
      </div>
    </form>
  </section>;
}
