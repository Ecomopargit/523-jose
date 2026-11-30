import * as Location from "expo-location";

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

/** Lê o campo `location` de um documento (ou JSON) com validação. */
export function parseLocation(value: unknown): MemberLocation | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);
  if (!isValidCoordinates(latitude, longitude)) return null;
  const accuracy = Number(raw.accuracy);
  const captured = raw.capturedAt as unknown;
  let capturedAt = "";
  if (typeof captured === "string") capturedAt = captured;
  else if (captured && typeof (captured as { toDate?: () => Date }).toDate === "function") {
    capturedAt = (captured as { toDate: () => Date }).toDate().toISOString();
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

export function mapsLink({ latitude, longitude }: Pick<MemberLocation, "latitude" | "longitude">) {
  return `https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

export function formatCoordinates({ latitude, longitude }: Pick<MemberLocation, "latitude" | "longitude">) {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

/** Pede permissão e captura a posição atual do aparelho. */
export async function captureLocation(): Promise<
  { ok: true; location: MemberLocation } | { ok: false; error: string }
> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      return {
        ok: false,
        error: "Permissão negada. Libere a localização para o app ECOMOPAR nas configurações do celular e tente de novo.",
      };
    }
    if (!(await Location.hasServicesEnabledAsync())) {
      return { ok: false, error: "O GPS está desligado. Ative a localização do celular e tente de novo." };
    }
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    const { latitude, longitude, accuracy } = position.coords;
    if (!isValidCoordinates(latitude, longitude)) {
      return { ok: false, error: "Localização inválida. Tente novamente." };
    }
    return {
      ok: true,
      location: {
        latitude,
        longitude,
        accuracy: Number.isFinite(accuracy) && accuracy ? Math.round(accuracy) : 0,
        capturedAt: new Date().toISOString(),
      },
    };
  } catch {
    return { ok: false, error: "Não foi possível obter sua localização. Verifique o GPS e tente novamente." };
  }
}
