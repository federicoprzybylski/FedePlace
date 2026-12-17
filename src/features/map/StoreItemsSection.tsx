import { useMemo, useState } from "react";
import { ITEM_CATEGORY_SUGGESTIONS } from "./config";
import { formatPrice, parsePriceInput } from "./format";
import { mapActions, useMapStore } from "./useMapStore";

interface Props {
  placeId: string;
}

export default function StoreItemsSection({ placeId }: Props) {
  const { items, links } = useMapStore();
  const [selectedItemId, setSelectedItemId] = useState("");
  const [linkPrice, setLinkPrice] = useState("");
  const [linkNote, setLinkNote] = useState("");

  const [quickOpen, setQuickOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newPrice, setNewPrice] = useState("");

  const storeLinks = useMemo(
    () => links.filter((l) => l.placeId === placeId),
    [links, placeId]
  );

  const itemById = useMemo(
    () => new Map(items.map((it) => [it.id, it])),
    [items]
  );

  const assignedIds = useMemo(
    () => new Set(storeLinks.map((l) => l.itemId)),
    [storeLinks]
  );

  const availableItems = useMemo(
    () => items.filter((it) => !assignedIds.has(it.id)),
    [items, assignedIds]
  );

  const handleAssign = async () => {
    const id = selectedItemId || availableItems[0]?.id;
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

  const handleQuickCreateAndAssign = async () => {
    if (!newName.trim()) return;
    const p = parsePriceInput(newPrice);
    const created = await mapActions.addItem({
      name: newName,
      category: newCategory,
      note: "",
      defaultPrice: p,
    });
    await mapActions.upsertStoreItem(placeId, created.id, {
      price: p,
      available: true,
      note: "",
    });
    setNewName("");
    setNewCategory("");
    setNewPrice("");
    setQuickOpen(false);
  };

  return (
    <section className="sitems">
      <div className="sitems__head">
        <h3 className="sitems__title">Ítems en esta tienda ({storeLinks.length})</h3>
        <button
          type="button"
          className="mini-btn mini-btn--cyan"
          onClick={() => setQuickOpen((v) => !v)}
        >
          {quickOpen ? "Cancelar" : "+ Crear tarjeta"}
        </button>
      </div>

      {quickOpen && (
        <div className="sitems__quick">
          <input
            type="text"
            maxLength={80}
            placeholder="Nombre del ítem"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleQuickCreateAndAssign()}
          />
          <div className="sitems__row">
            <input
              type="text"
              list="fedeplace-item-cats"
              maxLength={40}
              placeholder="Categoría"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
            />
            <input
              type="text"
              inputMode="decimal"
              placeholder="Precio"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
            />
          </div>
          <datalist id="fedeplace-item-cats">
            {ITEM_CATEGORY_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <button
            type="button"
            className="btn btn--main btn--sm"
            disabled={!newName.trim()}
            onClick={() => void handleQuickCreateAndAssign()}
          >
            Crear y agregar a tienda
          </button>
        </div>
      )}

      {availableItems.length > 0 ? (
        <div className="sitems__assign">
          <select
            aria-label="Seleccionar ítem existente"
            value={selectedItemId || availableItems[0]?.id || ""}
            onChange={(e) => setSelectedItemId(e.target.value)}
          >
            {availableItems.map((it) => (
              <option key={it.id} value={it.id}>
                {it.name}
                {it.category ? ` · ${it.category}` : ""}
              </option>
            ))}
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
              placeholder="Nota (ej: efectivo)"
              value={linkNote}
              onChange={(e) => setLinkNote(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => void handleAssign()}
          >
            + Agregar ítem existente
          </button>
        </div>
      ) : (
        <p className="sitems__empty">
          {items.length === 0
            ? "Todavía no creaste tarjetas de ítems."
            : "Ya agregaste todas tus tarjetas a esta tienda."}
        </p>
      )}

      {storeLinks.length > 0 && (
        <ul className="sitems__list">
          {storeLinks.map((link) => {
            const item = itemById.get(link.itemId);
            if (!item) return null;
            return (
              <li
                key={link.key}
                className={`sitem-row${link.available ? "" : " is-off"}`}
              >
                {item.imageDataUrl && (
                  <img
                    src={item.imageDataUrl}
                    alt={item.name}
                    className="sitem-row__img"
                  />
                )}
                <div className="sitem-row__info">
                  <strong>{item.name}</strong>
                  <span className="sitem-row__meta">
                    {item.category && <span>{item.category}</span>}
                    {link.price !== undefined && (
                      <span className="sitem-row__price">{formatPrice(link.price)}</span>
                    )}
                  </span>
                  <div className="sitem-row__edits">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Precio de ${item.name}`}
                      placeholder="Precio"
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
                      type="text"
                      maxLength={120}
                      aria-label={`Nota de ${item.name}`}
                      placeholder="Nota"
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
