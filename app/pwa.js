if ("serviceWorker" in navigator && window.isSecureContext && /^https?:$/.test(window.location.protocol)) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js", { scope: "./" }).catch((error) => {
      console.error("Wardwell offline support could not be registered.", error);
    });
  });
}
