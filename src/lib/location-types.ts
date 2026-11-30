/** Localização do associado (sem dependências de servidor, usável no navegador). */

export type MemberLocation = {
  latitude: number;
  longitude: number;
  /** Precisão estimada em metros (0 quando desconhecida). */
  accuracy: number;
  /** ISO do momento em que a localização foi capturada. */
  capturedAt: string;
};

export function isValidCoordinates(latitude: unknown, longitude: unknown) {
  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180 &&
    !(latitude === 0 && longitude === 0)
  );
}

/** Lê o campo `location` de um documento (ou de um JSON) com validação. */
export function parseLocation(value: unknown): MemberLocation | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);
  if (!isValidCoordinates(latitude, longitude)) return null;
  const accuracy = Number(raw.accuracy);
  const capturedRaw = raw.capturedAt as unknown;
  let capturedAt = "";
  if (typeof capturedRaw === "string") capturedAt = capturedRaw;
  else if (capturedRaw && typeof (capturedRaw as { toDate?: () => Date }).toDate === "function") {
    capturedAt = (capturedRaw as { toDate: () => Date }).toDate().toISOString();
  }
  return {
    latitude,
    longitude,
    accuracy: Number.isFinite(accuracy) && accuracy > 0 ? Math.round(accuracy) : 0,
    capturedAt,
  };
}

/** Mapa incorporável do OpenStreetMap (não exige chave de API). */
export function osmEmbedUrl({ latitude, longitude }: Pick<MemberLocation, "latitude" | "longitude">) {
  const delta = 0.004;
  const bbox = [longitude - delta, latitude - delta, longitude + delta, latitude + delta]
    .map((n) => n.toFixed(6))
    .join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${latitude.toFixed(6)}%2C${longitude.toFixed(6)}`;
}

/** Link para abrir o ponto no Google Maps (rota/visualização maior). */
export function mapsLink({ latitude, longitude }: Pick<MemberLocation, "latitude" | "longitude">) {
  return `https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

export function formatCoordinates({ latitude, longitude }: Pick<MemberLocation, "latitude" | "longitude">) {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}
