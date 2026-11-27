import { Feather } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenAtmosphere } from "../components/UI";
import { fetchMovements, type Movement, type MovementsResponse } from "../lib/movements";
import { colors, fonts, shadow } from "../theme";
import type { RootStackParamList } from "../types";

type Props = NativeStackScreenProps<RootStackParamList, "Movements">;
type Filter = "todos" | "entradas" | "saques" | "bonus" | "credito";

const money = (value = 0) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const FILTERS: { id: Filter; label: string }[] = [
  { id: "todos", label: "Tudo" },
  { id: "entradas", label: "Depósitos" },
  { id: "saques", label: "Saques" },
  { id: "bonus", label: "Bônus" },
  { id: "credito", label: "Crédito" },
];

function matches(item: Movement, filter: Filter) {
  if (filter === "todos") return true;
  if (filter === "saques") return item.kind === "saque";
  if (filter === "bonus") return item.kind === "bonus";
  if (filter === "credito") return item.kind === "credito";
  return item.direction === "entrada" && item.kind !== "bonus" && item.kind !== "credito";
}

function iconFor(item: Movement): keyof typeof Feather.glyphMap {
  if (item.status === "recusado") return "x-circle";
  if (item.status === "pendente") return "clock";
  if (item.kind === "saque") return "arrow-up-right";
  if (item.kind === "bonus") return "gift";
  if (item.kind === "credito") return "dollar-sign";
  return "arrow-down-left";
}

const toneFor = (status: Movement["status"]) =>
  status === "confirmado" ? colors.green700 : status === "pendente" ? colors.amber600 : colors.brick500;

export function MovementsScreen({ navigation, route }: Props) {
  const memberId = route.params?.memberId;
  const memberName = route.params?.memberName;
  const showAll = Boolean(route.params?.all) && !memberId;
  const [data, setData] = useState<MovementsResponse | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("todos");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      setData(await fetchMovements(showAll ? { all: true } : { memberId }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar o extrato.");
    }
  }, [memberId, showAll]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const items = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.items ?? []).filter((item) => {
      if (!matches(item, filter)) return false;
      if (!term) return true;
      return (
        item.memberName.toLowerCase().includes(term) ||
        item.memberEmail.toLowerCase().includes(term) ||
        item.detail.toLowerCase().includes(term)
      );
    });
  }, [data, filter, search]);
  const summary = data?.summary;

  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
      <StatusBar style="dark" />
      <ScreenAtmosphere />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={navigation.goBack} style={styles.back}><Feather color={colors.green800} name="arrow-left" size={19} /></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>{showAll ? "TODOS OS ASSOCIADOS" : memberId ? "EXTRATO DO ASSOCIADO" : "HISTÓRICO FINANCEIRO"}</Text>
          <Text numberOfLines={1} style={styles.title}>{showAll ? "Movimentações" : memberId ? memberName || "Movimentações" : "Extrato"}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl onRefresh={() => void onRefresh()} refreshing={refreshing} />} showsVerticalScrollIndicator={false}>
        <View style={styles.summaryGrid}>
          <Summary label="Depositado" value={money(summary?.entradas)} />
          <Summary label="Saques pagos" value={money(summary?.saques)} />
          <Summary color={colors.amber600} label="Em análise" value={money(summary?.emAnalise)} />
          <Summary color={colors.green700} label="Bônus" value={money(summary?.bonus)} />
        </View>
        {data?.availableToWithdraw != null ? (
          <View style={styles.available}>
            <Feather color={colors.green700} name="check-circle" size={16} />
            <Text style={styles.availableText}>Livre para saque agora: <Text style={styles.availableValue}>{money(data.availableToWithdraw)}</Text></Text>
          </View>
        ) : null}

        {showAll ? (
          <View style={styles.searchBox}>
            <Feather color={colors.inkFaint} name="search" size={15} />
            <TextInput autoCapitalize="none" autoCorrect={false} onChangeText={setSearch} placeholder="Buscar associado ou e-mail" placeholderTextColor={colors.inkFaint} style={styles.searchInput} value={search} />
          </View>
        ) : null}

        <View style={styles.filters}>
          {FILTERS.map((option) => (
            <Pressable key={option.id} onPress={() => setFilter(option.id)} style={[styles.filter, filter === option.id && styles.filterActive]}>
              <Text style={[styles.filterText, filter === option.id && styles.filterTextActive]}>{option.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.card}>
          {error ? (
            <View style={styles.empty}><Text style={styles.emptyTitle}>Não foi possível carregar</Text><Text style={styles.emptyText}>{error}</Text><Pressable onPress={() => void load()} style={styles.retry}><Text style={styles.retryText}>Tentar novamente</Text></Pressable></View>
          ) : !data ? (
            <View style={styles.empty}><ActivityIndicator color={colors.green700} /></View>
          ) : items.length === 0 ? (
            <View style={styles.empty}><Feather color={colors.green700} name="inbox" size={22} /><Text style={styles.emptyTitle}>Nenhuma movimentação</Text><Text style={styles.emptyText}>Suas operações aparecerão aqui.</Text></View>
          ) : (
            items.map((item, index) => {
              const tone = toneFor(item.status);
              const outgoing = item.direction === "saida";
              return (
                <Pressable
                  key={item.id}
                  disabled={!showAll}
                  onPress={() => navigation.push("Movements", { memberId: item.memberId, memberName: item.memberName })}
                  style={[styles.row, index > 0 && styles.rowRule]}
                >
                  <View style={[styles.rowIcon, { backgroundColor: `${tone}18` }]}><Feather color={tone} name={iconFor(item)} size={16} /></View>
                  <View style={{ flex: 1 }}>
                    {showAll ? <Text numberOfLines={1} style={styles.rowMember}>{item.memberName}</Text> : null}
                    <Text style={styles.rowTitle}>{item.title}</Text>
                    <Text style={styles.rowDate}>{new Date(item.date).toLocaleString("pt-BR")}</Text>
                    {item.detail ? <Text numberOfLines={2} style={styles.rowDetail}>{item.detail}</Text> : null}
                  </View>
                  <View style={styles.rowRight}>
                    <Text style={[styles.rowValue, { color: outgoing ? colors.ink : colors.green700 }]}>{outgoing ? "−" : "+"} {money(item.amount)}</Text>
                    <Text style={[styles.rowStatus, { color: tone }]}>{item.statusLabel}</Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Summary({ label, value, color }: { label: string; value: string; color?: string }) {
  return <View style={styles.summaryCard}><Text style={styles.summaryLabel}>{label}</Text><Text style={[styles.summaryValue, color ? { color } : null]}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 },
  header: { alignItems: "center", flexDirection: "row", gap: 13, padding: 20 },
  back: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 12, borderWidth: 1, height: 40, justifyContent: "center", width: 40, ...shadow },
  eyebrow: { color: colors.green600, fontFamily: fonts.bold, fontSize: 8, letterSpacing: 1.3 },
  title: { color: colors.ink, fontFamily: fonts.extraBold, fontSize: 22, letterSpacing: -0.7, marginTop: 1 },
  content: { padding: 20, paddingBottom: 40, paddingTop: 3 },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  summaryCard: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 16, borderWidth: 1, flexBasis: "47%", flexGrow: 1, padding: 13, ...shadow },
  summaryLabel: { color: colors.inkSoft, fontFamily: fonts.semibold, fontSize: 9.5 },
  summaryValue: { color: colors.ink, fontFamily: fonts.extraBold, fontSize: 15, marginTop: 5 },
  available: { alignItems: "center", backgroundColor: colors.green50, borderColor: colors.green100, borderRadius: 14, borderWidth: 1, flexDirection: "row", gap: 8, marginTop: 12, padding: 12 },
  availableText: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 10.5 },
  availableValue: { color: colors.green700, fontFamily: fonts.bold },
  searchBox: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 14, borderWidth: 1, flexDirection: "row", gap: 9, marginTop: 14, paddingHorizontal: 13 },
  searchInput: { color: colors.ink, flex: 1, fontFamily: fonts.regular, fontSize: 11, paddingVertical: 11 },
  rowMember: { color: colors.green700, fontFamily: fonts.bold, fontSize: 9.5, marginBottom: 2 },
  filters: { flexDirection: "row", gap: 8, marginBottom: 12, marginTop: 18 },
  filter: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 12, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 8 },
  filterActive: { backgroundColor: colors.green700, borderColor: colors.green700 },
  filterText: { color: colors.inkSoft, fontFamily: fonts.bold, fontSize: 9.5 },
  filterTextActive: { color: colors.white },
  card: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 20, borderWidth: 1, overflow: "hidden", ...shadow },
  row: { alignItems: "center", flexDirection: "row", gap: 11, padding: 14 },
  rowRule: { borderTopColor: colors.line, borderTopWidth: 1 },
  rowIcon: { alignItems: "center", borderRadius: 12, height: 38, justifyContent: "center", width: 38 },
  rowTitle: { color: colors.ink, fontFamily: fonts.bold, fontSize: 11 },
  rowDate: { color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 8.5, marginTop: 2 },
  rowDetail: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 8.5, marginTop: 3 },
  rowRight: { alignItems: "flex-end", maxWidth: 120 },
  rowValue: { fontFamily: fonts.extraBold, fontSize: 11.5 },
  rowStatus: { fontFamily: fonts.bold, fontSize: 8.5, marginTop: 3 },
  empty: { alignItems: "center", gap: 7, padding: 30 },
  emptyTitle: { color: colors.ink, fontFamily: fonts.bold, fontSize: 12 },
  emptyText: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 10, textAlign: "center" },
  retry: { backgroundColor: colors.green700, borderRadius: 11, marginTop: 6, paddingHorizontal: 14, paddingVertical: 9 },
  retryText: { color: colors.white, fontFamily: fonts.bold, fontSize: 10 },
});
