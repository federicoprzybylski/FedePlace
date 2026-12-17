import { useMemo } from "react";
import type { PlaceData } from "../../domain/place";
import { mapActions, useMapStore } from "./useMapStore";

export type { PlaceData };

/**
 * Wrapper de compatibilidad por si algún archivo externo sigue importando `usePlaces`.
 */
export function usePlaces() {
  const { places } = useMapStore();
  return useMemo(
    () => ({
      places,
      add: (p: PlaceData & { lat: number; lng: number }) =>
        mapActions.addPlace(
          { kind: p.kind, name: p.name, note: p.note, color: p.color },
          p.lat,
          p.lng
        ),
      edit: (id: string, d: PlaceData) => mapActions.updatePlace(id, d),
      remove: (id: string) => mapActions.deletePlace(id),
    }),
    [places]
  );
}
