import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Calculator, CalendarDays, ClipboardList, Database, FileText, LayoutDashboard, LogOut, Menu, MessageCircle, Moon, ScrollText, Sun, Users, UserCog, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { RZLogo, IberdrolaSeal } from "./brand";
import { useMe } from "./me";
import { useTheme } from "./theme";
import { logout } from "../lib/session";
import { useChatOverview } from "../queries/chat";

import { ROLE_LABEL } from "../../api/shared/constants";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, admin: true },
  { to: "/calendario", label: "Calendário", icon: CalendarDays },
  { to: "/clientes", label: "Clientes", icon: Users },
  { to: "/report", label: "Report", icon: FileText },
  { to: "/script", label: "SCRIPT", icon: ScrollText },
  { to: "/simuladores", label: "SIMULADORES", icon: Calculator },
  { to: "/campanhas", label: "CAMPANHAS", icon: ClipboardList },
  { to: "/base-de-dados", label: "Base de Dados", icon: Database, admin: true },
  { to: "/utilizadores", label: "Utilizadores", icon: UserCog, admin: true },
];

function ChatNav({ active, unread, close }: { active: boolean; unread: number; close?: () => void }) {
  return <Link to="/chat" onClick={close} aria-current={active ? "page" : undefined}
    aria-label={unread ? `Chat, ${unread} ${unread === 1 ? "mensagem por ler" : "mensagens por ler"}` : "Chat"}
    className={cn("relative flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-2.5 text-sm font-semibold hover:bg-muted", active ? "bg-primary/10 text-primary" : "text-muted-foreground")}>
    <MessageCircle className="size-4" /> <span className="hidden sm:inline">Chat</span>
    {unread > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold leading-5 text-primary-foreground" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
  </Link>;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const [loc] = useLocation();
  const { theme, toggle } = useTheme();
  const qc = useQueryClient();
  const chat = useChatOverview();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const items = NAV.filter((n) => !n.admin || me.role === "admin");

  const doLogout = async () => {
    setLeaving(true);
    await logout();
    qc.clear();
    window.location.href = "/";
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-4 px-4 sm:px-6">
          <Link to="/calendario" className="flex shrink-0 items-center">
            <RZLogo className="h-9 sm:h-10" />
          </Link>
          <nav className="hidden items-stretch gap-0.5 self-stretch min-[1320px]:flex">
            {items.map((n) => {
              const active = loc.startsWith(n.to);
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  className={cn(
                    "relative flex items-center gap-1.5 whitespace-nowrap px-2 text-[13px] font-semibold transition-colors",
                    active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <n.icon className="size-4" />
                  {n.label}
                  {active && <span className="brand-line absolute inset-x-2 bottom-0 h-[3px] rounded-t" />}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <ChatNav active={loc === "/chat"} unread={chat.data?.totalUnread ?? 0} close={() => setOpen(false)} />
            <div className="mx-1 hidden max-w-28 text-right leading-tight sm:block">
              <div className="truncate text-sm font-semibold" title={me.name}>{me.name}</div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {ROLE_LABEL[me.role]}
              </div>
            </div>
            <button
              onClick={toggle}
              className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Alternar modo claro/escuro"
              title={theme === "dark" ? "Modo claro" : "Modo escuro"}
            >
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <button
              onClick={doLogout}
              disabled={leaving}
              className="hidden h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted disabled:opacity-60 sm:flex"
            >
              <LogOut className="size-4" />
              Sair
            </button>
            <button
              onClick={() => setOpen((o) => !o)}
              className="grid size-9 place-items-center rounded-lg hover:bg-muted min-[1320px]:hidden"
              aria-label="Menu"
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
        {open && (
          <div className="border-t border-border bg-card px-4 py-3 min-[1320px]:hidden">
            <div className="mb-2 px-2 text-sm">
              <span className="font-semibold">{me.name}</span>{" "}
              <span className="text-muted-foreground">· {ROLE_LABEL[me.role]}</span>
            </div>
            {items.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm font-semibold",
                  loc.startsWith(n.to) ? "bg-accent text-accent-foreground" : "hover:bg-muted",
                )}
              >
                <n.icon className="size-4" />
                {n.label}
              </Link>
            ))}
            <button
              onClick={doLogout}
              className="mt-1 flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-sm font-semibold text-red-600 hover:bg-muted"
            >
              <LogOut className="size-4" /> Sair
            </button>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-[1320px] flex-col items-center justify-between gap-4 px-4 py-5 sm:flex-row sm:px-6">
          <div className="text-center text-xs text-muted-foreground sm:text-left">
            <span className="font-display font-bold text-foreground">RZEnergy</span> · Soluções de Energia
            <span className="mx-2">·</span>© {new Date().getFullYear()}
          </div>
          <IberdrolaSeal className="h-9" />
        </div>
      </footer>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="rise mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
