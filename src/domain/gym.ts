import { toKey } from "./calendar";

export interface GymSet {
  id: string;
  reps: number;
  weight: number; // kg
}

/** Ejercicio con series: el nombre lo escribís vos. */
export interface StrengthExercise {
  id: string;
  kind: "strength";
  name: string;
  sets: GymSet[];
}

/** Cinta: minutos y velocidad promedio, sin series. */
export interface TreadmillExercise {
  id: string;
  kind: "treadmill";
  minutes: number;
  speedKmh: number;
}

export type Exercise = StrengthExercise | TreadmillExercise;

export interface GymSession {
  id: string;
  number: number; // Sesión 1, 2, 3…
  date: string; // YYYY-MM-DD (día local)
  exercises: Exercise[];
  createdAt: number;
}

export const nextSessionNumber = (sessions: GymSession[]): number =>
  sessions.reduce((max, s) => Math.max(max, s.number), 0) + 1;

export function newSession(sessions: GymSession[], now = new Date()): GymSession {
  return {
    id: crypto.randomUUID(),
    number: nextSessionNumber(sessions),
    date: toKey(now),
    exercises: [],
    createdAt: now.getTime(),
  };
}

/** Nueva serie: arranca con las repeticiones y el peso de la anterior, para cargar rápido. */
export function newSet(previous?: GymSet): GymSet {
  return { id: crypto.randomUUID(), reps: previous?.reps ?? 0, weight: previous?.weight ?? 0 };
}

export const treadmillKm = (e: TreadmillExercise): number => (e.minutes / 60) * e.speedKmh;

export function sessionSummary(s: GymSession) {
  let sets = 0;
  let volumeKg = 0;
  let km = 0;
  for (const e of s.exercises) {
    if (e.kind === "treadmill") km += treadmillKm(e);
    else {
      sets += e.sets.length;
      volumeKg += e.sets.reduce((sum, set) => sum + set.reps * set.weight, 0);
    }
  }
  return { exercises: s.exercises.length, sets, volumeKg, km };
}
