import { Feather } from "@expo/vector-icons";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";

import { formatCoordinates, mapsLink, osmEmbedUrl, type MemberLocation } from "../lib/location";
import { colors, fonts } from "../theme";

/** Mini mapa (OpenStreetMap) com o ponto marcado, coordenadas e atalho para abrir maior. */
export function LocationMap({
  location,
  height = 190,
}: {
  location: Pick<MemberLocation, "latitude" | "longitude"> & Partial<MemberLocation>;
  height?: number;
}) {
  return (
    <View style={styles.box}>
      <View style={{ height }}>
        <WebView
          nestedScrollEnabled
          originWhitelist={["https://*"]}
          scrollEnabled={false}
          source={{ uri: osmEmbedUrl(location) }}
          style={styles.web}
        />
      </View>
      <View style={styles.footer}>
        <Text style={styles.coords}>
          {formatCoordinates(location)}
          {location.accuracy ? ` · precisão ~${location.accuracy} m` : ""}
        </Text>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => void Linking.openURL(mapsLink(location))} style={styles.open}>
          <Text style={styles.openText}>Abrir no mapa</Text>
          <Feather color={colors.green700} name="external-link" size={12} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  web: { backgroundColor: colors.green50, flex: 1 },
  footer: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 9 },
  coords: { color: colors.inkSoft, fontFamily: fonts.medium, fontSize: 11.5 },
  open: { alignItems: "center", flexDirection: "row", gap: 4 },
  openText: { color: colors.green700, fontFamily: fonts.bold, fontSize: 12 },
});
