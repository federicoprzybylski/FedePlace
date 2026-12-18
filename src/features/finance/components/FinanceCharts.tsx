import type { MonthlySnapshot } from "../../../domain/finance/types";
import type { TierAllocation } from "../../../domain/finance/investmentEngine";
import { formatMoney, formatPctFromBps } from "../../../domain/finance/money";
import { FX_SCALE } from "../../../domain/finance/money";

const TIER_COLORS: Record<number, string> = {
  0: "#a8b3cc",
  1: "#3ff0ff",
  2: "#19d47a",
  3: "#ffd62e",
  4: "#ff5cc8",
};

export function RiskAllocationChart({
  tiers,
  fxMicros,
}: {
  tiers: TierAllocation[];
  fxMicros?: number;
}) {
  const formatPrimary = (usdMinor: number) => {
    if (!fxMicros) return formatMoney(usdMinor, "USD");
    const arsMinor = Math.round((usdMinor * fxMicros) / FX_SCALE);
    return formatMoney(arsMinor, "ARS");
  };
  return (
    <div className="fin-chart-box">
      <h3 className="fin-sub">Distribución por Nivel de Riesgo (Actual vs. Meta)</h3>
      <div className="fin-bars">
        {tiers.map((t) => {
          const curPct = Math.min(100, t.currentBps / 100);
          const targetPct = Math.min(100, t.targetBps / 100);
          return (
            <div key={t.riskTier} className="fin-bar-row">
              <div className="fin-bar-row__top">
                <span>{t.label}</span>
                <strong>
                  {formatPrimary(t.currentUsdMinor)} · {formatPctFromBps(t.currentBps)} (meta{" "}
                  {formatPctFromBps(t.targetBps)})
                </strong>
              </div>
              <div className="fin-bar-track">
                <div
                  className="fin-bar-fill"
                  style={{
                    width: `${curPct}%`,
                    background: TIER_COLORS[t.riskTier] ?? "#3ff0ff",
                  }}
                />
                <div
                  className="fin-bar-target"
                  style={{ left: `${targetPct}%` }}
                  title={`Meta: ${formatPctFromBps(t.targetBps)}`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function NetWorthHistoryChart({ snapshots }: { snapshots: MonthlySnapshot[] }) {
  if (snapshots.length === 0) {
    return (
      <div className="fin-chart-box">
        <h3 className="fin-sub">Evolución mensual del Patrimonio (USD)</h3>
        <p className="fin-muted">
          Tocá <strong>“Guardar foto del mes”</strong> para ir armando tu gráfico histórico mes a
          mes.
        </p>
      </div>
    );
  }

  const maxVal = Math.max(100, ...snapshots.map((s) => Math.max(0, s.netWorthUsdMinor)));
  const w = 420;
  const h = 120;
  const step = snapshots.length > 1 ? (w - 40) / (snapshots.length - 1) : 0;

  const points = snapshots.map((s, i) => {
    const x = snapshots.length === 1 ? w / 2 : 20 + i * step;
    const y = h - 22 - (Math.max(0, s.netWorthUsdMinor) / maxVal) * (h - 38);
    return { x, y, s };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div className="fin-chart-box">
      <h3 className="fin-sub">Evolución mensual del Patrimonio (USD)</h3>
      <svg viewBox={`0 0 ${w} ${h}`} className="fin-svg" role="img" aria-label="Evolución patrimonio">
        <line x1="16" y1={h - 22} x2={w - 16} y2={h - 22} stroke="rgba(127,160,255,0.4)" strokeWidth="1" />
        {points.length > 1 && (
          <polyline fill="none" stroke="#3ff0ff" strokeWidth="3" points={polyline} />
        )}
        {points.map((p) => (
          <g key={p.s.month}>
            <circle cx={p.x} cy={p.y} r="5" fill="#ffd62e" stroke="#040a2c" strokeWidth="2" />
            <text x={p.x} y={h - 6} textAnchor="middle" fill="#7fa0ff" fontSize="10">
              {p.s.month.slice(2)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
