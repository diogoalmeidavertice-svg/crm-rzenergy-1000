import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
// eslint-disable-next-line import/default -- Vite resolves this import to the worker asset URL.
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { createWorker, PSM, type Worker } from "tesseract.js";
import ocrWorker from "tesseract.js/dist/worker.min.js?url";
import core from "tesseract.js-core/tesseract-core-lstm.wasm.js?url&no-inline";
import language from "@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz?url&no-inline";
import { parseCampaign } from "./campaign-extract";

export async function extractCampaign(file: File, progress: (message: string) => void) {
  const local = (url: string) => new URL(url, location.origin).href;
  GlobalWorkerOptions.workerSrc = local(pdfWorker);
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useWasm: false, enableXfa: false, maxImageSize: 12000000 });
  let worker: Worker | undefined;
  try {
    const doc = await task.promise;
    const ocr: string[] = [], text: string[] = [];
    const canvas = document.createElement("canvas");
    const limit = Math.min(doc.numPages, 12);
    for (let i = 1; i <= limit; i++) {
      progress(`A ler página ${i} de ${limit}…`);
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const plain = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
      text.push(plain);
      // First two pages contain the preçário in the supplied offer sheets. Later image-only pages also get OCR (up to four).
      if (i <= 2 || i <= 4 && plain.trim().length < 120) {
        progress(`A reconhecer preços por OCR · página ${i}…`);
        if (!worker) {
          const coreUrl = new URL(local(core));
          coreUrl.search = "";
          worker = await createWorker("por", 1, { workerPath: local(ocrWorker), corePath: coreUrl.href, langPath: new URL(".", local(language)).href, workerBlobURL: false, cacheMethod: "none" });
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
        }
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 3100 / Math.max(natural.width, natural.height) });
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport }).promise;
        const result = await worker.recognize(canvas);
        ocr.push(result.data.text);
      }
      page.cleanup();
    }
    canvas.width = canvas.height = 1;
    const recognized = ocr.join("\n\n"), native = text.join("\n\n");
    return { review: parseCampaign(native, recognized, file.name), evidence: (`OCR — confirmar com o PDF original\n${recognized}\n\nTexto do PDF\n${native}`).slice(0, 20000) };
  } finally { await Promise.allSettled([worker?.terminate(), task.destroy()]); }
}
