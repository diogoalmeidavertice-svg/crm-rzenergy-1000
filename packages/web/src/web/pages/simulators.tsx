import { useEffect, useId, useRef, useState, type ComponentPropsWithRef } from "react";
import { useSearch } from "wouter";
import { Calculator, RefreshCw } from "lucide-react";
import { useTheme } from "../components/theme";
import { useCatalog } from "../queries/campaigns";
import { useClient } from "../queries/clients";
import { useMe } from "../components/me";
import { ProposalDestination, SimulatorProposals } from "../components/simulator-proposals";
import { useSaveClientSimulation } from "../queries/client-simulations";
import { client, errorMessage } from "../lib/api";
import proposalBridge from "../simulators/proposal-bridge.js?raw";

interface Customer {
  id: number;
  name: string;
  nif: string;
  address: string;
  cpe: string;
  cui: string;
  power: string;
  gasBand: string;
}
const maxPdfSize = 2 * 1024 * 1024;

const escapeScript = (js: string) => js.replace(/<\/script/gi, "<\\/script");
const buildDocument = async (medem: boolean, linked: boolean) => {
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
    .replace(/<\/body>/i, () => `<script>${escapeScript(proposalBridge)}
const deliverSimulationPdf = bindSimulationProposal({ medem: ${medem}, linked: ${linked} });
${resize}</script></body>`);
};

function SimulatorDocument({ source, title, ...props }: Omit<ComponentPropsWithRef<"iframe">, "srcDoc" | "title"> & { source: string; title: string }) {
  const { theme } = useTheme();
  // Set the theme before first paint; later changes arrive by message so the form stays intact.
  const [srcDoc] = useState(() => source.replace(/(<html\b[^>]*\bdata-theme=")(?:light|dark)(")/i, `$1${theme}$2`));
  return <iframe {...props} title={title} srcDoc={srcDoc} />;
}

function Frame({ medem, visible, customer }: { medem: boolean; visible: boolean; customer?: Customer }) {
  const title = medem ? "Simulador Medem" : "Simulador RES/NEG";
  const { theme } = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const pending = useRef(false);
  const linked = !!customer;
  const saveSimulation = useSaveClientSimulation();
  const [destination, setDestination] = useState<{
    filename: string; action: "save" | "download"; save: (id: number | null) => Promise<void>; cancel: () => void;
  } | null>(null);
  const [source, setSource] = useState("");
  const [failure, setFailure] = useState(false);
  const [height, setHeight] = useState(800);
  const [loaded, onLoaded] = useState(false);
  const [sheet, setSheet] = useState<{ id: string; name: string; ref: string } | null>(null);
  const catalog = useCatalogForFrame(medem);
  const status = catalog.isError ? "error" : catalog.isPending ? "loading" : "ready";
  useEffect(() => {
    let live = true;
    buildDocument(medem, linked).then(s => { if (live) setSource(s); }, () => { if (live) setFailure(true); });
    return () => { live = false; };
  }, [medem, linked]);
  useEffect(() => {
    if (!loaded) return;
    const details = customer && { name: customer.name, nif: customer.nif, address: customer.address, cpe: customer.cpe, cui: customer.cui, power: customer.power, gasBand: customer.gasBand };
    frame.current?.contentWindow?.postMessage({ type: "rz-simulator", theme, status, customer: details, catalog: medem || status !== "ready" ? null : catalog.data }, "*");
  }, [theme, status, catalog.data, medem, loaded, visible, customer]);
  useEffect(() => {
    const handle = (e: MessageEvent) => {
      const sender = frame.current?.contentWindow;
      if (!sender || e.origin !== "null" || e.source !== sender) return;
      if (e.data?.type === "rz-simulator-height") {
        if (typeof e.data.height === "number" && Number.isFinite(e.data.height) && e.data.height > 80) setHeight(Math.min(32000, Math.ceil(e.data.height)));
        return;
      }
      if (!medem && visible && e.data?.type === "rz-simulator-campaign" && typeof e.data.id === "string" && status === "ready" && catalog.data) {
        const match = Object.values(catalog.data).flat().find(item => item.id === e.data.id);
        if (match) setSheet({ id: match.id, name: match.name, ref: match.ref });
        return;
      }
      if (e.data?.type !== "rz-simulator-pdf" || !visible || pending.current) return;
      const { requestId, pdf, action, filename } = e.data;
      if (!Number.isSafeInteger(requestId) || requestId < 1 || (action !== "save" && action !== "download")) return;
      const respond = (message: string) => {
        if (frame.current?.contentWindow === sender) sender.postMessage({ type: "rz-simulator-pdf-result", requestId, message }, "*");
      };
      if (!(pdf instanceof Blob) || pdf.type !== "application/pdf" || pdf.size < 5 || typeof filename !== "string" || filename.length > 160 || /[\p{Cc}\p{Cf}/\\]/u.test(filename) || !/.+\.pdf$/i.test(filename)) {
        respond("Não foi possível validar o PDF gerado.");
        return;
      }
      if (pdf.size > maxPdfSize) { respond("O PDF excede o limite de 2 MB e não foi guardado."); return; }
      const download = () => {
        if (frame.current?.contentWindow === sender) {
          const url = URL.createObjectURL(pdf);
          const link = document.createElement("a");
          link.href = url;
          link.download = filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 30_000);
        }
      };
      pending.current = true;
      const file = new File([pdf], filename, { type: "application/pdf" });
      const finish = (message: string) => {
        respond(message);
        pending.current = false;
        setDestination(null);
      };
      const persist = async (clientId: number | null) => {
        await saveSimulation(clientId, medem ? "medem" : "res-neg", file);
        if (action === "download") download();
        finish(clientId === null ? "Proposta guardada em Propostas." : "Proposta guardada na ficha do cliente e em Propostas.");
      };
      if (customer) void persist(customer.id).catch(err => finish(`O PDF não foi guardado. ${errorMessage(err)}`));
      else setDestination({ filename, action, save: persist, cancel: () => finish("Operação cancelada.") });
    };
    window.addEventListener("message", handle);
    return () => window.removeEventListener("message", handle);
  }, [customer, medem, visible, status, catalog.data, saveSimulation]);
  return <div hidden={!visible}>
    {status === "error" && !medem && <button type="button" onClick={() => void catalog.refetch()} className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-primary"><RefreshCw className="size-4" /> Voltar a consultar campanhas</button>}
    {failure ? <p role="alert" className="rounded-xl border border-border p-4">Não foi possível abrir {title}. Recarregue a página.</p> : !source ? <output className="block p-4 text-sm text-muted-foreground">A abrir {title}…</output> :
      <SimulatorDocument ref={frame} title={title} sandbox="allow-scripts" referrerPolicy="no-referrer" source={source} onLoad={() => onLoaded(true)} className="block w-full rounded-xl border border-border bg-card" style={{ height, visibility: loaded ? "visible" : "hidden" }} />}
    {destination && <ProposalDestination filename={destination.filename} action={destination.action} onSave={destination.save} onCancel={destination.cancel} />}
    {sheet && <CampaignSheet key={sheet.id} sheet={sheet} onClose={() => setSheet(null)} />}
  </div>;
}

function CampaignSheet({ sheet, onClose }: { sheet: { id: string; name: string; ref: string }; onClose: () => void }) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<{ url: string } | { error: string } | null>(null);
  const [attempt, retry] = useState(0);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let current = true;
    void client.campaigns.download({ id: sheet.id, inline: true }).then(
      data => { if (current) setResult(data); },
      error => { if (current) setResult({ error: errorMessage(error) }); },
    );
    return () => { current = false; };
  }, [sheet.id, attempt]);
  return <dialog ref={dialog} onClose={onClose} aria-labelledby={title} className="m-auto w-[min(960px,calc(100%-1.5rem))] max-w-none rounded-xl border border-border bg-card p-4 text-foreground backdrop:bg-black/55">
    <header className="mb-3 flex flex-wrap items-start justify-between gap-3">
      <div><h2 id={title} className="text-lg font-bold">{sheet.name}</h2><p className="text-sm text-muted-foreground">Ficha de campanha · {sheet.ref}</p></div>
      <form method="dialog"><button className="rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-muted">Fechar</button></form>
    </header>
    {!result ? <output className="block text-sm">A abrir a ficha…</output> : "error" in result ? <div className="space-y-2">
      <p role="alert" className="text-sm text-destructive">{result.error}</p>
      <button type="button" className="text-sm font-semibold text-primary underline" onClick={() => { setResult(null); retry(x => x + 1); }}>Tentar novamente</button>
    </div> : <>
      <a href={result.url} target="_blank" rel="noopener noreferrer" className="mb-2 inline-block text-sm font-semibold text-primary underline">Abrir PDF num novo separador</a>
      <iframe src={result.url} title={`PDF da campanha ${sheet.ref}`} referrerPolicy="no-referrer" className="h-[68dvh] w-full rounded-lg border border-border" />
    </>}
  </dialog>;
}

function useCatalogForFrame(medem: boolean) {
  return useCatalog(!medem);
}
function Simulators({ customer }: { customer?: Customer }) {
  const [tab, setTab] = useState(0);
  const [openedMedem, setOpenedMedem] = useState(false);
  return <section className="space-y-4">
    <header className="flex items-start gap-3"><Calculator className="mt-1 size-6 text-primary" /><div><h1 className="text-2xl font-bold">Simuladores</h1><p className="text-sm text-muted-foreground">{customer ? <>Cliente: <strong className="text-foreground">{customer.name}</strong> · Os PDFs guardados ou descarregados ficam na ficha do cliente e em Propostas.</> : "Compare preços de energia e descarregue a simulação em PDF."}</p></div></header>
    <nav aria-label="Simuladores" className="flex flex-wrap gap-2">
      {["Simulador RES/NEG", "Simulador Medem", "Propostas"].map((label, i) => <button key={label} type="button" aria-pressed={tab === i} onClick={() => { setTab(i); if (i === 1) setOpenedMedem(true); }} className={`rounded-lg border border-border px-4 py-2 text-sm font-semibold ${tab === i ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>{label}</button>)}
    </nav>
    <Frame medem={false} visible={tab === 0} customer={customer} />
    {openedMedem && <Frame medem visible={tab === 1} customer={customer} />}
    {tab === 2 && <SimulatorProposals />}
  </section>;
}

export default function SimulatorsPage() {
  const search = useSearch();
  const raw = new URLSearchParams(search).get("cliente");
  const id = raw !== null && /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
  const detail = useClient(id);
  const me = useMe();
  if (raw === null) return <Simulators key="standalone" />;
  if (id && detail.isPending) return <output className="block p-4 text-sm text-muted-foreground">A consultar ficha do cliente…</output>;
  const d = detail.data;
  if (detail.isError || !id || d?.id !== id || (me.role !== "admin" && d.ownerId !== me.id)) {
    return <div className="rounded-xl border border-border p-4 text-sm" role="alert">Não é possível simular para esta ficha. <a className="font-semibold text-primary underline" href="/simuladores">Abrir simuladores sem ficha</a></div>;
  }
  return <Simulators key={id} customer={{ id, name: d.name, nif: d.nif, address: d.address, cpe: d.cpe, cui: d.cui, power: d.potencia, gasBand: d.escalao }} />;
}
