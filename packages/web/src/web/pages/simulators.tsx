import { useEffect, useRef, useState } from "react";
import { Calculator, RefreshCw } from "lucide-react";
import { useTheme } from "../components/theme";
import { useCatalog } from "../queries/campaigns";

const escapeScript = (js: string) => js.replace(/<\/script/gi, "<\\/script");
const buildDocument = async (medem: boolean) => {
  const [template, pdf, table] = await Promise.all([
    medem ? import("../simulators/medem.html?raw") : import("../simulators/res-neg.html?raw"),
    import("jspdf/dist/jspdf.umd.min.js?raw"),
    medem ? import("../../../node_modules/jspdf-autotable/dist/jspdf.plugin.autotable.min.js?raw") : null,
  ]);
  const resize = `new ResizeObserver(() => parent.postMessage({type:'rz-simulator-height', height:document.querySelector('main').getBoundingClientRect().bottom+24},new URL(document.baseURI).origin)).observe(document.querySelector('main'));`;
  return template.default.replace(/<head>/i, () => `<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
    <meta name="referrer" content="no-referrer">
    <script>${escapeScript(pdf.default)}</script>${table ? `<script>${escapeScript(table.default)}</script>` : ""}`)
    .replace(/<\/body>/i, `<script>${resize}</script></body>`);
};

function Frame({ medem, visible }: { medem: boolean; visible: boolean }) {
  const title = medem ? "Simulador Medem" : "Simulador RES/NEG";
  const { theme } = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const [source, setSource] = useState("");
  const [failure, setFailure] = useState(false);
  const [height, setHeight] = useState(800);
  const [loaded, onLoaded] = useState(false);
  const catalog = useCatalogForFrame(medem);
  const status = catalog.isError ? "error" : catalog.isPending ? "loading" : "ready";
  useEffect(() => {
    let live = true;
    buildDocument(medem).then(s => { if (live) setSource(s); }, () => { if (live) setFailure(true); });
    return () => { live = false; };
  }, [medem]);
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ type: "rz-simulator", theme, status, catalog: medem || status !== "ready" ? null : catalog.data }, "*");
  }, [theme, status, catalog.data, medem, loaded, visible]);
  useEffect(() => {
    const handle = (e: MessageEvent) => {
      if (e.origin !== "null" || e.source !== frame.current?.contentWindow || e.data?.type !== "rz-simulator-height") return;
      if (typeof e.data.height === "number" && Number.isFinite(e.data.height) && e.data.height > 80) setHeight(Math.min(32000, Math.ceil(e.data.height)));
    };
    window.addEventListener("message", handle);
    return () => window.removeEventListener("message", handle);
  }, []);
  return <div hidden={!visible}>
    {status === "error" && !medem && <button type="button" onClick={() => void catalog.refetch()} className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-primary"><RefreshCw className="size-4" /> Voltar a consultar campanhas</button>}
    {failure ? <p role="alert" className="rounded-xl border border-border p-4">Não foi possível abrir {title}. Recarregue a página.</p> : !source ? <output className="block p-4 text-sm text-muted-foreground">A abrir {title}…</output> :
      <iframe ref={frame} title={title} sandbox="allow-scripts allow-downloads" referrerPolicy="no-referrer" srcDoc={source} onLoad={() => onLoaded(true)} className="block w-full rounded-xl border border-border bg-card" style={{ height }} />}
  </div>;
}

function useCatalogForFrame(medem: boolean) {
  return useCatalog(!medem);
}
export default function SimulatorsPage() {
  const [medem, setMedem] = useState(false);
  const [openedMedem, setOpenedMedem] = useState(false);
  return <section className="space-y-4">
    <header className="flex items-start gap-3"><Calculator className="mt-1 size-6 text-primary" /><div><h1 className="text-2xl font-bold">Simuladores</h1><p className="text-sm text-muted-foreground">Compare preços de energia e descarregue a simulação em PDF.</p></div></header>
    <nav aria-label="Simuladores" className="flex flex-wrap gap-2">
      {["Simulador RES/NEG", "Simulador Medem"].map((label, i) => <button key={label} type="button" aria-pressed={medem === Boolean(i)} onClick={() => { setMedem(Boolean(i)); if (i) setOpenedMedem(true); }} className={`rounded-lg border border-border px-4 py-2 text-sm font-semibold ${medem === Boolean(i) ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>{label}</button>)}
    </nav>
    <Frame medem={false} visible={!medem} />
    {openedMedem && <Frame medem visible={medem} />}
  </section>;
}
