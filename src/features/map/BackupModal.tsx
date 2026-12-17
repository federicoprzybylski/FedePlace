import { useRef, useState } from "react";
import { useEscapeStack } from "./useEscapeStack";
import { mapActions, useMapStore } from "./useMapStore";

export default function BackupModal() {
  const { places, items, links } = useMapStore();
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const fileRef = useRef<HTMLInputElement>(null);

  useEscapeStack(true, () => mapActions.setDrawer("none"));

  const handleExport = () => {
    const json = mapActions.exportBackupJson();
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fedeplace-mapa-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus("Backup JSON descargado.");
    setError(null);
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setStatus(null);
    try {
      const text = await file.text();
      const summary = await mapActions.importBackupJson(text, mode);
      setStatus(
        `Importado: ${summary.places} lugares, ${summary.items} ítems, ${summary.links} vínculos.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error importando backup.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div
      className="mmodal-bg"
      role="dialog"
      aria-modal="true"
      aria-label="Backup local"
      onClick={(e) => {
        if (e.target === e.currentTarget) mapActions.setDrawer("none");
      }}
    >
      <div className="ppanel mmodal">
        <div className="ppanel__header-row">
          <h2 className="ppanel__title">Backup</h2>
          <button
            type="button"
            className="mini-btn"
            onClick={() => mapActions.setDrawer("none")}
            aria-label="Cerrar backup"
          >
            ×
          </button>
        </div>

        <div className="ppanel__scroll">
          <p className="ppanel__hint">
            Tus datos se guardan 100% locales en IndexedDB del navegador: {places.length} lugares,{" "}
            {items.length} ítems y {links.length} relaciones tienda-ítem.
          </p>

          <button type="button" className="btn btn--main" onClick={handleExport}>
            Exportar JSON
          </button>

          <hr className="mmodal__sep" />

          <div className="seg" role="group" aria-label="Modo de importación">
            <button
              type="button"
              className={`seg__btn${mode === "merge" ? " is-on" : ""}`}
              onClick={() => setMode("merge")}
            >
              Combinar
            </button>
            <button
              type="button"
              className={`seg__btn${mode === "replace" ? " is-on" : ""}`}
              onClick={() => setMode("replace")}
            >
              Reemplazar todo
            </button>
          </div>

          <label className="btn btn--cyan" style={{ textAlign: "center" }}>
            Importar JSON
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => void handleImport(e.target.files?.[0])}
            />
          </label>

          {status && <p className="mmodal__ok">{status}</p>}
          {error && <p className="rpanel__warn">{error}</p>}
        </div>
      </div>
    </div>
  );
}
