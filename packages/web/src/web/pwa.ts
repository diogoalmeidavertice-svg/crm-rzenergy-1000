if (import.meta.env.MODE === "production" && "serviceWorker" in navigator && window.isSecureContext) {
  const register = () => {
    void navigator.serviceWorker.register("/service-worker.js").catch((error: unknown) => {
      console.warn("Não foi possível ativar a instalação do RZEnergy CRM.", error);
    });
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
