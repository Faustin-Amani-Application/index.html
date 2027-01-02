(function () {
  const endpoint = "/api/closeout-state";
  window.__AZURE_SYNC_ENDPOINT__ = endpoint;

  try {
    window.__RESET_COLLAB__?.setEndpoint(endpoint);
  } catch (error) {
    console.error("Impossible de configurer le point de synchronisation", error);
  }

  function lockEndpointField() {
    document.querySelectorAll('input[placeholder="/api/closeout-state"]').forEach((input) => {
      input.value = endpoint;
      input.disabled = true;
      input.setAttribute("aria-label", `${endpoint} (configuré automatiquement)`);
    });
  }

  new MutationObserver(lockEndpointField).observe(document.documentElement, {
    childList: true,
    subtree: true
  });
  lockEndpointField();
})();
