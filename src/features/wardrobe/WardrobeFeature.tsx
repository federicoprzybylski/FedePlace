import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { SLOTS } from "../../domain/clothing";
import type { Garment, Outfit, SlotId } from "../../domain/clothing";
import { wardrobeRepository as repo } from "../../data/repositories/wardrobeRepository";
import "./wardrobe.css";

const SIZE = 64;
const POS: Record<SlotId, { x: number; y: number; ax: number; ay: number }> = {
  cabeza: { x: 70, y: 60, ax: 240, ay: 72 },
  abrigo: { x: 410, y: 150, ax: 300, ay: 160 },
  remera: { x: 70, y: 200, ax: 190, ay: 235 },
  accesorios: { x: 410, y: 310, ax: 330, ay: 320 },
  pantalon: { x: 70, y: 370, ax: 210, ay: 400 },
  calzado: { x: 410, y: 500, ax: 285, ay: 548 },
};

async function toThumb(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 360 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL("image/jpeg", 0.82);
}

export default function WardrobeFeature() {
  const [garments, setGarments] = useState<Garment[]>(() => repo.loadGarments());
  const [outfit, setOutfit] = useState<Outfit>(() => repo.loadOutfit());
  const [open, setOpen] = useState<SlotId | null>(null);
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const photoOf = (slot: SlotId) => garments.find((g) => g.id === outfit[slot])?.photo;
  const label = SLOTS.find((s) => s.id === open)?.label;
  const items = garments.filter((g) => g.slot === open);

  const choose = (slot: SlotId, id: string | undefined) => {
    const next = { ...outfit };
    if (id) next[slot] = id;
    else delete next[slot];
    if (repo.saveOutfit(next)) setOutfit(next);
    else setMsg("No se pudo guardar el cambio.");
  };

  const addFiles = async (files: File[]) => {
    if (!open || files.length === 0) return;
    setMsg("");
    const done = await Promise.allSettled(files.map(toThumb));
    const added: Garment[] = done.flatMap((r) =>
      r.status === "fulfilled" ? [{ id: crypto.randomUUID(), slot: open, photo: r.value }] : [],
    );
    if (added.length < files.length) setMsg("Algún archivo no se pudo leer como imagen.");
    if (added.length === 0) return;
    const next = [...garments, ...added];
    if (repo.saveGarments(next)) setGarments(next);
    else setMsg("No hay espacio para guardar más prendas.");
  };

  const remove = (g: Garment) => {
    if (!window.confirm("¿Eliminar esta prenda? No se puede deshacer.")) return;
    const nextGarments = garments.filter((x) => x.id !== g.id);
    if (!repo.saveGarments(nextGarments)) {
      setMsg("No se pudo eliminar la prenda.");
      return;
    }
    setGarments(nextGarments);
    // Si estaba puesta en la silueta, se saca de ahí también.
    const nextOutfit = { ...outfit };
    for (const slot of Object.keys(nextOutfit) as SlotId[]) if (nextOutfit[slot] === g.id) delete nextOutfit[slot];
    if (repo.saveOutfit(nextOutfit)) setOutfit(nextOutfit);
    setMsg("");
  };

  const onSlotKey = (e: KeyboardEvent, slot: SlotId) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(slot);
    }
  };

  return (
    <div className="wardrobe">
      {open && (
        <aside className="wardrobe__folder" aria-label={`Carpeta ${label}`}>
          <header>
            <h2>{label}</h2>
            <button className="wardrobe__btn" aria-label="Cerrar carpeta" onClick={() => setOpen(null)}>
              ×
            </button>
          </header>
          <ul className="wardrobe__grid">
            <li>
              <button className="wardrobe__add" onClick={() => fileRef.current?.click()}>
                <b>+</b>
                <span>Agregar prenda</span>
              </button>
            </li>
            {items.map((g, i) => (
              <li key={g.id} className="wardrobe__cell">
                <button
                  className={`wardrobe__tile${outfit[open] === g.id ? " is-on" : ""}`}
                  aria-pressed={outfit[open] === g.id}
                  onClick={() => choose(open, g.id)}
                >
                  <img src={g.photo} alt={`Prenda ${i + 1}`} draggable={false} />
                </button>
                <button
                  className="wardrobe__x"
                  aria-label={`Eliminar prenda ${i + 1}`}
                  title="Eliminar prenda"
                  onClick={() => remove(g)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <footer>
            <p role="status">{msg || (items.length === 0 ? "Carpeta vacía. Agregá una foto de la prenda." : "")}</p>
            <button className="wardrobe__btn" disabled={!outfit[open]} onClick={() => choose(open, undefined)}>
              Quitar de la silueta
            </button>
          </footer>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void addFiles(files);
            }}
          />
        </aside>
      )}

      <div className="wardrobe__stage">
        <svg className="wardrobe__svg" viewBox="0 0 480 600" role="group" aria-label="Silueta">
          <image
            className="wardrobe__human"
            href="/wardrobe-human.svg"
            x="142"
            y="20"
            width="196"
            height="560"
            preserveAspectRatio="xMidYMid meet"
          />
          {SLOTS.map(({ id, label: name }) => {
            const p = POS[id];
            const photo = photoOf(id);
            return (
              <g key={id}>
                <line className="wardrobe__link" x1={p.x} y1={p.y} x2={p.ax} y2={p.ay} />
                <circle className="wardrobe__dot" cx={p.ax} cy={p.ay} r="5" />
                <g
                  className={`wardrobe__slot${open === id ? " is-open" : ""}${photo ? " is-filled" : ""}`}
                  transform={`translate(${p.x - SIZE / 2} ${p.y - SIZE / 2})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Carpeta ${name}`}
                  onClick={() => setOpen(id)}
                  onKeyDown={(e) => onSlotKey(e, id)}
                >
                  <rect width={SIZE} height={SIZE} />
                  {photo ? (
                    <svg width={SIZE} height={SIZE}>
                      <image href={photo} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
                    </svg>
                  ) : (
                    <text className="wardrobe__plus" x={SIZE / 2} y={SIZE / 2 + 10}>
                      +
                    </text>
                  )}
                  <rect className="wardrobe__edge" width={SIZE} height={SIZE} />
                  <text className="wardrobe__label" x={SIZE / 2} y={SIZE + 18}>
                    {name}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
