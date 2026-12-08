import type { Stop } from "./types";

export type PhotoKind = "stops" | "expenses";

export function photoUrl(code: string, kind: PhotoKind, item: { id: string; version: number; hasPhoto?: boolean }) {
  return item.hasPhoto
    ? `/api/trips/${encodeURIComponent(code)}/photos/${kind}/${encodeURIComponent(item.id)}?v=${item.version}`
    : undefined;
}

// Original illustrations of the demo sights. Custom uploads take precedence.
const demoPlaces = {
  Delhi: { file: "delhi", sight: "India Gate, a sandstone war memorial in New Delhi." },
  Jaipur: { file: "jaipur", sight: "Hawa Mahal, the pink sandstone Palace of Winds." },
  Ajmer: { file: "ajmer", sight: "Ajmer Sharif, the shrine of Sufi saint Moinuddin Chishti." },
  Pushkar: { file: "pushkar", sight: "Pushkar Lake, surrounded by bathing ghats and temples." },
  Udaipur: { file: "udaipur", sight: "Lake Pichola and the palaces along its shore." },
} as const;

export function stopPlace(code: string, stop: Stop, demo?: boolean) {
  const place = demo && Object.hasOwn(demoPlaces, stop.name) ? demoPlaces[stop.name as keyof typeof demoPlaces] : undefined;
  const uploaded = photoUrl(code, "stops", stop);
  return {
    src: uploaded ?? (place ? `/places/${place.file}.svg` : undefined),
    alt: uploaded ? `Photo of ${stop.name}` : `Illustration of ${stop.name}`,
    description: [place?.sight, stop.note?.trim()].filter(Boolean).join(" "),
  };
}
