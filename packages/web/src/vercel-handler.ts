import { getRequestListener } from "@hono/node-server";
import app from "./api/index";

export default getRequestListener((request) => {
  const url = new URL(request.url);
  const routedPath = url.searchParams.get("__rz_route");
  if (!routedPath) return app.fetch(request);

  // Some Vercel rewrites pass the internal Function URL to the handler.
  if (url.pathname === "/rzenergy-api" && /^\/api(?:\/|$)/.test(routedPath)) {
    url.pathname = routedPath;
  }
  url.searchParams.delete("__rz_route");
  return app.fetch(new Request(url, request));
}, { overrideGlobalObjects: false });
