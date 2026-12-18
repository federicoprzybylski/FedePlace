import { useMemo, useState } from "react";
import { formatPrice, parsePriceInput } from "./format";
import { mapActions, useMapStore } from "./useMapStore";

interface Props {
  placeId: string;
  onOpenItemsTab?: () => void;
}

export default function StoreItemsSection({ placeId, onOpenItemsTab }: Props) {
  const { items, categories, links } = useMapStore();
  const [selectedItemId, setSelectedItemId] = useState("");
  const [linkPrice, setLinkPrice] = useState("");
  const [linkNote, setLinkNote] = useState("");

  const storeLinks = useMemo(
    () => links.filter((l) => l.placeId === placeId),
    [links, placeId]
  );

  const itemById = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const assignedIds = useMemo(
    () => new Set(storeLinks.map((l) => l.itemId)),
    [storeLinks]
  );

  const availableItems = useMemo(
    () => items.filter((it) => !assignedIds.has(it.id)),
    [items, assignedIds]
  );

  const handleAssign = async () => {
    const id = availableItems.some((it) => it.id === selectedItemId)
      ? selectedItemId
      : availableItems[0]?.id;
    if (!id) return;
    const item = itemById.get(id);
    const parsedPrice = parsePriceInput(linkPrice) ?? item?.defaultPrice;
    await mapActions.upsertStoreItem(placeId, id, {
      price: parsedPrice,
      available: true,
      note: linkNote,
    });
    setSelectedItemId("");
    setLinkPrice("");
    setLinkNote("");
  };

  const activeSelectId = availableItems.some((it) => it.id === selectedItemId)
    ? selectedItemId
    : availableItems[0]?.id ?? "";

  return (
    <section className="sitems">
      <div className="sitems__head">
        <h3 className="sitems__title">Ítems en esta tienda ({storeLinks.length})</h3>
        {onOpenItemsTab && (
          <button
            type="button"
            className="mini-btn mini-btn--cyan"
            onClick={onOpenItemsTab}
          >
            Ir a Ítems ↗
          </button>
        )}
      </div>

      {availableItems.length > 0 ? (
        <div className="sitems__assign">
          <select
            aria-label="Seleccionar ítem creado"
            value={activeSelectId}
            onChange={(e) => setSelectedItemId(e.target.value)}
          >
            {availableItems.map((it) => {
              const catName = catById.get(it.categoryId)?.name || it.category;
              return (
                <option key={it.id} value={it.id}>
                  {it.name}
                  {catName ? ` · ${catName}` : ""}
                </option>
              );
            })}
          </select>
          <div className="sitems__row">
            <input
              type="text"
              inputMode="decimal"
              placeholder="Precio aquí (opcional)"
              value={linkPrice}
              onChange={(e) => setLinkPrice(e.target.value)}
            />
            <input
              type="text"
              maxLength={120}
              placeholder="Nota en tienda (ej: efectivo)"
              value={linkNote}
              onChange={(e) => setLinkNote(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn--sm btn--main"
            onClick={() => void handleAssign()}
          >
            + Agregar ítem existente
          </button>
        </div>
      ) : (
        <p className="sitems__empty">
          {items.length === 0
            ? "Todavía no creaste tarjetas. Crealas en la pestaña Ítems y volvé acá para seleccionarlas."
            : "Ya vinculaste todas tus tarjetas a esta tienda."}
        </p>
      )}

      {storeLinks.length > 0 && (
        <ul className="sitems__list">
          {storeLinks.map((link) => {
            const item = itemById.get(link.itemId);
            if (!item) return null;
            const catName = catById.get(item.categoryId)?.name;
            const effectivePrice = link.price ?? item.defaultPrice;
            return (
              <li
                key={link.key}
                className={`sitem-row${link.available ? "" : " is-off"}`}
              >
                {item.imageDataUrl ? (
                  <img
                    src={item.imageDataUrl}
                    alt={item.name}
                    className="sitem-row__img"
                  />
                ) : (
                  <div className="sitem-row__img sitem-row__img--empty" aria-hidden="true">
                    {item.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="sitem-row__info">
                  <strong>{item.name}</strong>
                  <span className="sitem-row__meta">
                    {catName && <span className="sitem-row__cat">{catName}</span>}
                    {effectivePrice !== undefined && (
                      <span className="sitem-row__price">{formatPrice(effectivePrice)}</span>
                    )}
                  </span>
                  {item.note && <p className="sitem-row__note">{item.note}</p>}
                  <div className="sitem-row__edits">
                    <input
                      key={`${link.key}-p-${link.price ?? ""}`}
                      type="text"
                      inputMode="decimal"
                      aria-label={`Precio de ${item.name} en esta tienda`}
                      placeholder="Precio aquí"
                      defaultValue={link.price !== undefined ? String(link.price) : ""}
                      onBlur={(e) => {
                        const nextPrice = parsePriceInput(e.target.value);
                        if (nextPrice !== link.price) {
                          void mapActions.upsertStoreItem(placeId, item.id, {
                            price: nextPrice,
                            available: link.available,
                            note: link.note,
                          });
                        }
                      }}
                    />
                    <input
                      key={`${link.key}-n-${link.note}`}
                      type="text"
                      maxLength={120}
                      aria-label={`Nota de ${item.name} en esta tienda`}
                      placeholder="Nota tienda"
                      defaultValue={link.note}
                      onBlur={(e) => {
                        if (e.target.value.trim() !== link.note) {
                          void mapActions.upsertStoreItem(placeId, item.id, {
                            price: link.price,
                            available: link.available,
                            note: e.target.value,
                          });
                        }
                      }}
                    />
                  </div>
                </div>
                <div className="sitem-row__btns">
                  <button
                    type="button"
                    className={`mini-btn${link.available ? " mini-btn--ok" : ""}`}
                    title={link.available ? "Marcar sin stock" : "Marcar disponible"}
                    onClick={() =>
                      void mapActions.upsertStoreItem(placeId, item.id, {
                        price: link.price,
                        available: !link.available,
                        note: link.note,
                      })
                    }
                  >
                    {link.available ? "Stock" : "Sin"}
                  </button>
                  <button
                    type="button"
                    className="mini-btn mini-btn--danger"
                    title="Quitar de esta tienda"
                    onClick={() => void mapActions.removeStoreItem(placeId, item.id)}
                  >
                    ×
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
