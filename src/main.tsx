import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { initPersistence } from "./data/persistence";

// La interfaz arranca recién cuando los datos están listos (restaurados si hizo falta).
void initPersistence().finally(() => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
