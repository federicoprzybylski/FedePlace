import { useMemo, useState } from "react";
import { formatPrice } from "./format";
import { useEscapeStack } from "./useEscapeStack";
import { mapActions, useMapStore } from "./useMapStore";

interface Props {
  onOpenItemsTab?: () => void;
}

export default function ItemsDrawer({ onOpenItemsTab }: Props) {
  const { items, categories, links, places, filterItemId } = useMapStore();
  const [search, setSearch] = useState("");

  useEscapeStack(true, () => mapActions.setDrawer("none"));

  const placeById = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => {
      const catName = catById.get(i.categoryId)?.name ?? i.category;
      return (
        i.name.toLowerCase().includes(q) ||
        catName.toLowerCase().includes(q) ||
        i.note.toLowerCase().includes(q)
      );
    });
  }, [items, search, catById]);

  return (
    <aside className="ppanel ipanel" aria-label="Buscar tiendas por ítem">
      <div className="ppanel__header-row">
        <h2 className="ppanel__title">Ítems</h2>
        <button
          type="button"
          className="mini-btn"
          onClick={() => mapActions.setDrawer("none")}
          aria-label="Cerrar panel de ítems"
        >
          ×
        </button>
      </div>

      <div className="ppanel__scroll">
        <p className="ppanel__hint">
          Las tarjetas se crean y organizan en la pestaña <strong>Ítems</strong>. Acá podés
          buscarlas para resaltar en qué tiendas se encuentran.
        </p>

        {onOpenItemsTab && (
          <button type="button" className="btn btn--cyan btn--sm" onClick={onOpenItemsTab}>
            Abrir pestaña Ítems ↗
          </button>
        )}

        <div className="ipanel__catalog-head">
          <input
            type="text"
            placeholder="Filtrar tarjetas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {filterItemId && (
            <button
              type="button"
              className="mini-btn mini-btn--danger"
              onClick={() => mapActions.setFilterItem(null)}
            >
              Quitar filtro mapa
            </button>
          )}
        </div>

        {filteredItems.length === 0 ? (
          <p className="ppanel__hint">
            {items.length === 0
              ? "Todavía no hay tarjetas. Crealas en la pestaña Ítems."
              : "Ningún ítem coincide con la búsqueda."}
          </p>
        ) : (
          <div className="ipanel__grid">
            {filteredItems.map((it) => {
              const catName = catById.get(it.categoryId)?.name ?? it.category;
              const isFiltering = filterItemId === it.id;
              const storeNames = links
                .filter((l) => l.itemId === it.id)
                .map((l) => placeById.get(l.placeId)?.name)
                .filter((n): n is string => Boolean(n));

              return (
                <article key={it.id} className={`icard${isFiltering ? " is-active" : ""}`}>
                  {it.imageDataUrl ? (
                    <img src={it.imageDataUrl} alt={it.name} className="icard__img" />
                  ) : (
                    <div className="icard__img icard__img--empty" aria-hidden="true">
                      {it.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="icard__body">
                    <div className="icard__top">
                      <strong className="icard__name">{it.name}</strong>
                      {it.defaultPrice !== undefined && (
                        <span className="icard__price">{formatPrice(it.defaultPrice)}</span>
                      )}
                    </div>
                    {catName && <span className="icard__cat">{catName}</span>}
                    {it.note && <p className="icard__note">{it.note}</p>}
                    <p className="icard__stores">
                      {storeNames.length === 0
                        ? "Sin tiendas asignadas"
                        : `${storeNames.length} tienda${storeNames.length === 1 ? "" : "s"}: ${storeNames.join(", ")}`}
                    </p>
                    <div className="icard__actions">
                      <button
                        type="button"
                        className={`mini-btn${isFiltering ? " mini-btn--cyan" : ""}`}
                        onClick={() => mapActions.setFilterItem(isFiltering ? null : it.id)}
                      >
                        {isFiltering ? "Ocultar filtro" : "Ver en mapa"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
