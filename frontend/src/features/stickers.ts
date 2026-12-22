/**
 * Stickers: small original illustrations served from /stickers, placed on topics as images.
 * The files live in public/stickers; the backend accepts /stickers/<id>.svg as an image source.
 */
export interface Sticker {
  id: string;
  name: string;
}

export const STICKERS: Sticker[] = [
  { id: "rocket", name: "Rocket" },
  { id: "idea", name: "Idea" },
  { id: "goal", name: "Goal" },
  { id: "trophy", name: "Trophy" },
  { id: "coffee", name: "Coffee" },
  { id: "book", name: "Book" },
  { id: "heart", name: "Heart" },
  { id: "star", name: "Star" },
  { id: "done", name: "Done" },
  { id: "warning", name: "Warning" },
  { id: "milestone", name: "Milestone" },
  { id: "globe", name: "Globe" },
  { id: "calendar", name: "Calendar" },
  { id: "growth", name: "Growth" },
  { id: "money", name: "Money" },
  { id: "team", name: "Team" },
  { id: "settings", name: "Settings" },
  { id: "nature", name: "Nature" },
  { id: "sun", name: "Sun" },
  { id: "cloud", name: "Cloud" },
  { id: "energy", name: "Energy" },
  { id: "puzzle", name: "Puzzle" },
  { id: "announce", name: "Announce" },
  { id: "key", name: "Key" },
];

export const stickerSrc = (id: string) => `/stickers/${id}.svg`;
