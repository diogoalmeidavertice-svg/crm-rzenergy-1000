import type { RouterClient } from "@orpc/server";
import { createApp } from "./__core/app";
import { ping } from "./routes/ping";
import { session } from "./routes/session";
import { users } from "./routes/users";
import { clientImport } from "./routes/client-import";
import { clients } from "./routes/clients";
import { events } from "./routes/events";
import { reports } from "./routes/reports";
import { proposals } from "./routes/proposals";
import { clientSimulations } from "./routes/client-simulations";
import { clientAttachments } from "./routes/client-attachments";
import { dashboard } from "./routes/dashboard";
import { chat } from "./routes/chat";
import { scriptTemplates } from "./routes/script-templates";
import { campaigns } from "./routes/campaigns";
import { registerAuthRoutes } from "./lib/auth-http";

export const router = {
  ping,
  session,
  users,
  clients,
  clientImport,
  events,
  reports,
  proposals,
  clientAttachments,
  clientSimulations,
  dashboard,
  chat,
  scriptTemplates,
  campaigns,
};

export type AppRouter = typeof router;
/** Typed client for the router — used by the web and mobile api clients. */
export type AppRouterClient = RouterClient<AppRouter>;

const app = createApp(router);
// Sessão (login/logout/setup) — rotas HTTP porque definem o cookie HttpOnly.
registerAuthRoutes(app);

export default app;
