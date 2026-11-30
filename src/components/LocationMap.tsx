import { ExternalLink } from "lucide-react";
import {
  formatCoordinates,
  mapsLink,
  osmEmbedUrl,
  type MemberLocation,
} from "@/lib/location-types";

/** Mini mapa (OpenStreetMap) com o ponto marcado, coordenadas e link para abrir maior. */
export default function LocationMap({
  location,
  height = 200,
}: {
  location: Pick<MemberLocation, "latitude" | "longitude"> & Partial<MemberLocation>;
  height?: number;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-line-soft bg-white">
      <iframe
        title="Mapa da localização"
        src={osmEmbedUrl(location)}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="block w-full border-0"
        style={{ height }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11.5px] text-ink-soft">
        <span className="font-mono-num">
          {formatCoordinates(location)}
          {location.accuracy ? ` · precisão ~${location.accuracy} m` : ""}
        </span>
        <a
          href={mapsLink(location)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-green-700 hover:underline"
        >
          Abrir no mapa <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}
