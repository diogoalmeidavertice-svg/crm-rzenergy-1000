// Injected into the existing sandboxed simulators. Only the CRM parent can persist a PDF.
// eslint-disable-next-line no-unused-vars -- called in the generated iframe document
function bindSimulationProposal({ medem, linked }) {
  const $ = id => document.getElementById(id);
  const download = $(medem ? 'pdf' : 'dl');
  const save = $('save-proposal');
  const status = $(medem ? 'pdf-status' : 'dls');
  const host = new URL(document.baseURI).origin;
  let ready = !linked, active = false, requestId = 0;
  download.disabled = linked;

  window.addEventListener('message', ev => {
    if (ev.source !== parent || ev.origin !== host) return;
    if (ev.data?.type === 'rz-simulator' && linked && !ready && ev.data.customer) {
      const { name, nif, address, cpe, cui, power, gasBand } = ev.data.customer;
      $(medem ? 'cli' : 'nome').value = name;
      $('nif').value = nif;
      $('mor').value = address;
      $('cpe').value = cpe;
      if (medem) $('pot').value = power;
      else {
        $('cui').value = cui;
        let point = cpe;
        $('seg').addEventListener('input', () => {
          const next = $('seg').value.startsWith('g') ? cui : cpe;
          if ($('cpe').value === point) $('cpe').value = next;
          point = next;
        });
        const kva = /^(\d+(?:[.,]\d+)?)\s*(?:kva)?$/i.exec(power.trim());
        const option = kva ? Array.from($('pot').options).find(o => !o.disabled && parseFloat(o.textContent.replace(',', '.')) === Number(kva[1].replace(',', '.'))) : null;
        if (option) $('pot').value = option.value;
        const band = /^(?:escalão\s*)?([1-4])$/i.exec(gasBand.trim());
        if (band) $('esc').value = String(Number(band[1]) - 1);
        $('pot').dispatchEvent(new Event('input'));
      }
      ready = true;
      save.hidden = false;
      download.disabled = false;
    }
    if (ev.data?.type === 'rz-simulator-pdf-result' && active && ev.data.requestId === requestId) {
      active = false;
      download.disabled = save.disabled = false;
      status.textContent = ev.data.message;
    }
  });

  return async function deliver(doc, filename, action) {
    if (!linked) { doc.save(filename); status.textContent = ''; return; }
    if (!ready || active) return;
    active = true;
    download.disabled = save.disabled = true;
    status.textContent = 'A guardar PDF na ficha…';
    try {
      // Keep the same bytes when only the action changes (Guardar -> Descarregar).
      if (globalThis.crypto?.subtle) {
        const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format().replaceAll('-', '');
        doc.setCreationDate(`D:${day}000000+00'00'`);
        doc.setFileId('0'.repeat(32));
        const digest = await crypto.subtle.digest('SHA-256', doc.output('arraybuffer'));
        doc.setFileId(Array.from(new Uint8Array(digest, 0, 16), b => b.toString(16).padStart(2, '0')).join(''));
      }
      const pdf = doc.output('blob');
      parent.postMessage({ type: 'rz-simulator-pdf', requestId: ++requestId, action, pdf, filename: filename.replace(/[\p{Cc}\p{Cf}/\\]/gu, '_') }, host);
    } catch (e) {
      active = false;
      download.disabled = save.disabled = false;
      throw e;
    }
  };
}
