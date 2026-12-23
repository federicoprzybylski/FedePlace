import { useState } from "react";
import type { FormEvent } from "react";
import { createFinanceId as newId, formatMoney, todayIso } from "../../domain/finance/money";
import { load, parseMonto, save, saldo } from "./store";
import type { Balance, Fijo, Mov } from "./store";
import "./balance.css";

const money = (n: number) => formatMoney(n, "ARS");

function FijoRow({ fijo, pago, anterior, onPay, onUndo, onDelete }: {
  fijo: Fijo; pago?: Mov; anterior?: Mov;
  onPay: (minor: number) => void; onUndo: () => void; onDelete: () => void;
}) {
  const [monto, setMonto] = useState(anterior ? String(anterior.minor / 100).replace(".", ",") : "");
  return (
    <li className="bal__row">
      <span>{fijo.nombre}<small>Día {fijo.dia}</small></span>
      {pago ? (
        <>
          <b>−{money(pago.minor)}</b>
          <button type="button" onClick={onUndo}>Cambiar monto</button>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); const n = parseMonto(monto); if (n) onPay(n); }}>
          <input inputMode="decimal" aria-label={`Monto de ${fijo.nombre}`} placeholder="Monto" value={monto} onChange={(e) => setMonto(e.target.value)} />
          <button type="submit" disabled={!parseMonto(monto)}>Descontar</button>
        </form>
      )}
      <button type="button" aria-label={`Borrar ${fijo.nombre}`} onClick={onDelete}>✕</button>
    </li>
  );
}

export default function BalanceFeature() {
  const [data, setData] = useState<Balance>(load);
  const [mes, setMes] = useState(() => todayIso().slice(0, 7));
  const [tipo, setTipo] = useState<Mov["tipo"]>("gasto");
  const [nombre, setNombre] = useState("");
  const [monto, setMonto] = useState("");
  const [fijoNombre, setFijoNombre] = useState("");
  const [fijoDia, setFijoDia] = useState("1");

  const update = (next: Balance) => { save(next); setData(next); };
  // En un mes pasado, los movimientos quedan fechados dentro de ese mes.
  const fecha = todayIso().startsWith(mes) ? todayIso() : `${mes}-01`;
  const delMes = data.movs.filter((m) => m.fecha.startsWith(mes));
  const total = (t: Mov["tipo"]) => delMes.filter((m) => m.tipo === t).reduce((a, m) => a + m.minor, 0);
  const addMov = (m: Omit<Mov, "id" | "fecha">) => update({ ...data, movs: [{ ...m, id: newId("mov"), fecha }, ...data.movs] });
  const delMov = (id: string) => update({ ...data, movs: data.movs.filter((m) => m.id !== id) });

  const submitMov = (e: FormEvent) => {
    e.preventDefault();
    addMov({ tipo, nombre: nombre.trim() || (tipo === "ingreso" ? "Sueldo" : "Gasto"), minor: parseMonto(monto) });
    setNombre(""); setMonto("");
  };
  const submitFijo = (e: FormEvent) => {
    e.preventDefault();
    const dia = Math.min(28, Math.max(1, Math.trunc(Number(fijoDia)) || 1));
    update({ ...data, fijos: [...data.fijos, { id: newId("fijo"), nombre: fijoNombre.trim(), dia, desde: mes }] });
    setFijoNombre("");
  };

  return (
    <div className="bal">
      <header className="bal__head">
        <h1 className="fin__title">Mi balance</h1>
        <input type="month" aria-label="Mes" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
      </header>
      <p className="bal__total">Disponible <strong>{money(saldo(data))}</strong>
        <span>Este mes entró {money(total("ingreso"))} y salió {money(total("gasto"))}</span></p>

      <div className="bal__cols">
        <section>
          <h2>Cargar movimiento</h2>
          <form className="bal__form" onSubmit={submitMov}>
            <select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as Mov["tipo"])}>
              <option value="gasto">Gasto</option>
              <option value="ingreso">Ingreso</option>
            </select>
            <input aria-label="Nombre" placeholder={tipo === "ingreso" ? "Sueldo" : "¿En qué?"} value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <input inputMode="decimal" aria-label="Monto" placeholder="Monto" value={monto} onChange={(e) => setMonto(e.target.value)} />
            <button type="submit" disabled={!parseMonto(monto)}>Guardar</button>
          </form>
          <ul>
            {delMes.map((m) => (
              <li className="bal__row" key={m.id}>
                <span>{m.nombre}<small>{m.fecha.split("-").reverse().join("/")}</small></span>
                <b>{m.tipo === "ingreso" ? "+" : "−"}{money(m.minor)}</b>
                <button type="button" aria-label={`Borrar ${m.nombre}`} onClick={() => delMov(m.id)}>✕</button>
              </li>
            ))}
            {delMes.length === 0 && <li>Cargá tu sueldo para empezar el mes.</li>}
          </ul>
        </section>

        <section>
          <h2>Gastos fijos</h2>
          <form className="bal__form" onSubmit={submitFijo}>
            <input aria-label="Nombre del gasto fijo" placeholder="Ej: Comida del perro" value={fijoNombre} onChange={(e) => setFijoNombre(e.target.value)} />
            <input type="number" min="1" max="28" aria-label="Día del mes en que avisa" title="Día del aviso" value={fijoDia} onChange={(e) => setFijoDia(e.target.value)} />
            <button type="submit" disabled={!fijoNombre.trim()}>Agregar</button>
          </form>
          <ul>
            {data.fijos.filter((f) => f.desde <= mes).map((f) => {
              const pago = delMes.find((m) => m.fijoId === f.id);
              return (
                <FijoRow
                  key={`${f.id}-${mes}`}
                  fijo={f}
                  pago={pago}
                  anterior={data.movs.find((m) => m.fijoId === f.id)}
                  onPay={(minor) => addMov({ tipo: "gasto", nombre: f.nombre, minor, fijoId: f.id })}
                  onUndo={() => pago && delMov(pago.id)}
                  onDelete={() => window.confirm(`¿Borrar "${f.nombre}"? Los pagos ya cargados se conservan.`) &&
                    update({ ...data, fijos: data.fijos.filter((x) => x.id !== f.id) })}
                />
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
