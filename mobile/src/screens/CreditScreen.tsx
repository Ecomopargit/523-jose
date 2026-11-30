import { Feather } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DocumentSlots, type DocumentSlotState } from "../components/DocumentSlots";
import { LocationPicker } from "../components/LocationPicker";
import { saveMemberLocation } from "../lib/members";
import type { MemberLocation } from "../lib/location";
import { ScreenAtmosphere } from "../components/UI";
import { useAuth } from "../context/AuthContext";
import {
  CREDIT_MAX,
  CREDIT_MIN,
  CREDIT_STATUS_LABEL,
  fetchCredits,
  requestCredit,
  type CreditEligibility,
  type CreditRequest,
  type CreditStatus,
} from "../lib/credit";
import { fetchDocuments, pickDocumentImage, removeDocument, uploadDocument, type DocumentType } from "../lib/documents";
import { colors, fonts, shadow } from "../theme";
import type { RootStackParamList } from "../types";

type Props = NativeStackScreenProps<RootStackParamList, "Credit">;

const money = (value = 0) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const toneFor = (status: CreditStatus) =>
  status === "liberado" ? colors.green700 : status === "recusado" ? colors.brick500 : colors.amber600;

export function CreditScreen({ navigation }: Props) {
  const { member } = useAuth();
  const [items, setItems] = useState<CreditRequest[]>([]);
  const [eligibility, setEligibility] = useState<CreditEligibility | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [value, setValue] = useState("");
  const [pixKey, setPixKey] = useState(member?.chavePix ?? "");
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [docSlots, setDocSlots] = useState<Partial<Record<DocumentType, DocumentSlotState>>>({});
  const [docBusy, setDocBusy] = useState<DocumentType | null>(null);
  const [docError, setDocError] = useState("");
  const [savedLocation, setSavedLocation] = useState<MemberLocation | null>(null);
  const [locError, setLocError] = useState("");

  const load = useCallback(async () => {
    try {
      // Falha ao listar documentos não pode derrubar a tela de crédito.
      const [result, documents] = await Promise.all([fetchCredits(), fetchDocuments().catch(() => [])]);
      setItems(result.items);
      setEligibility(result.eligibility ?? null);
      setDocSlots(Object.fromEntries(documents.map((doc) => [doc.type, { uploaded: true, uploadedAt: doc.uploadedAt }])));
      setLoadError("");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Não foi possível carregar seus pedidos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const blocked = !eligibility?.eligible;
  const location = savedLocation ?? member?.location ?? null;

  async function handleLocation(next: MemberLocation) {
    setLocError("");
    const result = await saveMemberLocation(next);
    if (!result.ok) {
      setLocError(result.error);
      return;
    }
    setSavedLocation(next);
    await load();
  }

  async function pickDocument(type: DocumentType, source: "camera" | "library") {
    setDocError("");
    setDocBusy(type);
    try {
      const dataUrl = await pickDocumentImage(source);
      if (!dataUrl) return;
      await uploadDocument(type, dataUrl);
      await load();
    } catch (err) {
      setDocError(err instanceof Error ? err.message : "Não foi possível enviar o documento.");
    } finally {
      setDocBusy(null);
    }
  }

  function confirmRemove(type: DocumentType) {
    Alert.alert("Remover documento", "Quer mesmo remover este documento?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Remover",
        style: "destructive",
        onPress: () => {
          setDocError("");
          setDocBusy(type);
          removeDocument(type)
            .then(() => load())
            .catch((err) => setDocError(err instanceof Error ? err.message : "Não foi possível remover o documento."))
            .finally(() => setDocBusy(null));
        },
      },
    ]);
  }

  async function submit() {
    if (sending || blocked) return;
    setError("");
    const amount = Number(value.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return setError("Informe o valor do crédito.");
    if (amount < CREDIT_MIN) return setError(`O crédito mínimo é de ${money(CREDIT_MIN)}.`);
    if (amount > CREDIT_MAX) return setError(`O valor máximo solicitável é de ${money(CREDIT_MAX)}.`);
    if (!pixKey.trim()) return setError("Informe uma chave PIX para receber o crédito.");

    setSending(true);
    try {
      await requestCredit({ value: amount, pixKey: pixKey.trim(), reason: reason.trim() });
      setValue("");
      setReason("");
      Alert.alert("Pedido enviado", "A equipe vai analisar seu histórico. Você acompanha o resultado nesta tela.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar o pedido.");
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
      <StatusBar style="dark" />
      <ScreenAtmosphere />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={navigation.goBack} style={styles.back}><Feather color={colors.green800} name="arrow-left" size={19} /></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>BENEFÍCIO</Text>
          <Text style={styles.title}>Crédito subsidiado</Text>
        </View>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl onRefresh={() => void onRefresh()} refreshing={refreshing} />}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.hero}>
            <Text style={styles.heroLabel}>VOCÊ PODE SOLICITAR</Text>
            <Text style={styles.heroValue}>até {money(CREDIT_MAX)}</Text>
            <Text style={styles.heroHint}>Sujeito à análise · carência de {eligibility?.graceDays ?? 30} dias</Text>
          </View>

          {!loading && !loadError ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Sua localização</Text>
              <Text style={styles.hint}>Obrigatória para pedir crédito. O administrador vê o ponto no mapa ao analisar seu pedido.</Text>
              <View style={{ marginTop: 12 }}>
                <LocationPicker onChange={handleLocation} value={location} />
              </View>
              {locError ? <Text style={styles.errorText}>{locError}</Text> : null}
            </View>
          ) : null}

          {!loading && !loadError ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Seus documentos</Text>
              <Text style={styles.hint}>Anexe CNH ou RG. Só a equipe ECOMOPAR vê, para analisar seu pedido.</Text>
              <View style={{ marginTop: 12 }}>
                <DocumentSlots
                  busyType={docBusy}
                  disabled={docBusy !== null}
                  onPick={(type, source) => void pickDocument(type, source)}
                  onRemove={confirmRemove}
                  slots={docSlots}
                />
              </View>
              {docError ? <Text style={styles.errorText}>{docError}</Text> : null}
            </View>
          ) : null}

          {loading ? (
            <View style={styles.card}><ActivityIndicator color={colors.green700} /></View>
          ) : loadError ? (
            <View style={styles.card}>
              <Text style={styles.errorText}>{loadError}</Text>
              <Pressable onPress={() => void load()} style={styles.retry}><Text style={styles.retryText}>Tentar novamente</Text></Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Novo pedido</Text>
              {blocked && eligibility ? (
                <View style={styles.lock}>
                  <Feather color={colors.amber600} name="lock" size={15} />
                  <View style={{ flex: 1, gap: 3 }}>{eligibility.reasons.map((reasonText) => <Text key={reasonText} style={styles.lockText}>{reasonText}</Text>)}</View>
                </View>
              ) : null}

              <Text style={styles.label}>Valor desejado</Text>
              <TextInput editable={!blocked} keyboardType="decimal-pad" onChangeText={setValue} placeholder="0,00" placeholderTextColor={colors.inkFaint} style={[styles.input, blocked && styles.inputOff]} value={value} />
              <Text style={styles.hint}>Mínimo {money(CREDIT_MIN)} · Máximo {money(CREDIT_MAX)}</Text>

              <Text style={styles.label}>Chave PIX para receber</Text>
              <TextInput autoCapitalize="none" autoCorrect={false} editable={!blocked} onChangeText={setPixKey} placeholder="CPF, e-mail, telefone ou chave aleatória" placeholderTextColor={colors.inkFaint} style={[styles.input, blocked && styles.inputOff]} value={pixKey} />

              <Text style={styles.label}>Para que você precisa? (opcional)</Text>
              <TextInput editable={!blocked} maxLength={500} multiline onChangeText={setReason} placeholder="Ajuda a equipe na análise..." placeholderTextColor={colors.inkFaint} style={[styles.input, styles.textarea, blocked && styles.inputOff]} value={reason} />

              {error ? <Text style={styles.errorText}>{error}</Text> : null}
              <Pressable accessibilityRole="button" disabled={sending || blocked} onPress={() => void submit()} style={[styles.primary, (sending || blocked) && styles.primaryOff]}>
                {sending ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.primaryText}>Enviar pedido de crédito</Text>}
              </Pressable>
            </View>
          )}

          <Text style={styles.sectionTitle}>Meus pedidos</Text>
          <View style={styles.card}>
            {items.length === 0 ? (
              <Text style={styles.emptyText}>Você ainda não fez nenhum pedido de crédito.</Text>
            ) : (
              items.map((item, index) => {
                const tone = toneFor(item.status);
                return (
                  <View key={item.id} style={[styles.row, index > 0 && styles.rowRule]}>
                    <View style={styles.rowTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowValue}>{money(item.value)}</Text>
                        <Text style={styles.rowDate}>{new Date(item.requestedAt).toLocaleString("pt-BR")}</Text>
                      </View>
                      <View style={[styles.badge, { backgroundColor: `${tone}18` }]}><Text style={[styles.badgeText, { color: tone }]}>{CREDIT_STATUS_LABEL[item.status]}</Text></View>
                    </View>
                    {item.status === "recusado" && item.adminNote ? <Text style={styles.refusal}>Motivo: {item.adminNote}</Text> : null}
                    {item.status === "aprovado" ? <Text style={styles.rowNote}>Pedido aprovado. O PIX será enviado para a chave informada.</Text> : null}
                    {item.status === "liberado" ? <Text style={styles.rowNote}>PIX enviado para {item.pixKey}.</Text> : null}
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 },
  header: { alignItems: "center", flexDirection: "row", gap: 13, padding: 20 },
  back: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 12, borderWidth: 1, height: 40, justifyContent: "center", width: 40, ...shadow },
  eyebrow: { color: colors.green600, fontFamily: fonts.bold, fontSize: 8, letterSpacing: 1.3 },
  title: { color: colors.ink, fontFamily: fonts.extraBold, fontSize: 22, letterSpacing: -0.7, marginTop: 1 },
  content: { padding: 20, paddingBottom: 50, paddingTop: 3 },
  hero: { backgroundColor: colors.green950, borderRadius: 22, padding: 20, ...shadow },
  heroLabel: { color: "rgba(255,255,255,.5)", fontFamily: fonts.bold, fontSize: 8, letterSpacing: 1.2 },
  heroValue: { color: colors.white, fontFamily: fonts.extraBold, fontSize: 30, marginTop: 5 },
  heroHint: { color: "rgba(255,255,255,.55)", fontFamily: fonts.regular, fontSize: 9.5, marginTop: 6 },
  card: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 20, borderWidth: 1, marginTop: 14, padding: 16, ...shadow },
  cardTitle: { color: colors.ink, fontFamily: fonts.bold, fontSize: 14 },
  lock: { alignItems: "flex-start", backgroundColor: colors.amber100, borderRadius: 13, flexDirection: "row", gap: 9, marginTop: 12, padding: 12 },
  lockText: { color: colors.ink, fontFamily: fonts.medium, fontSize: 9.5, lineHeight: 14 },
  label: { color: colors.ink, fontFamily: fonts.bold, fontSize: 10.5, marginBottom: 6, marginTop: 14 },
  input: { backgroundColor: colors.background, borderColor: colors.line, borderRadius: 13, borderWidth: 1, color: colors.ink, fontFamily: fonts.regular, fontSize: 12, paddingHorizontal: 13, paddingVertical: 12 },
  inputOff: { opacity: 0.55 },
  textarea: { minHeight: 80, textAlignVertical: "top" },
  hint: { color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 9, marginTop: 6 },
  errorText: { backgroundColor: colors.brick100, borderRadius: 11, color: colors.brick500, fontFamily: fonts.medium, fontSize: 10, marginTop: 12, overflow: "hidden", padding: 11 },
  primary: { alignItems: "center", backgroundColor: colors.green700, borderRadius: 14, justifyContent: "center", marginTop: 16, minHeight: 50 },
  primaryOff: { opacity: 0.5 },
  primaryText: { color: colors.white, fontFamily: fonts.bold, fontSize: 11 },
  retry: { alignSelf: "flex-start", backgroundColor: colors.green700, borderRadius: 11, marginTop: 10, paddingHorizontal: 14, paddingVertical: 9 },
  retryText: { color: colors.white, fontFamily: fonts.bold, fontSize: 10 },
  sectionTitle: { color: colors.ink, fontFamily: fonts.bold, fontSize: 14, marginTop: 22 },
  emptyText: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 10.5 },
  row: { paddingVertical: 12 },
  rowRule: { borderTopColor: colors.line, borderTopWidth: 1 },
  rowTop: { alignItems: "center", flexDirection: "row", gap: 10 },
  rowValue: { color: colors.green800, fontFamily: fonts.extraBold, fontSize: 14 },
  rowDate: { color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 8.5, marginTop: 2 },
  rowNote: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 9.5, marginTop: 8 },
  refusal: { backgroundColor: colors.brick100, borderRadius: 10, color: colors.brick500, fontFamily: fonts.medium, fontSize: 9.5, marginTop: 8, overflow: "hidden", padding: 9 },
  badge: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  badgeText: { fontFamily: fonts.bold, fontSize: 9 },
});
