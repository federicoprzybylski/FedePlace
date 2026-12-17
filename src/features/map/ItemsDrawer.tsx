import { useMemo, useRef, useState } from "react";
import type { ItemCard } from "../../domain/item";
import { ITEM_CATEGORY_SUGGESTIONS } from "./config";
import { compressImageToDataUrl, formatPrice, parsePriceInput } from "./format";
import { useEscapeStack } from "./useEscapeStack";
import { mapActions, useMapStore } from "./useMapStore";

export default function ItemsDrawer() {
  const { items, links, places, filterItemId } = useMapStore();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [note, setNote] = useState("");
  const [price, setPrice] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [imgError, setImgError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEscapeStack(true, () => mapActions.setDrawer("none"));

  const storeCountByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of links) {
      map.set(l.itemId, (map.get(l.itemId) ?? 0) + 1);
    }
    return map;
  }, [links]);

  const placeById = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        i.note.toLowerCase().includes(q)
    );
  }, [items, search]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setCategory("");
    setNote("");
    setPrice("");
    setImageDataUrl(undefined);
    setImgError(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const loadForEdit = (item: ItemCard) => {
    setEditingId(item.id);
    setName(item.name);
    setCategory(item.category);
    setNote(item.note);
    setPrice(item.defaultPrice !== undefined ? String(item.defaultPrice) : "");
    setImageDataUrl(item.imageDataUrl);
    setImgError(null);
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    const draft = {
      name,
      category,
      note,
      defaultPrice: parsePriceInput(price),
      imageDataUrl,
    };
    if (editingId) {
      await mapActions.updateItem(editingId, draft);
    } else {
      await mapActions.addItem(draft);
    }
    resetForm();
  };

  const handleImage = async (file: File | undefined) => {
    if (!file) return;
    setImgError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setImageDataUrl(dataUrl);
    } catch (err) {
      setImgError(err instanceof Error ? err.message : "No se pudo procesar la imagen.");
    }
  };

  return (
    <aside className="ppanel ipanel" aria-label="Tarjetas de ítems">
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
        <div className="ipanel__form">
          <strong className="ipanel__subhead">
            {editingId ? "Editar tarjeta" : "Nueva tarjeta de ítem"}
          </strong>
          <input
            type="text"
            maxLength={80}
            placeholder="Nombre (ej: Taladro percutor, Café)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleSave()}
          />
          <div className="sitems__row">
            <input
              type="text"
              list="fedeplace-item-cats-main"
              maxLength={40}
              placeholder="Categoría"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <input
              type="text"
              inputMode="decimal"
              placeholder="Precio ref."
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <datalist id="fedeplace-item-cats-main">
            {ITEM_CATEGORY_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <textarea
            rows={2}
            maxLength={500}
            placeholder="Nota (marca, tamaño, detalle...)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="ipanel__imgrow">
            <label className="mini-btn">
              Foto local
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => void handleImage(e.target.files?.[0])}
              />
            </label>
            {imageDataUrl && (
              <>
                <img src={imageDataUrl} alt="Vista previa" className="ipanel__thumb" />
                <button
                  type="button"
                  className="mini-btn mini-btn--danger"
                  onClick={() => setImageDataUrl(undefined)}
                >
                  Quitar
                </button>
              </>
            )}
          </div>
          {imgError && <p className="rpanel__warn">{imgError}</p>}
          <div className="ppanel__actions">
            <button
              type="button"
              className="btn btn--main btn--sm"
              disabled={!name.trim()}
              onClick={() => void handleSave()}
            >
              {editingId ? "Guardar cambios" : "Crear tarjeta"}
            </button>
            {editingId && (
              <button type="button" className="btn btn--sm" onClick={resetForm}>
                Cancelar
              </button>
            )}
          </div>
        </div>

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
              ? "Todavía no hay tarjetas. Creá una arriba y después vinculala desde cualquier tienda."
              : "Ningún ítem coincide con la búsqueda."}
          </p>
        ) : (
          <div className="ipanel__grid">
            {filteredItems.map((it) => {
              const count = storeCountByItem.get(it.id) ?? 0;
              const isFiltering = filterItemId === it.id;
              const storeNames = links
                .filter((l) => l.itemId === it.id)
                .map((l) => placeById.get(l.placeId)?.name)
                .filter((n): n is string => Boolean(n));

              return (
                <article key={it.id} className={`icard${isFiltering ? " is-active" : ""}`}>
                  {it.imageDataUrl && (
                    <img src={it.imageDataUrl} alt={it.name} className="icard__img" />
                  )}
                  <div className="icard__body">
                    <div className="icard__top">
                      <strong className="icard__name">{it.name}</strong>
                      {it.defaultPrice !== undefined && (
                        <span className="icard__price">{formatPrice(it.defaultPrice)}</span>
                      )}
                    </div>
                    {it.category && <span className="icard__cat">{it.category}</span>}
                    {it.note && <p className="icard__note">{it.note}</p>}
                    <p className="icard__stores">
                      {count === 0
                        ? "Sin tiendas asignadas"
                        : `${count} tienda${count === 1 ? "" : "s"}: ${storeNames.join(", ")}`}
                    </p>
                    <div className="icard__actions">
                      <button
                        type="button"
                        className={`mini-btn${isFiltering ? " mini-btn--cyan" : ""}`}
                        onClick={() => mapActions.setFilterItem(isFiltering ? null : it.id)}
                      >
                        {isFiltering ? "Ocultar filtro" : "Ver en mapa"}
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={() => loadForEdit(it)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="mini-btn mini-btn--danger"
                        onClick={() => void mapActions.deleteItem(it.id)}
                      >
                        Eliminar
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
