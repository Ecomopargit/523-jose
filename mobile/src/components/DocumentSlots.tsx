import { Feather } from "@expo/vector-icons";
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from "react-native";

import { DOCUMENT_TYPES, type DocumentType } from "../lib/documents";
import { colors, fonts } from "../theme";

export type DocumentSlotState = {
  /** Pré-visualização local (foto escolhida agora). */
  previewUrl?: string;
  /** Já está salvo no servidor. */
  uploaded?: boolean;
  uploadedAt?: string;
};

type Props = {
  slots: Partial<Record<DocumentType, DocumentSlotState>>;
  busyType?: DocumentType | null;
  disabled?: boolean;
  onPick: (type: DocumentType, source: "camera" | "library") => void;
  onRemove?: (type: DocumentType) => void;
};

/** Campos de anexo (CNH, RG, comprovante). Só apresenta: quem usa decide o que fazer com a foto. */
export function DocumentSlots({ slots, busyType = null, disabled = false, onPick, onRemove }: Props) {
  function choose(type: DocumentType, label: string) {
    Alert.alert(label, "Como você quer anexar?", [
      { text: "Tirar foto", onPress: () => onPick(type, "camera") },
      { text: "Escolher da galeria", onPress: () => onPick(type, "library") },
      { text: "Cancelar", style: "cancel" },
    ]);
  }

  return (
    <View style={styles.list}>
      {DOCUMENT_TYPES.map((doc) => {
        const slot = slots[doc.id];
        const filled = Boolean(slot?.previewUrl || slot?.uploaded);
        const busy = busyType === doc.id;
        const status = slot?.uploaded
          ? `Enviado${slot.uploadedAt ? ` em ${new Date(slot.uploadedAt).toLocaleDateString("pt-BR")}` : ""}`
          : slot?.previewUrl
            ? "Pronto para enviar"
            : doc.hint;
        return (
          <View key={doc.id} style={styles.row}>
            <View style={styles.thumb}>
              {slot?.previewUrl ? (
                <Image source={{ uri: slot.previewUrl }} style={styles.thumbImage} />
              ) : (
                <Feather color={filled ? colors.green700 : colors.inkFaint} name={filled ? "check-circle" : "file-text"} size={22} />
              )}
            </View>
            <View style={styles.info}>
              <Text style={styles.name}>{doc.label}</Text>
              <Text style={styles.status}>{status}</Text>
            </View>
            <Pressable
              accessibilityLabel={`${filled ? "Trocar" : "Anexar"} ${doc.label}`}
              accessibilityRole="button"
              disabled={disabled || busy}
              onPress={() => choose(doc.id, doc.label)}
              style={[styles.action, (disabled || busy) && styles.off]}
            >
              {busy ? <ActivityIndicator color={colors.green700} size="small" /> : <Text style={styles.actionText}>{filled ? "Trocar" : "Anexar"}</Text>}
            </Pressable>
            {filled && onRemove ? (
              <Pressable
                accessibilityLabel={`Remover ${doc.label}`}
                accessibilityRole="button"
                disabled={disabled || busy}
                onPress={() => onRemove(doc.id)}
                style={[styles.remove, (disabled || busy) && styles.off]}
              >
                <Feather color={colors.brick500} name="trash-2" size={15} />
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  row: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 14, borderWidth: 1, flexDirection: "row", gap: 11, padding: 11 },
  thumb: { alignItems: "center", backgroundColor: colors.green50, borderRadius: 11, height: 48, justifyContent: "center", overflow: "hidden", width: 48 },
  thumbImage: { height: 48, width: 48 },
  info: { flex: 1 },
  name: { color: colors.ink, fontFamily: fonts.bold, fontSize: 11.5 },
  status: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 9.5, marginTop: 2 },
  action: { alignItems: "center", borderColor: colors.line, borderRadius: 10, borderWidth: 1, justifyContent: "center", minHeight: 36, minWidth: 66, paddingHorizontal: 11 },
  actionText: { color: colors.green700, fontFamily: fonts.bold, fontSize: 10 },
  remove: { alignItems: "center", height: 36, justifyContent: "center", width: 32 },
  off: { opacity: 0.5 },
});
