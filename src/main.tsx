import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { initPersistence } from "./data/persistence";
import { initSync } from "./data/sync/syncService";

// PWA: permite instalar la app en el celular y abrirla sin conexión.
// No se registra dentro de la app de escritorio (Tauri) ni en `npm run dev`.
if (
  "serviceWorker" in navigator &&
  import.meta.env.PROD &&
  !("__TAURI_INTERNALS__" in window)
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}

// La interfaz arranca recién cuando los datos están listos (restaurados si hizo falta).
void initPersistence()
  .then(() => initSync())
  .catch(() => {})
  .finally(() => {
    ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  });
