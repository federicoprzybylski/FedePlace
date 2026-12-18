import type { Garment, Outfit } from "../../domain/clothing";

const GARMENTS_KEY = "wardrobe-garments";
const OUTFIT_KEY = "wardrobe-outfit";

export const wardrobeRepository = {
  loadGarments(): Garment[] {
    try {
      const data = JSON.parse(localStorage.getItem(GARMENTS_KEY) ?? "[]");
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  },

  saveGarments(garments: Garment[]): boolean {
    try {
      localStorage.setItem(GARMENTS_KEY, JSON.stringify(garments));
      return true;
    } catch {
      return false;
    }
  },

  loadOutfit(): Outfit {
    try {
      const data = JSON.parse(localStorage.getItem(OUTFIT_KEY) ?? "{}");
      return data && typeof data === "object" ? data as Outfit : {};
    } catch {
      return {};
    }
  },

  saveOutfit(outfit: Outfit): boolean {
    try {
      localStorage.setItem(OUTFIT_KEY, JSON.stringify(outfit));
      return true;
    } catch {
      return false;
    }
  },
};
