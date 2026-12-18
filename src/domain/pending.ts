export interface PendingActivity {
  id: string;
  name: string;
  createdAt: string;
  completions: string[];
}

export function parseLocalKey(key: string): Date {
  if (key.includes("T")) return new Date(key);
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatElapsed(lastValue: string, now = new Date()): string {
  const last = parseLocalKey(lastValue);
  const elapsedMs = Math.max(0, now.getTime() - last.getTime());
  const elapsedHours = Math.floor(elapsedMs / 3600000);

  if (elapsedHours < 1) return "hace menos de una hora";
  if (elapsedHours < 24) return elapsedHours === 1 ? "hace 1 hora" : `hace ${elapsedHours} horas`;

  const elapsedDays = Math.floor(elapsedHours / 24);
  if (elapsedDays < 7) return elapsedDays === 1 ? "hace 1 día" : `hace ${elapsedDays} días`;

  if (elapsedDays < 30) {
    const elapsedWeeks = Math.floor(elapsedDays / 7);
    return elapsedWeeks === 1 ? "hace 1 semana" : `hace ${elapsedWeeks} semanas`;
  }

  const elapsedMonths = Math.floor(elapsedDays / 30);
  return elapsedMonths === 1 ? "hace 1 mes" : `hace ${elapsedMonths} meses`;
}

export function latestCompletion(activity: PendingActivity): string {
  return activity.completions[0] ?? activity.createdAt;
}

