import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, Mail, Pencil, Plus, ScrollText } from "lucide-react";
import { SCRIPT_BODY_LIMIT, SCRIPT_HEADING_LIMIT, SCRIPT_KINDS, type ScriptKind } from "../../api/shared/script-templates";
import { useFeedback } from "../components/feedback";
import { PageHeader } from "../components/layout";
import { useMe } from "../components/me";
import { Spinner } from "../components/status";
import { Button } from "../components/ui/button";
import { errorMessage } from "../lib/api";
import { useSaveScriptTemplate, useScriptTemplates } from "../queries/script-templates";

const sections = {
  script: { label: "Guião", list: "Guiões", icon: ScrollText, create: "Novo guião", edit: "Editar guião", heading: "Título", body: "Texto do guião", empty: "Ainda não há guiões guardados." },
  email: { label: "Email Tipo", list: "Modelos de email", icon: Mail, create: "Novo modelo de email", edit: "Editar modelo de email", heading: "Assunto", body: "Corpo do email", empty: "Ainda não há modelos de email guardados." },
} as const;

type Draft = { id?: string; heading: string; body: string };

function TemplatePanel({ kind, shown, isAdmin }: { kind: ScriptKind; shown: boolean; isAdmin: boolean }) {
  const section = sections[kind];
  const list = useScriptTemplates(kind);
  const save = useSaveScriptTemplate();
  const { toast } = useFeedback();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const headingInput = useRef<HTMLInputElement>(null);
  const editorOpen = draft !== null;
  useEffect(() => {
    if (shown && editorOpen) headingInput.current?.focus();
  }, [shown, editorOpen]);

  function openEditor(value: Draft | null) {
    setError("");
    setDraft(value);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || save.isPending) return;
    if (!draft.heading.trim() || !draft.body.trim()) {
      setError(`Preencha os campos «${section.heading}» e «${section.body}».`);
      return;
    }
    setError("");
    try {
      await save.mutateAsync({ kind, ...draft });
      setDraft(null);
      toast(kind === "email" ? "Modelo de email guardado." : "Guião guardado.");
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <section hidden={!shown} id={`script-${kind}`} aria-labelledby={`script-${kind}-title`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id={`script-${kind}-title`} className="text-lg font-bold">{section.list}</h2>
        {isAdmin && !draft && <Button type="button" onClick={() => openEditor({ heading: "", body: "" })}><Plus aria-hidden="true" />{section.create}</Button>}
      </div>
      {isAdmin && draft && (
        <form onSubmit={submit} className="card mb-4 space-y-4 border-t-2 border-t-primary p-4 sm:p-5">
          <h3 className="font-bold">{draft.id ? section.edit : section.create}</h3>
          <div>
            <label className="label" htmlFor={`${kind}-heading`}>{section.heading}</label>
            <input aria-label={section.heading} ref={headingInput} id={`${kind}-heading`} className="field" value={draft.heading} maxLength={SCRIPT_HEADING_LIMIT} required
              disabled={save.isPending} onChange={(e) => setDraft({ ...draft, heading: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor={`${kind}-body`}>{section.body}</label>
            <textarea aria-label={section.body} id={`${kind}-body`} className="field min-h-36 resize-y" value={draft.body} rows={8} maxLength={SCRIPT_BODY_LIMIT} required
              disabled={save.isPending} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={save.isPending}>{save.isPending && <Spinner />}{save.isPending ? "A guardar…" : "Guardar"}</Button>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => openEditor(null)}>Cancelar</Button>
          </div>
        </form>
      )}
      {list.isPending ? (
        <output className="card flex items-center gap-2 p-5 text-sm text-muted-foreground"><Spinner /> A carregar…</output>
      ) : list.isError && !list.data ? (
        <div className="card flex flex-wrap items-center gap-3 p-5 text-sm"><p role="alert">Não foi possível carregar os textos.</p><Button variant="outline" onClick={() => void list.refetch()}>Tentar novamente</Button></div>
      ) : list.data?.length ? (
        <div className="space-y-3">
          {list.data.map((entry) => (
            <details key={entry.id} name={`script-entries-${kind}`} className="card group overflow-hidden open:border-primary/35">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-bold transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary group-open:bg-primary/5 sm:px-5 [&::-webkit-details-marker]:hidden">
                <section.icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1 wrap-anywhere">{entry.heading}</span>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="space-y-3 border-t border-border px-4 py-4 sm:px-5">
                <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed">{entry.body}</p>
                {isAdmin && <Button type="button" variant="outline" size="sm" disabled={!!draft} aria-label={`Editar: ${entry.heading}`} onClick={() => openEditor(entry)}><Pencil aria-hidden="true" />Editar</Button>}
              </div>
            </details>
          ))}
        </div>
      ) : (
        <p className="card p-5 text-sm text-muted-foreground">{section.empty}</p>
      )}
    </section>
  );
}

export default function ScriptPage() {
  const [kind, setKind] = useState<ScriptKind>("script");
  const isAdmin = useMe().role === "admin";

  return (
    <>
      <PageHeader title="SCRIPT" subtitle="Guiões e modelos de email para a equipa." />
      <fieldset aria-label="Sub-abas de SCRIPT" className="mb-5 flex w-fit flex-wrap gap-1 rounded-lg border border-border bg-muted/50 p-1">
        {SCRIPT_KINDS.map((value) => {
          const { label, icon: Icon } = sections[value];
          return <Button type="button" key={value} variant={kind === value ? "default" : "ghost"} aria-pressed={kind === value}
            aria-controls={`script-${value}`} onClick={() => setKind(value)}><Icon aria-hidden="true" />{label}</Button>;
        })}
      </fieldset>
      {SCRIPT_KINDS.map((value) => <TemplatePanel key={value} kind={value} shown={kind === value} isAdmin={isAdmin} />)}
    </>
  );
}
