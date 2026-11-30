"use client";

import { useState } from "react";
import { LoaderCircle, LocateFixed } from "lucide-react";
import LocationMap from "@/components/LocationMap";
import { isValidCoordinates, type MemberLocation } from "@/lib/location-types";

function geoErrorMessage(error: GeolocationPositionError) {
  if (error.code === error.PERMISSION_DENIED) {
    return "Permissão negada. Libere a localização nas configurações do navegador para este site e tente de novo.";
  }
  if (error.code === error.TIMEOUT) {
    return "Não conseguimos obter sua localização a tempo. Verifique o GPS/sinal e tente novamente.";
  }
  return "Não foi possível obter sua localização. Verifique o GPS e tente novamente.";
}

/** Captura a localização atual do aparelho (geolocalização do navegador) e mostra o mini mapa. */
export default function LocationPicker({
  value,
  onChange,
  disabled,
}: {
  value: MemberLocation | null;
  onChange: (location: MemberLocation) => void;
  disabled?: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function capture() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("Este navegador não permite obter a localização.");
      return;
    }
    setLoading(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLoading(false);
        const { latitude, longitude, accuracy } = position.coords;
        if (!isValidCoordinates(latitude, longitude)) {
          setError("Localização inválida. Tente novamente.");
          return;
        }
        onChange({
          latitude,
          longitude,
          accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : 0,
          capturedAt: new Date().toISOString(),
        });
      },
      (geoError) => {
        setLoading(false);
        setError(geoErrorMessage(geoError));
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  return (
    <div className="space-y-3">
      {value ? <LocationMap location={value} /> : null}
      <button
        type="button"
        onClick={capture}
        disabled={loading || disabled}
        className={`${value ? "btn-outline" : "btn-primary"} btn-md w-full`}
      >
        {loading ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <LocateFixed className="h-4 w-4" />
        )}
        <span>
          {loading
            ? "Obtendo localização..."
            : value
              ? "Atualizar minha localização"
              : "Compartilhar minha localização"}
        </span>
      </button>
      {error ? (
        <p role="alert" className="rounded-xl bg-brick-100 px-3 py-2.5 text-xs text-brick-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
