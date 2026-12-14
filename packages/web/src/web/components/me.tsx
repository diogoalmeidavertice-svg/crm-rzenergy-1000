import { createContext, useContext } from "react";

import type { Role } from "../../api/shared/constants";

export type Me = { id: number; name: string; username: string; role: Role };
const Ctx = createContext<Me | null>(null);
export const MeProvider = Ctx.Provider;
export function useMe() {
  const me = useContext(Ctx);
  if (!me) throw new Error("useMe fora de sessão");
  return me;
}
