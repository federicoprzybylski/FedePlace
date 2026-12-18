import type { PendingActivity } from "../../domain/pending";

const KEY = "pending-activities";
const listeners = new Set<(activities: PendingActivity[]) => void>();

export const pendingRepository = {
  load(): PendingActivity[] {
    try {
      const raw = localStorage.getItem(KEY);
      const data = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(data)) return [];
      return (data as PendingActivity[]).map((activity) => {
        const createdAt = activity.createdAt && !activity.createdAt.includes("T")
          ? `${activity.createdAt}T12:00:00.000`
          : activity.createdAt;
        const completions = Array.isArray(activity.completions)
          ? activity.completions.map((completion) =>
              completion.includes("T") ? completion : `${completion}T12:00:00.000`
            )
          : [];
        return { ...activity, createdAt, completions };
      });
    } catch {
      return [];
    }
  },

  save(activities: PendingActivity[]): boolean {
    try {
      localStorage.setItem(KEY, JSON.stringify(activities));
      listeners.forEach((listener) => listener(activities));
      return true;
    } catch {
      return false;
    }
  },

  subscribe(listener: (activities: PendingActivity[]) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
