import { createContext, useCallback, useContext, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, X, XCircle } from "lucide-react";
import { Modal } from "./ui/modal";
import { Button } from "./ui/button";

type Toast = { id: number; kind: "success" | "error"; text: string };
type ConfirmOpts = { title: string; message: React.ReactNode; confirmLabel?: string; danger?: boolean };

const Ctx = createContext<{
  toast: (text: string, kind?: Toast["kind"]) => void;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
}>({ toast: () => {}, confirm: async () => false });

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<ConfirmOpts | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const seq = useRef(0);

  const toast = useCallback((text: string, kind: Toast["kind"] = "success") => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const confirm = useCallback((o: ConfirmOpts) => {
    setDialog(o);
    return new Promise<boolean>((res) => {
      resolver.current = res;
    });
  }, []);

  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setDialog(null);
  };

  return (
    <Ctx.Provider value={{ toast, confirm }}>
      {children}
      <Modal open={!!dialog} onClose={() => close(false)} title={dialog?.title ?? ""} size="sm">
        <div className="flex gap-3">
          <div
            className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${dialog?.danger ? "bg-red-500/10 text-red-600" : "bg-primary/10 text-primary"}`}
          >
            <AlertTriangle className="size-4" />
          </div>
          <div className="text-sm leading-relaxed text-muted-foreground">{dialog?.message}</div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => close(false)}>
            Cancelar
          </Button>
          <Button variant={dialog?.danger ? "destructive" : "default"} onClick={() => close(true)}>
            {dialog?.confirmLabel ?? "Confirmar"}
          </Button>
        </div>
      </Modal>
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[70] flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="rise pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-border bg-popover p-3.5 text-sm shadow-lg"
          >
            {t.kind === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
            ) : (
              <XCircle className="mt-0.5 size-4 shrink-0 text-red-500" />
            )}
            <span className="flex-1">{t.text}</span>
            <button
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}
              aria-label="Fechar"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
export const useFeedback = () => useContext(Ctx);
