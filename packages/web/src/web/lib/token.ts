// Fallback de sessão para contextos onde os cookies de terceiros estão bloqueados
// (ex.: pré-visualização dentro de iframe). Em produção é usado o cookie HttpOnly.
const KEY = "rz-session-fallback";
export const getFallbackToken = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const setFallbackToken = (t: string | null) => {
  try {
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};
