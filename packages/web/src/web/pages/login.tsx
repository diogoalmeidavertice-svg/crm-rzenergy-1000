import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Lock, ShieldCheck, User } from "lucide-react";
import { Button } from "../components/ui/button";
import { IberdrolaSeal, RZLogo } from "../components/brand";
import { Spinner } from "../components/status";
import { useTheme } from "../components/theme";
import { login, setupAdmin } from "../lib/session";
import { Moon, Sun } from "lucide-react";

export default function LoginPage({ needsSetup }: { needsSetup: boolean }) {
  const qc = useQueryClient();
  const { theme, toggle } = useTheme();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (needsSetup) {
      if (!name.trim()) return setError("Indique o nome.");
      if (username.trim().length < 3) return setError("O utilizador deve ter pelo menos 3 caracteres.");
      if (password.length < 6) return setError("A palavra-passe deve ter pelo menos 6 caracteres.");
    }
    setBusy(true);
    try {
      if (needsSetup) await setupAdmin(name, username, password);
      else await login(username, password);
      await qc.invalidateQueries();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* painel de marca */}
      <div className="relative hidden overflow-hidden bg-[#0d1a1c] lg:block">
        <div className="absolute -top-40 -left-32 size-[560px] rounded-full bg-[#12a097]/35 blur-[120px]" />
        <div className="absolute top-1/3 right-[-120px] size-[420px] rounded-full bg-[#1ba3e0]/30 blur-[110px]" />
        <div className="absolute bottom-[-140px] left-1/4 size-[380px] rounded-full bg-[#f39222]/30 blur-[110px]" />
        <svg className="absolute inset-0 h-full w-full opacity-[0.07]" aria-hidden>
          <defs>
            <pattern id="grid" width="44" height="44" patternUnits="userSpaceOnUse">
              <path d="M44 0H0V44" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <img src="/brand/rzenergy-logo-dark.png" alt="RZEnergy" className="h-14 w-auto self-start" />
          <div className="rise max-w-md">
            <p className="mb-4 text-xs font-bold uppercase tracking-[0.25em] text-[#6fe0d6]">CRM Comercial</p>
            <h1 className="text-4xl leading-[1.1] font-extrabold xl:text-5xl">
              Eletricidade, gás e solar.
              <br />
              <span className="bg-gradient-to-r from-[#1fb8ad] via-[#1ba3e0] to-[#f39222] bg-clip-text text-transparent">
                Cada cliente, num só lugar.
              </span>
            </h1>
            <p className="mt-5 text-base leading-relaxed text-white/65">
              Calendário, fichas de clientes e reports da equipa comercial, sincronizados em qualquer dispositivo.
            </p>
          </div>
          <IberdrolaSeal className="h-11 self-start" />
        </div>
      </div>

      {/* formulário */}
      <div className="flex flex-col items-center justify-center px-5 py-10">
        <button
          onClick={toggle}
          className="absolute top-4 right-4 grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
          aria-label="Alternar modo claro/escuro"
        >
          {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
        <div className="rise w-full max-w-sm">
          <RZLogo className="mx-auto mb-8 h-16" />
          <div className="card overflow-hidden shadow-sm">
            <div className="brand-line h-1" />
            <form onSubmit={submit} className="space-y-4 p-6">
              <div>
                <h2 className="text-xl font-bold">
                  {needsSetup ? "Criar conta de Administrador" : "Entrar"}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {needsSetup
                    ? "Primeira utilização: crie a conta de Administrador."
                    : "Aceda com o seu utilizador e palavra-passe."}
                </p>
              </div>
              {needsSetup && (
                <div>
                  <label className="label" htmlFor="name">
                    Nome
                  </label>
                  <div className="relative">
                    <ShieldCheck className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input aria-label="Nome" id="name" className="field pl-9" value={name} onChange={(e) => setName(e.target.value)} />
                  </div>
                </div>
              )}
              <div>
                <label className="label" htmlFor="username">
                  Utilizador
                </label>
                <div className="relative">
                  <User className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input aria-label="Utilizador"
                    id="username"
                    className="field pl-9"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    autoCapitalize="none"
                   
                  />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="password">
                  Palavra-passe
                </label>
                <div className="relative">
                  <Lock className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input aria-label="Palavra-passe"
                    id="password"
                    type={show ? "text" : "password"}
                    className="field px-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={needsSetup ? "new-password" : "current-password"}
                  />
                  <button
                    type="button"
                    onClick={() => setShow((s) => !s)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={show ? "Ocultar" : "Mostrar"}
                  >
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {needsSetup && <p className="mt-1.5 text-xs text-muted-foreground">Mínimo 6 caracteres.</p>}
              </div>
              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              <Button type="submit" className="h-11 w-full text-[15px] font-semibold" disabled={busy}>
                {busy && <Spinner />}
                {needsSetup ? "Criar conta e entrar" : "Entrar"}
              </Button>
            </form>
          </div>
          <div className="mt-8 flex justify-center lg:hidden">
            <IberdrolaSeal className="h-10" />
          </div>
          <div className="mt-6 hidden justify-center lg:flex">
            <IberdrolaSeal className="h-9 opacity-90" />
          </div>
        </div>
      </div>
    </div>
  );
}
