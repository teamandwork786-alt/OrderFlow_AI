import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./view/app.js";
import "./view/styles.css";
import "./view/storefront.css";

// "always": the app decides what to do with no connection (read the cached
// order, queue a checklist action) instead of the library pausing the request.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, networkMode: "always" },
    mutations: { networkMode: "always" }
  }
});

// The service worker caches only the app shell. It is registered in production
// builds; the dev server and the browser tests run without it.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Web root element is missing.");

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>
);
