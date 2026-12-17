import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as RPointerEvent } from "react";
import { COLORS } from "../../domain/palette";
import type { PinColorId } from "../../domain/place";
import { UNCATEGORIZED_CATEGORY_ID } from "../../domain/item";
import type { ItemCard, ItemCategory } from "../../domain/item";
import { compressImageToDataUrl, formatPrice, parsePriceInput } from "../map/format";
import { useEscapeStack } from "../map/useEscapeStack";
import { mapActions, useMapStore } from "../map/useMapStore";
import "./items.css";

interface Props {
  onJumpToMap?: () => void;
}

interface Target {
  categoryId: string;
  index: number;
}

interface Drag {
  id: string;
  active: boolean;
  sx: number;
  sy: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
  w: number;
  target: Target | null;
}

function resolveColorHex(colorId: PinColorId): string {
  return COLORS.find((c) => c.id === colorId)?.hex ?? COLORS[0].hex;
}

/** Calcula en qué categoría (columna) y posición vertical caería la tarjeta. */
function findTarget(x: number, y: number): Target | null {
  const col = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-icol]");
  if (!col) return null;
  const slot = col.querySelector<HTMLElement>(".islot");
  const slotH = slot ? slot.offsetHeight + 10 : 0; // 10 = gap de .icol__body
  let index = 0;
  col.querySelectorAll<HTMLElement>("[data-icard]").forEach((el) => {
    const r = el.getBoundingClientRect();
    const after = slot && slot.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
    if (r.top + r.height / 2 - (after ? slotH : 0) < y) index++;
  });
  return { categoryId: col.dataset.icol!, index };
}

interface ItemCardViewProps {
  item: ItemCard;
  storeChips: { id: string; name: string; price?: number; available: boolean }[];
  floating?: boolean;
  onDown?: (e: RPointerEvent<HTMLElement>) => void;
  onColor?: (color: PinColorId) => void;
  onEdit?: () => void;
  onRemove?: () => void;
  onJumpStore?: (placeId: string) => void;
}

function ItemCardView({
  item,
  storeChips,
  floating,
  onDown,
  onColor,
  onEdit,
  onRemove,
  onJumpStore,
}: ItemCardViewProps) {
  const [picking, setPicking] = useState(false);

  const minStorePrice = useMemo(() => {
    const prices = storeChips
      .map((s) => s.price)
      .filter((p): p is number => p !== undefined && Number.isFinite(p));
    if (prices.length === 0) return item.defaultPrice;
    return Math.min(...prices);
  }, [storeChips, item.defaultPrice]);

  return (
    <article
      className="icard-k"
      data-icard={floating ? undefined : item.id}
      style={{ "--c": resolveColorHex(item.color) } as CSSProperties}
      onPointerDown={onDown}
    >
      {!floating && (
        <button
          type="button"
          className="icard-k__x"
          aria-label="Eliminar ítem"
          onClick={onRemove}
        >
          ×
        </button>
      )}

      <div className="icard-k__top">
        {item.imageDataUrl ? (
          <img src={item.imageDataUrl} alt={item.name} className="icard-k__img" draggable={false} />
        ) : (
          <div className="icard-k__img icard-k__img--empty" aria-hidden="true">
            {item.name.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="icard-k__head">
          <p className="icard-k__title">{item.name}</p>
          {minStorePrice !== undefined && (
            <span className="icard-k__price">{formatPrice(minStorePrice)}</span>
          )}
        </div>
      </div>

      {item.note && <p className="icard-k__note">{item.note}</p>}

      {storeChips.length > 0 && (
        <div className="icard-k__stores">
          {storeChips.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`icard-k__store${s.available ? "" : " is-off"}`}
              title="Ver esta tienda en el mapa"
              onClick={() => onJumpStore?.(s.id)}
            >
              {s.name}
              {s.price !== undefined ? ` · ${formatPrice(s.price)}` : ""}
            </button>
          ))}
        </div>
      )}

      <footer className="icard-k__foot">
        {!floating && !picking && (
          <button type="button" className="icard-k__edit" onClick={onEdit}>
            Editar
          </button>
        )}
        {picking ? (
          <div className="iswatches">
            {COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`idot${c.id === item.color ? " is-on" : ""}`}
                style={{ "--c": c.hex } as CSSProperties}
                aria-label={c.name}
                onClick={() => {
                  onColor?.(c.id);
                  setPicking(false);
                }}
              />
            ))}
          </div>
        ) : (
          <button
            type="button"
            className="idot"
            style={{ "--c": resolveColorHex(item.color) } as CSSProperties}
            aria-label="Cambiar color"
            onClick={() => setPicking(true)}
          />
        )}
      </footer>
    </article>
  );
}

function EditItemModal({
  item,
  categories,
  onClose,
}: {
  item: ItemCard;
  categories: ItemCategory[];
  onClose: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(item.defaultPrice !== undefined ? String(item.defaultPrice) : "");
  const [note, setNote] = useState(item.note);
  const [categoryId, setCategoryId] = useState(item.categoryId || UNCATEGORIZED_CATEGORY_ID);
  const [color, setColor] = useState<PinColorId>(item.color);
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(item.imageDataUrl);
  const [imgError, setImgError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEscapeStack(true, onClose);

  const handleImage = async (file: File | undefined) => {
    if (!file) return;
    setImgError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setImageDataUrl(dataUrl);
    } catch (err) {
      setImgError(err instanceof Error ? err.message : "No se pudo leer la imagen.");
    }
  };

  const save = async () => {
    if (!name.trim()) return;
    await mapActions.updateItem(item.id, {
      name,
      categoryId,
      color,
      note,
      defaultPrice: parsePriceInput(price),
      imageDataUrl,
    });
    onClose();
  };

  return (
    <div
      className="imodal-bg"
      role="dialog"
      aria-modal="true"
      aria-label="Editar tarjeta de ítem"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="imodal">
        <div className="imodal__head">
          <h2>Editar ítem</h2>
          <button type="button" className="imodal__x" aria-label="Cerrar" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="imodal__body">
          <div className="imodal__preview">
            {imageDataUrl ? (
              <img src={imageDataUrl} alt="Vista previa" className="imodal__img" />
            ) : (
              <div className="imodal__img imodal__img--empty">
                {name.trim().slice(0, 2).toUpperCase() || "IMG"}
              </div>
            )}
            <div className="imodal__img-actions">
              <label className="ibtn ibtn--cyan">
                {imageDataUrl ? "Cambiar foto" : "Subir foto"}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => void handleImage(e.target.files?.[0])}
                />
              </label>
              {imageDataUrl && (
                <button
                  type="button"
                  className="ibtn ibtn--danger"
                  onClick={() => {
                    setImageDataUrl(undefined);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                >
                  Quitar
                </button>
              )}
            </div>
          </div>
          {imgError && <p className="imodal__warn">{imgError}</p>}

          <label className="imodal__field">
            Nombre
            <input
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <div className="imodal__row">
            <label className="imodal__field">
              Precio ref.
              <input
                type="text"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            <label className="imodal__field">
              Categoría
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value={UNCATEGORIZED_CATEGORY_ID}>Sin categoría</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="imodal__field">
            Nota
            <textarea
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>

          <div className="iswatches imodal__swatches" role="group" aria-label="Color">
            {COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`idot${c.id === color ? " is-on" : ""}`}
                style={{ "--c": c.hex } as CSSProperties}
                aria-label={c.name}
                onClick={() => setColor(c.id)}
              />
            ))}
          </div>

          <div className="imodal__actions">
            <button
              type="button"
              className="ibtn ibtn--main"
              disabled={!name.trim()}
              onClick={() => void save()}
            >
              Guardar
            </button>
            <button type="button" className="ibtn" onClick={onClose}>
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CategoryColumnHeader({
  id,
  name,
  count,
  locked,
  canMoveLeft,
  canMoveRight,
}: {
  id: string;
  name: string;
  count: number;
  locked: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  const [text, setText] = useState(name);

  const commit = () => {
    setRenaming(false);
    if (text.trim() && text.trim() !== name) {
      void mapActions.renameCategory(id, text.trim());
    } else {
      setText(name);
    }
  };

  const handleDelete = () => {
    if (count > 0) {
      const ok = window.confirm(
        `¿Eliminar la categoría "${name}"? Sus ${count} ítem${count === 1 ? "" : "s"} pasarán a "Sin categoría".`
      );
      if (!ok) return;
    }
    void mapActions.deleteCategory(id);
  };

  return (
    <header className="icol__head">
      <div className="icol__title-wrap">
        {renaming ? (
          <input
            className="icol__rename"
            autoFocus
            maxLength={40}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") {
                setText(name);
                setRenaming(false);
              }
            }}
          />
        ) : (
          <h2
            title={locked ? undefined : "Doble clic para renombrar"}
            onDoubleClick={() => {
              if (!locked) {
                setText(name);
                setRenaming(true);
              }
            }}
          >
            {name}
          </h2>
        )}
        <span className="icol__count">{count}</span>
      </div>

      {!locked && !renaming && (
        <div className="icol__tools">
          <button
            type="button"
            className="icol__tool"
            disabled={!canMoveLeft}
            aria-label="Mover categoría a la izquierda"
            onClick={() => void mapActions.moveCategory(id, -1)}
          >
            ◀
          </button>
          <button
            type="button"
            className="icol__tool"
            disabled={!canMoveRight}
            aria-label="Mover categoría a la derecha"
            onClick={() => void mapActions.moveCategory(id, 1)}
          >
            ▶
          </button>
          <button
            type="button"
            className="icol__tool"
            aria-label="Renombrar categoría"
            onClick={() => {
              setText(name);
              setRenaming(true);
            }}
          >
            ✎
          </button>
          <button
            type="button"
            className="icol__tool icol__tool--danger"
            aria-label="Eliminar categoría"
            onClick={handleDelete}
          >
            ×
          </button>
        </div>
      )}
    </header>
  );
}

export default function ItemsFeature({ onJumpToMap }: Props) {
  const { items, categories, links, places } = useMapStore();
  const [search, setSearch] = useState("");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");

  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const colsRef = useRef<HTMLDivElement>(null);

  const setD = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };
  const dragId = drag?.id;

  useEffect(() => {
    void mapActions.hydrate();
  }, []);

  const placeById = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);

  const storesByItem = useMemo(() => {
    const map = new Map<string, { id: string; name: string; price?: number; available: boolean }[]>();
    for (const l of links) {
      const place = placeById.get(l.placeId);
      if (!place) continue;
      const list = map.get(l.itemId) ?? [];
      list.push({ id: place.id, name: place.name, price: l.price, available: l.available });
      map.set(l.itemId, list);
    }
    return map;
  }, [links, placeById]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => {
      const storeNames = (storesByItem.get(it.id) ?? []).map((s) => s.name.toLowerCase()).join(" ");
      return (
        it.name.toLowerCase().includes(q) ||
        it.note.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        storeNames.includes(q)
      );
    });
  }, [items, search, storesByItem]);

  // Refs para que el drag&drop lea el estado más fresco al soltar (incluso si hay búsqueda activa)
  const itemsRef = useRef(items);
  const visibleItemsRef = useRef(visibleItems);
  const searchRef = useRef(search);
  itemsRef.current = items;
  visibleItemsRef.current = visibleItems;
  searchRef.current = search;

  useEffect(() => {
    if (!dragId) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const active = d.active || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6;
      if (!active) return;

      // Auto-scroll horizontal suave si arrastrás cerca de los bordes
      const scroller = colsRef.current;
      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        if (e.clientX > rect.right - 64) scroller.scrollLeft += 14;
        else if (e.clientX < rect.left + 64) scroller.scrollLeft -= 14;
      }

      setD({
        ...d,
        active,
        x: e.clientX,
        y: e.clientY,
        target: findTarget(e.clientX, e.clientY),
      });
    };
    const onUp = () => {
      const d = dragRef.current;
      setD(null);
      if (d?.active && d.target) {
        let realIndex = d.target.index;
        if (searchRef.current.trim()) {
          const allInTarget = itemsRef.current.filter(
            (it) => it.categoryId === d.target!.categoryId && it.id !== d.id
          );
          const visInTarget = visibleItemsRef.current.filter(
            (it) => it.categoryId === d.target!.categoryId && it.id !== d.id
          );
          if (d.target.index < visInTarget.length) {
            const beforeItem = visInTarget[d.target.index];
            const foundIdx = allInTarget.findIndex((it) => it.id === beforeItem.id);
            realIndex = foundIdx >= 0 ? foundIdx : allInTarget.length;
          } else {
            realIndex = allInTarget.length;
          }
        }
        void mapActions.moveItem(d.id, d.target.categoryId, realIndex);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setD(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, [dragId]);

  const columns = useMemo(
    () => [
      { id: UNCATEGORIZED_CATEGORY_ID, name: "Sin categoría", colorHexVal: "var(--sky)", locked: true },
      ...categories.map((c) => ({
        id: c.id,
        name: c.name,
        colorHexVal: resolveColorHex(c.color),
        locked: false,
      })),
    ],
    [categories]
  );

  const startDrag = (e: RPointerEvent<HTMLElement>, item: ItemCard) => {
    if (
      e.button !== 0 ||
      (e.target as HTMLElement).closest("button, input, textarea, select, a, label")
    ) {
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    setD({
      id: item.id,
      active: false,
      sx: e.clientX,
      sy: e.clientY,
      x: e.clientX,
      y: e.clientY,
      ox: e.clientX - r.left,
      oy: e.clientY - r.top,
      w: r.width,
      target: null,
    });
  };

  const handleAddCategory = async () => {
    const name = newCatName.trim();
    if (name) {
      await mapActions.addCategory(name);
    }
    setNewCatName("");
    setAddingCat(false);
  };

  const handleJumpStore = (placeId: string) => {
    mapActions.focusPlaceOnMap(placeId);
    onJumpToMap?.();
  };

  const dragging = drag?.active ? items.find((it) => it.id === drag.id) : undefined;
  const editingItem = editingItemId ? items.find((it) => it.id === editingItemId) : undefined;

  return (
    <div className="iboard">
      <header className="iboard__head">
        <div className="iboard__title-block">
          <h1 className="iboard__title">Ítems</h1>
          <span className="iboard__hint">
            Creá las tarjetas desde una <strong>Tienda</strong> en el mapa y organizalas acá por categoría.
          </span>
        </div>

        <div className="iboard__controls">
          <input
            type="text"
            className="iboard__search"
            placeholder="Buscar ítem, nota o tienda..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {onJumpToMap && (
            <button type="button" className="ibtn ibtn--cyan" onClick={onJumpToMap}>
              Ir al Mapa ↗
            </button>
          )}
        </div>
      </header>

      <div ref={colsRef} className="icols">
        {columns.map((col, colIdx) => {
          const allInCol = visibleItems.filter((it) => it.categoryId === col.id);
          const list = allInCol.filter((it) => it.id !== dragging?.id);
          const over = drag?.active && drag.target?.categoryId === col.id;
          const slotAt = over ? drag!.target!.index : -1;

          // índice dentro de `categories` (descontando columna "Sin categoría")
          const userIdx = colIdx - 1;

          return (
            <section
              key={col.id}
              className={`icol${col.locked ? " icol--locked" : ""}${over ? " is-over" : ""}`}
              style={{ "--col-c": col.colorHexVal } as CSSProperties}
              data-icol={col.id}
            >
              <CategoryColumnHeader
                id={col.id}
                name={col.name}
                count={allInCol.length}
                locked={col.locked}
                canMoveLeft={userIdx > 0}
                canMoveRight={userIdx >= 0 && userIdx < categories.length - 1}
              />

              <div className="icol__body">
                {list.map((it, i) => (
                  <Fragment key={it.id}>
                    {i === slotAt && <div className="islot" />}
                    <ItemCardView
                      item={it}
                      storeChips={storesByItem.get(it.id) ?? []}
                      onDown={(e) => startDrag(e, it)}
                      onColor={(color) => void mapActions.setItemColor(it.id, color)}
                      onEdit={() => setEditingItemId(it.id)}
                      onRemove={() => void mapActions.deleteItem(it.id)}
                      onJumpStore={handleJumpStore}
                    />
                  </Fragment>
                ))}
                {slotAt >= list.length && <div className="islot" />}
                {allInCol.length === 0 && !over && (
                  <p className="icol__empty">
                    {items.length === 0
                      ? "Sin ítems aún. Crealos dentro de una Tienda en el mapa."
                      : "Arrastrá ítems acá."}
                  </p>
                )}
              </div>
            </section>
          );
        })}

        {/* Columna horizontal para sumar nuevas categorías */}
        <div className="icol-add">
          {addingCat ? (
            <div className="icol-add__form">
              <input
                autoFocus
                type="text"
                className="iadd-input"
                maxLength={40}
                placeholder="Ej: Heladerías, Hardware..."
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleAddCategory();
                  if (e.key === "Escape") {
                    setNewCatName("");
                    setAddingCat(false);
                  }
                }}
              />
              <div className="icol-add__btns">
                <button
                  type="button"
                  className="ibtn ibtn--cyan"
                  disabled={!newCatName.trim()}
                  onClick={() => void handleAddCategory()}
                >
                  Crear
                </button>
                <button
                  type="button"
                  className="ibtn"
                  onClick={() => {
                    setNewCatName("");
                    setAddingCat(false);
                  }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="iadd-col" onClick={() => setAddingCat(true)}>
              + Nueva categoría
            </button>
          )}
        </div>
      </div>

      {dragging && drag && (
        <div
          className="ifloat"
          style={{ left: drag.x - drag.ox, top: drag.y - drag.oy, width: drag.w }}
        >
          <ItemCardView
            item={dragging}
            storeChips={storesByItem.get(dragging.id) ?? []}
            floating
          />
        </div>
      )}

      {editingItem && (
        <EditItemModal
          item={editingItem}
          categories={categories}
          onClose={() => setEditingItemId(null)}
        />
      )}
    </div>
  );
}
