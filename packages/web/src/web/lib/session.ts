import { client } from "./api";
import { setFallbackToken } from "./token";

async function post(path: string, body?: unknown) {
  const res = await fetch(`${window.location.origin}/api/session/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; token?: string };
  if (!res.ok) throw new Error(data.error ?? "Ocorreu um erro. Tente novamente.");
  return data;
}

/** Depois do login, confirma se o cookie ficou ativo; se não (iframe), usa o token. */
async function finish(token?: string) {
  setFallbackToken(null);
  const status = await client.session.status();
  if (!status.user && token) setFallbackToken(token);
}

export async function login(username: string, password: string) {
  const { token } = await post("login", { username, password });
  await finish(token);
}

export async function setupAdmin(name: string, username: string, password: string) {
  const { token } = await post("setup", { name, username, password });
  await finish(token);
}

export async function logout() {
  setFallbackToken(null);
  await post("logout").catch(() => undefined);
}
