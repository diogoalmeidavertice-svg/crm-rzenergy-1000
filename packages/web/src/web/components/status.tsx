import { STATUS_LABEL, SERVICE_LABEL, type ClientStatus, type Service } from "../../api/shared/constants";
import { cn } from "@/lib/utils";
import { Flame, Sun, Zap } from "lucide-react";

const STYLE: Record<ClientStatus, string> = {
  em_espera: "bg-slate-500/10 text-slate-600 dark:text-slate-300 ring-slate-500/20",
  em_tratamento: "bg-amber-400/15 text-amber-700 dark:text-amber-300 ring-amber-500/25",
  em_negociacao: "bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-500/25",
  adjudicado: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 ring-emerald-500/25",
  nao_adjudicado: "bg-red-500/10 text-red-700 dark:text-red-300 ring-red-500/25",
};
const DOT: Record<ClientStatus, string> = {
  em_espera: "bg-slate-400",
  em_tratamento: "bg-amber-400",
  em_negociacao: "bg-sky-500",
  adjudicado: "bg-emerald-500",
  nao_adjudicado: "bg-red-500",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const s = (status in STATUS_LABEL ? status : "em_espera") as ClientStatus;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        STYLE[s],
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", DOT[s])} />
      {STATUS_LABEL[s]}
    </span>
  );
}

const SERVICE_ICON: Record<Service, React.ComponentType<{ className?: string }>> = {
  eletricidade: Zap,
  gas: Flame,
  solar: Sun,
};
const SERVICE_STYLE: Record<Service, string> = {
  eletricidade: "text-sky-600 dark:text-sky-300 bg-sky-500/10",
  gas: "text-orange-600 dark:text-orange-300 bg-orange-500/10",
  solar: "text-amber-600 dark:text-amber-300 bg-amber-400/15",
};

export function ServiceChips({ services }: { services: Service[] }) {
  if (!services.length) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {services.map((s) => {
        const Icon = SERVICE_ICON[s];
        return (
          <span
            key={s}
            className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold", SERVICE_STYLE[s])}
          >
            <Icon className="size-3" />
            {SERVICE_LABEL[s]}
          </span>
        );
      })}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent",
        className,
      )}
    />
  );
}
