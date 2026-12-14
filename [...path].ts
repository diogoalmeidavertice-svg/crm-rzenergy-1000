import app from "../packages/web/src/api/index";

// Vercel supplies the original /api/... URL to this catch-all function.
export default {
  fetch(request: Request) {
    return app.fetch(request);
  },
};
