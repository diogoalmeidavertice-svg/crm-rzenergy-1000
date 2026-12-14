import { cp, mkdir, rm, writeFile } from "node:fs/promises";

// The Vercel output contains static Vite assets and a single Node.js Function.
const output = ".vercel/output";
const func = `${output}/functions/rzenergy-api.func`;
await rm(output, { recursive: true, force: true });
await mkdir(func, { recursive: true });
await cp("packages/web/dist", `${output}/static`, { recursive: true });

const bundle = await Bun.build({
  entrypoints: ["packages/web/src/vercel-handler.ts"],
  outdir: func,
  naming: "index.mjs",
  target: "node",
  format: "esm",
  plugins: [{
    name: "remote-libsql",
    setup(build) {
      // Production uses Turso, not a local SQLite file or native binaries.
      build.onResolve({ filter: /^@libsql\/client$/ }, ({ resolveDir }) => ({
        path: Bun.resolveSync("@libsql/client/web", resolveDir),
      }));
    },
  }],
});
if (!bundle.success) throw new AggregateError(bundle.logs, "Não foi possível compilar a API");

await writeFile(`${func}/.vc-config.json`, JSON.stringify({
  runtime: "nodejs26.x",
  handler: "index.mjs",
  maxDuration: 120,
  launcherType: "Nodejs",
}));
await writeFile(`${output}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    { src: "^(/api(?:/.*)?)$", dest: "/rzenergy-api?__rz_route=$1" },
    { handle: "filesystem" },
    { src: "^/.*$", dest: "/index.html" },
  ],
}));
