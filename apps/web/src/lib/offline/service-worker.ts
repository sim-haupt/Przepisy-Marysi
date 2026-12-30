/** Lets public/service-worker.js open the cookbook without a connection. */
export async function registerServiceWorker() {
  // The manifest is there for notifications. Nobody is asked to install anything.
  window.addEventListener("beforeinstallprompt", (event) => event.preventDefault());
  // In development, it would show old pages after every change.
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  try {
    // Every build has its own address, and the browser then replaces the one before.
    await navigator.serviceWorker.register(
      `/service-worker.js?v=${process.env.BUILD_VERSION}`,
    );
  } catch {
    // Without it, or without room for it, the cookbook works as long as there is a connection.
  }
}
