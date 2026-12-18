import { useState } from "react";
import type { CSSProperties } from "react";
import { COLORS } from "../../domain/palette";
import type { PlaceData, PlaceKind } from "../../domain/place";
import { copyTextToClipboard, formatCoords } from "./format";
import StoreItemsSection from "./StoreItemsSection";
import { useEscapeStack } from "./useEscapeStack";
import { mapActions } from "./useMapStore";

interface Props {
  isNew: boolean;
  placeId?: string;
  lat: number;
  lng: number;
  initial: PlaceData;
  onSave: (data: PlaceData) => void;
  onClose: () => void;
  onDelete?: () => void;
  onOpenItemsTab?: () => void;
}

export default function PlacePanel({
  isNew,
  placeId,
  lat,
  lng,
  initial,
  onSave,
  onClose,
  onDelete,
  onOpenItemsTab,
}: Props) {
  const [name, setName] = useState(initial.name);
  const [note, setNote] = useState(initial.note);
  const [color, setColor] = useState(initial.color);
  const [kind, setKind] = useState<PlaceKind>(initial.kind);

  const canSave = name.trim().length > 0;
  const coordsStr = formatCoords(lat, lng, 6);

  const save = () => {
    if (!canSave) return;
    onSave({ name: name.trim(), note: note.trim(), color, kind });
  };

  useEscapeStack(true, onClose);

  return (
    <aside className="ppanel" aria-label={isNew ? "Nuevo lugar" : "Detalle de lugar"}>
      <h2 className="ppanel__title">
        {isNew ? (kind === "store" ? "Nueva tienda" : "Nuevo lugar") : kind === "store" ? "Tienda" : "Lugar"}
      </h2>

      <div className="ppanel__scroll">
        <div className="ppanel__coords">
          <span>{coordsStr}</span>
          <button
            type="button"
            className="mini-btn"
            onClick={async () => {
              const ok = await copyTextToClipboard(coordsStr);
              mapActions.toast(ok ? "Coordenadas copiadas" : "No se pudo copiar");
            }}
          >
            Copiar
          </button>
        </div>

        <div className="seg" role="group" aria-label="Tipo de pin">
          <button
            type="button"
            className={`seg__btn${kind === "generic" ? " is-on" : ""}`}
            aria-pressed={kind === "generic"}
            onClick={() => setKind("generic")}
          >
            Lugar
          </button>
          <button
            type="button"
            className={`seg__btn${kind === "store" ? " is-on" : ""}`}
            aria-pressed={kind === "store"}
            onClick={() => setKind("store")}
          >
            Tienda
          </button>
        </div>

        <label className="ppanel__field">
          Nombre
          <input
            autoFocus
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
          />
        </label>

        <label className="ppanel__field">
          Nota
          <textarea
            rows={3}
            maxLength={600}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        <div className="ppanel__colors" role="group" aria-label="Color del pin">
          {COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`sw${c.id === color ? " is-on" : ""}`}
              style={{ "--c": c.hex } as CSSProperties}
              aria-label={c.name}
              aria-pressed={c.id === color}
              onClick={() => setColor(c.id)}
            />
          ))}
        </div>

        <div className="ppanel__actions">
          <button type="button" className="btn btn--main" disabled={!canSave} onClick={save}>
            Guardar
          </button>
          <button
            type="button"
            className="btn btn--cyan"
            onClick={() => {
              void mapActions.addRouteStop({
                label: name.trim() || coordsStr,
                lat,
                lng,
                placeId,
              });
            }}
          >
            + Ruta
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cerrar
          </button>
          {onDelete && (
            <button type="button" className="btn btn--danger" onClick={onDelete}>
              Eliminar
            </button>
          )}
        </div>

        {!isNew && placeId && kind === "store" && (
          <StoreItemsSection placeId={placeId} onOpenItemsTab={onOpenItemsTab} />
        )}
        {isNew && kind === "store" && (
          <p className="ppanel__hint">
            Guardá primero la tienda para empezar a asignarle tarjetas de ítems.
          </p>
        )}
      </div>
    </aside>
  );
}
