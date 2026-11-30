import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { captureLocation, type MemberLocation } from "../lib/location";
import { colors, fonts } from "../theme";
import { LocationMap } from "./LocationMap";
import { Button } from "./UI";

/** Captura a localização atual do aparelho (GPS) e mostra o mini mapa. */
export function LocationPicker({
  value,
  onChange,
}: {
  value: MemberLocation | null;
  onChange: (location: MemberLocation) => void | Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function capture() {
    setLoading(true);
    setError("");
    const result = await captureLocation();
    if (!result.ok) {
      setLoading(false);
      setError(result.error);
      return;
    }
    try {
      await onChange(result.location);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.wrap}>
      {value ? <LocationMap location={value} /> : null}
      <Button
        icon="map-pin"
        label={value ? "Atualizar minha localização" : "Compartilhar minha localização"}
        loading={loading}
        onPress={() => void capture()}
        variant={value ? "outline" : "primary"}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  error: { backgroundColor: colors.brick100, borderRadius: 12, color: colors.danger, fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 18, padding: 12 },
});
