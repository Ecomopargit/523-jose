import { Feather } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenAtmosphere } from "../components/UI";
import {
  CREDIT_GRACE_DAYS,
  CREDIT_STATUS_LABEL,
  decideCredit,
  fetchCredits,
  type CreditAction,
  type CreditEligibility,
  type CreditMemberSnapshot,
  type CreditRequest,
  type RiskAssessment,
  type CreditStatus,
} from "../lib/credit";
import { DOCUMENT_TYPES, fetchDocuments, type MemberDocument } from "../lib/documents";
import { LocationMap } from "../components/LocationMap";
import { fetchMovements, type MovementsResponse } from "../lib/movements";
import { colors, fonts, shadow } from "../theme";
import type { RootStackParamList } from "../types";

type Props = NativeStackScreenProps<RootStackParamList, "AdminCredit">;
type Filter = "todos" | CreditStatus;

const money = (value = 0) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dateTime = (iso: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const toneFor = (status: CreditStatus) =>
  status === "liberado" ? colors.green700 : status === "recusado" ? colors.brick500 : status === "aprovado" ? "#345a91" : colors.amber600;
const FILTERS: Filter[] = ["solicitado", "aprovado", "liberado", "recusado", "todos"];

export function AdminCreditScreen({ navigation }: Props) {
  const [items, setItems] = useState<CreditRequest[]>([]);
  const [filter, setFilter] = useState<Filter>("solicitado");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await fetchCredits({ all: true });
      setItems(result.items);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os pedidos.");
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

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter(
      (item) =>
        (filter === "todos" || item.status === filter) &&
        (!term || item.memberName.toLowerCase().includes(term) || item.memberEmail.toLowerCase().includes(term) || item.memberCpf.includes(term)),
    );
  }, [filter, items, search]);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const countOf = (status: CreditStatus) => items.filter((item) => item.status === status).length;

  if (selected) {
    return (
      <CreditDetail
        item={selected}
        onBack={() => setSelectedId(null)}
        onChanged={(next) => setItems((current) => current.map((entry) => (entry.id === next.id ? next : entry)))}
        onOpenStatement={() => navigation.navigate("Movements", { memberId: selected.memberId, memberName: selected.memberName })}
      />
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
      <StatusBar style="dark" />
      <ScreenAtmosphere />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={navigation.goBack} style={styles.back}><Feather color={colors.green800} name="arrow-left" size={19} /></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>ANÁLISE FINANCEIRA</Text>
          <Text style={styles.title}>Pedidos de crédito</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl onRefresh={() => void onRefresh()} refreshing={refreshing} />} showsVerticalScrollIndicator={false}>
        <View style={styles.summaryGrid}>
          <Summary label="Em análise" value={String(countOf("solicitado"))} color={colors.amber600} />
          <Summary label="A pagar (aprovados)" value={String(countOf("aprovado"))} color="#345a91" />
          <Summary label="Liberados" value={String(countOf("liberado"))} color={colors.green700} />
          <Summary label="Recusados" value={String(countOf("recusado"))} color={colors.brick500} />
        </View>

        <View style={styles.searchBox}>
          <Feather color={colors.inkFaint} name="search" size={15} />
          <TextInput autoCapitalize="none" autoCorrect={false} onChangeText={setSearch} placeholder="Buscar associado, CPF ou e-mail" placeholderTextColor={colors.inkFaint} style={styles.searchInput} value={search} />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {FILTERS.map((option) => (
            <Pressable key={option} onPress={() => setFilter(option)} style={[styles.filter, filter === option && styles.filterActive]}>
              <Text style={[styles.filterText, filter === option && styles.filterTextActive]}>{option === "todos" ? "Todos" : CREDIT_STATUS_LABEL[option]}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.card}>
          {error ? (
            <View style={styles.empty}><Text style={styles.emptyTitle}>Não foi possível carregar</Text><Text style={styles.emptyText}>{error}</Text><Pressable onPress={() => void load()} style={styles.retry}><Text style={styles.retryText}>Tentar novamente</Text></Pressable></View>
          ) : loading ? (
            <View style={styles.empty}><ActivityIndicator color={colors.green700} /></View>
          ) : visible.length === 0 ? (
            <View style={styles.empty}><Feather color={colors.green700} name="inbox" size={22} /><Text style={styles.emptyTitle}>Nenhum pedido</Text><Text style={styles.emptyText}>Os pedidos dos associados aparecerão aqui.</Text></View>
          ) : (
            visible.map((item, index) => {
              const tone = toneFor(item.status);
              return (
                <Pressable key={item.id} onPress={() => setSelectedId(item.id)} style={[styles.row, index > 0 && styles.rowRule]}>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.rowName}>{item.memberName}</Text>
                    <Text style={styles.rowDate}>{dateTime(item.requestedAt)}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.rowValue}>{money(item.value)}</Text>
                    <View style={[styles.badge, { backgroundColor: `${tone}18` }]}><Text style={[styles.badgeText, { color: tone }]}>{CREDIT_STATUS_LABEL[item.status]}</Text></View>
                  </View>
                  <Feather color={colors.inkFaint} name="chevron-right" size={16} />
                </Pressable>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type Detail = {
  member?: CreditMemberSnapshot;
  eligibility?: CreditEligibility;
  credits: CreditRequest[];
  risk?: RiskAssessment;
  movements: MovementsResponse;
};

function CreditDetail({
  item,
  onBack,
  onChanged,
  onOpenStatement,
}: {
  item: CreditRequest;
  onBack: () => void;
  onChanged: (item: CreditRequest) => void;
  onOpenStatement: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [note, setNote] = useState(item.adminNote);
  const [busy, setBusy] = useState(false);
  // Documentos só são baixados quando o admin pede (as imagens são pesadas).
  const [docs, setDocs] = useState<MemberDocument[] | null>(null);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState("");
  const [viewing, setViewing] = useState<MemberDocument | null>(null);

  async function loadDocuments() {
    setDocsLoading(true);
    setDocsError("");
    try {
      setDocs(await fetchDocuments({ memberId: item.memberId, images: true }));
    } catch (err) {
      setDocsError(err instanceof Error ? err.message : "Não foi possível carregar os documentos.");
    } finally {
      setDocsLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetchCredits({ memberId: item.memberId }), fetchMovements({ memberId: item.memberId })])
      .then(([credits, movements]) => {
        if (active) setDetail({ member: credits.member, eligibility: credits.eligibility, credits: credits.items, risk: credits.risk, movements });
      })
      .catch((err) => {
        if (active) setDetailError(err instanceof Error ? err.message : "Não foi possível carregar o histórico.");
      });
    return () => {
      active = false;
    };
  }, [item.memberId]);

  async function act(action: CreditAction) {
    if (action === "recusar" && !note.trim()) {
      Alert.alert("Informe o motivo", "Escreva o motivo da recusa: o associado vai ver essa mensagem.");
      return;
    }
    setBusy(true);
    try {
      onChanged(await decideCredit(item.id, action, note));
      if (action !== "aprovar") onBack();
    } catch (err) {
      Alert.alert("Não foi possível concluir", err instanceof Error ? err.message : "Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  const confirm = (title: string, message: string, action: CreditAction, destructive = false) =>
    Alert.alert(title, message, [
      { text: "Cancelar", style: "cancel" },
      { text: "Confirmar", style: destructive ? "destructive" : "default", onPress: () => void act(action) },
    ]);

  const member = detail?.member;
  const days = detail?.eligibility?.daysSinceActivation ?? null;
  const inGrace = days === null || days < CREDIT_GRACE_DAYS;
  const previous = (detail?.credits ?? []).filter((entry) => entry.id !== item.id);
  const tone = toneFor(item.status);
  const canApprove = item.status === "solicitado";
  const canRelease = item.status === "aprovado";
  const canRefuse = item.status === "solicitado" || item.status === "aprovado";

  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
      <StatusBar style="dark" />
      <ScreenAtmosphere />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.back}><Feather color={colors.green800} name="arrow-left" size={19} /></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>PEDIDO DE CRÉDITO</Text>
          <Text numberOfLines={1} style={styles.title}>{item.memberName}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>VALOR SOLICITADO</Text>
          <Text style={styles.heroValue}>{money(item.value)}</Text>
          <View style={styles.heroRule} />
          <View style={styles.heroFooter}>
            <Text style={[styles.heroStatus, { color: tone === colors.amber600 ? "#F3C98B" : "#fff" }]}>{CREDIT_STATUS_LABEL[item.status].toUpperCase()}</Text>
            <Text style={styles.heroDate}>{dateTime(item.requestedAt)}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Pedido</Text>
        <View style={styles.card}>
          <Info label="Chave PIX" value={item.pixKey || "—"} />
          <Info label="Motivo informado" value={item.reason || "Não informado"} last />
        </View>
        {item.decidedAt ? (
          <Text style={styles.decided}>Última decisão em {dateTime(item.decidedAt)}{item.decidedByName ? ` por ${item.decidedByName}` : ""}{item.adminNote ? ` — “${item.adminNote}”` : ""}</Text>
        ) : null}

        {detail?.risk ? (
          <>
            <Text style={styles.sectionTitle}>Verificação do cadastro</Text>
            <View style={styles.warn}>
              <Feather color={detail.risk.level === "alto" ? colors.danger : detail.risk.level === "medio" ? colors.amber600 : colors.green700} name={detail.risk.level === "baixo" ? "check-circle" : "alert-triangle"} size={15} />
              <View style={{ flex: 1 }}>
                <Text style={styles.warnText}>
                  {detail.risk.level === "alto" ? "Risco alto" : detail.risk.level === "medio" ? "Atenção" : "Risco baixo"}
                  {detail.risk.cityDistanceKm !== null ? ` · ${detail.risk.cityDistanceKm} km do centro da cidade informada` : ""}
                </Text>
                {detail.risk.flags.length === 0 ? (
                  <Text style={styles.warnText}>Nenhum sinal de alerta nas verificações automáticas.</Text>
                ) : (
                  detail.risk.flags.map((flag) => <Text key={`${flag.code}-${flag.message}`} style={styles.warnText}>• {flag.message}</Text>)
                )}
              </View>
            </View>
          </>
        ) : null}

        <Text style={styles.sectionTitle}>Localização do associado</Text>
        {item.location ?? member?.location ? (
          <>
            <LocationMap height={200} location={(item.location ?? member?.location)!} />
            <Text style={styles.decided}>
              {item.location ? "Capturada no momento do pedido" : "Salva no cadastro"}
              {(item.location ?? member?.location)?.capturedAt ? ` · ${dateTime((item.location ?? member?.location)!.capturedAt)}` : ""}
              {member?.cidade ? ` · Endereço cadastrado: ${member.cidade}/${member.estado}` : ""}
            </Text>
          </>
        ) : (
          <Text style={styles.decided}>Este associado não informou a localização.</Text>
        )}

        <Text style={styles.sectionTitle}>Documentos do associado</Text>
        {docs === null ? (
          <Pressable accessibilityRole="button" disabled={docsLoading} onPress={() => void loadDocuments()} style={styles.linkButton}>
            {docsLoading ? <ActivityIndicator color={colors.green700} size="small" /> : <Feather color={colors.green700} name="file-text" size={15} />}
            <Text style={styles.linkButtonText}>{docsLoading ? "Carregando documentos..." : "Ver documentos enviados"}</Text>
          </Pressable>
        ) : (
          <View style={styles.docGrid}>
            {DOCUMENT_TYPES.map((type) => {
              const doc = docs.find((entry) => entry.type === type.id);
              return doc?.dataUrl ? (
                <Pressable accessibilityLabel={`Ampliar ${type.label}`} accessibilityRole="imagebutton" key={type.id} onPress={() => setViewing(doc)} style={styles.docTile}>
                  <Image source={{ uri: doc.dataUrl }} style={styles.docThumb} />
                  <Text numberOfLines={1} style={styles.docName}>{type.label}</Text>
                  <Text style={styles.rowDate}>{new Date(doc.uploadedAt).toLocaleDateString("pt-BR")} · ampliar</Text>
                </Pressable>
              ) : (
                <View key={type.id} style={[styles.docTile, styles.docEmpty]}>
                  <Feather color={colors.inkFaint} name="file-text" size={20} />
                  <Text numberOfLines={1} style={styles.docName}>{type.label}</Text>
                  <Text style={styles.rowDate}>Não enviado</Text>
                </View>
              );
            })}
          </View>
        )}
        {docsError ? <Text style={[styles.errorText, { marginTop: 10 }]}>{docsError}</Text> : null}

        <Text style={styles.sectionTitle}>Perfil do associado</Text>
        {detailError ? (
          <Text style={styles.errorText}>{detailError}</Text>
        ) : !detail ? (
          <View style={styles.card}><ActivityIndicator color={colors.green700} /></View>
        ) : (
          <>
            {inGrace ? (
              <View style={styles.warn}>
                <Feather color={colors.amber600} name="alert-triangle" size={15} />
                <Text style={styles.warnText}>Dentro da carência de {CREDIT_GRACE_DAYS} dias ({days === null ? "sem ativação" : `${days} dias desde a ativação`}).</Text>
              </View>
            ) : null}
            <View style={styles.card}>
              <Info label="Status" value={member?.status ? member.status.charAt(0).toUpperCase() + member.status.slice(1) : "—"} />
              <Info label="Dias desde a ativação" value={days === null ? "Nunca ativou" : `${days} dias`} />
              <Info label="Cadastro em" value={member?.createdAt ? new Date(member.createdAt).toLocaleDateString("pt-BR") : "—"} />
              <Info label="Ativação vence em" value={dateTime(member?.activeUntil ?? "")} />
              <Info label="Saldo disponível" value={money((member?.saldoDisponivel ?? 0) + (member?.saldoBonus ?? 0))} />
              <Info label="Depósitos feitos" value={String(member?.depositosCount ?? 0)} />
              <Info label="CPF" value={member?.cpf || item.memberCpf || "—"} />
              <Info label="Contato" value={[member?.telefone, member?.email].filter(Boolean).join(" · ") || "—"} last />
            </View>
            {member?.notasAdmin ? <Text style={styles.decided}>Notas do admin: {member.notasAdmin}</Text> : null}

            <Text style={styles.sectionTitle}>Créditos anteriores</Text>
            <View style={styles.card}>
              {previous.length === 0 ? (
                <Text style={styles.emptyText}>Primeiro pedido de crédito deste associado.</Text>
              ) : (
                previous.map((entry, index) => (
                  <View key={entry.id} style={[styles.prevRow, index > 0 && styles.rowRule]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.prevValue}>{money(entry.value)}</Text>
                      <Text style={styles.rowDate}>{dateTime(entry.requestedAt)}{entry.status === "recusado" && entry.adminNote ? ` · ${entry.adminNote}` : ""}</Text>
                    </View>
                    <Text style={[styles.badgeText, { color: toneFor(entry.status) }]}>{CREDIT_STATUS_LABEL[entry.status]}</Text>
                  </View>
                ))
              )}
            </View>

            <Text style={styles.sectionTitle}>Movimentações recentes</Text>
            <View style={styles.miniGrid}>
              <Mini label="Depositado" value={money(detail.movements.summary.entradas)} />
              <Mini label="Sacado" value={money(detail.movements.summary.saques)} />
              <Mini label="Bônus" value={money(detail.movements.summary.bonus)} />
            </View>
            <View style={styles.card}>
              {detail.movements.items.length === 0 ? (
                <Text style={styles.emptyText}>Sem movimentações registradas.</Text>
              ) : (
                detail.movements.items.slice(0, 6).map((entry, index) => (
                  <View key={entry.id} style={[styles.prevRow, index > 0 && styles.rowRule]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.prevTitle}>{entry.title}</Text>
                      <Text style={styles.rowDate}>{dateTime(entry.date)} · {entry.statusLabel}</Text>
                    </View>
                    <Text style={[styles.prevValue, { color: entry.direction === "saida" ? colors.ink : colors.green700 }]}>{entry.direction === "saida" ? "−" : "+"} {money(entry.amount)}</Text>
                  </View>
                ))
              )}
            </View>
            <Pressable accessibilityRole="button" onPress={onOpenStatement} style={styles.linkButton}>
              <Feather color={colors.green700} name="list" size={15} />
              <Text style={styles.linkButtonText}>Ver extrato completo do associado</Text>
            </Pressable>
          </>
        )}

        {canApprove || canRelease || canRefuse ? (
          <>
            <Text style={styles.sectionTitle}>Decisão</Text>
            <TextInput multiline onChangeText={setNote} placeholder={canRefuse ? "Mensagem ao associado (obrigatória ao recusar)..." : "Observação..."} placeholderTextColor={colors.inkFaint} style={styles.noteInput} value={note} />
            <View style={styles.actions}>
              {canApprove ? (
                <Pressable disabled={busy} onPress={() => confirm("Aprovar pedido?", `Aprovar ${money(item.value)} para ${item.memberName}? O saldo do associado não é alterado; depois envie o PIX e marque como liberado.`, "aprovar")} style={styles.primary}>
                  <Feather color={colors.white} name="check" size={16} /><Text style={styles.primaryText}>Aprovar {money(item.value)}</Text>
                </Pressable>
              ) : null}
              {canRelease ? (
                <Pressable disabled={busy} onPress={() => confirm("PIX enviado?", `Confirme que o PIX de ${money(item.value)} foi enviado para ${item.pixKey}.`, "liberar")} style={styles.primary}>
                  <Feather color={colors.white} name="send" size={16} /><Text style={styles.primaryText}>Confirmar PIX enviado</Text>
                </Pressable>
              ) : null}
              {canRefuse ? (
                <Pressable disabled={busy} onPress={() => confirm("Recusar pedido?", "O associado verá o motivo informado.", "recusar", true)} style={styles.danger}>
                  <Feather color={colors.danger} name="x-circle" size={16} /><Text style={styles.dangerText}>Recusar pedido</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        ) : null}
      </ScrollView>

      <Modal animationType="fade" onRequestClose={() => setViewing(null)} transparent visible={Boolean(viewing)}>
        <View style={styles.viewer}>
          <View style={styles.viewerBar}>
            <Text numberOfLines={1} style={styles.viewerTitle}>{viewing?.label} · {item.memberName}</Text>
            <Pressable accessibilityLabel="Fechar documento" accessibilityRole="button" onPress={() => setViewing(null)} style={styles.viewerClose}>
              <Feather color={colors.white} name="x" size={20} />
            </Pressable>
          </View>
          {viewing?.dataUrl ? <Image resizeMode="contain" source={{ uri: viewing.dataUrl }} style={styles.viewerImage} /> : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Summary({ label, value, color }: { label: string; value: string; color: string }) {
  return <View style={styles.summaryCard}><Text style={styles.summaryLabel}>{label}</Text><Text style={[styles.summaryValue, { color }]}>{value}</Text></View>;
}

function Mini({ label, value }: { label: string; value: string }) {
  return <View style={styles.mini}><Text style={styles.miniLabel}>{label}</Text><Text style={styles.miniValue}>{value}</Text></View>;
}

function Info({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return <View style={[styles.info, !last && styles.rowRule]}><Text style={styles.infoLabel}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 },
  header: { alignItems: "center", flexDirection: "row", gap: 13, padding: 20 },
  back: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 12, borderWidth: 1, height: 40, justifyContent: "center", width: 40, ...shadow },
  eyebrow: { color: colors.green600, fontFamily: fonts.bold, fontSize: 8, letterSpacing: 1.3 },
  title: { color: colors.ink, fontFamily: fonts.extraBold, fontSize: 22, letterSpacing: -0.7, marginTop: 1 },
  content: { padding: 20, paddingBottom: 50, paddingTop: 3 },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  summaryCard: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 16, borderWidth: 1, flexBasis: "47%", flexGrow: 1, padding: 13, ...shadow },
  summaryLabel: { color: colors.inkSoft, fontFamily: fonts.semibold, fontSize: 9.5 },
  summaryValue: { fontFamily: fonts.extraBold, fontSize: 18, marginTop: 5 },
  searchBox: { alignItems: "center", backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 14, borderWidth: 1, flexDirection: "row", gap: 9, marginTop: 14, paddingHorizontal: 13 },
  searchInput: { color: colors.ink, flex: 1, fontFamily: fonts.regular, fontSize: 11, paddingVertical: 11 },
  filters: { gap: 8, marginBottom: 12, marginTop: 14 },
  filter: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 12, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 8 },
  filterActive: { backgroundColor: colors.green700, borderColor: colors.green700 },
  filterText: { color: colors.inkSoft, fontFamily: fonts.bold, fontSize: 9.5 },
  filterTextActive: { color: colors.white },
  card: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 20, borderWidth: 1, overflow: "hidden", paddingHorizontal: 15, ...shadow },
  row: { alignItems: "center", flexDirection: "row", gap: 11, paddingVertical: 14 },
  rowRule: { borderTopColor: colors.line, borderTopWidth: 1 },
  rowName: { color: colors.ink, fontFamily: fonts.bold, fontSize: 11.5 },
  rowDate: { color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 8.5, marginTop: 2 },
  rowValue: { color: colors.green800, fontFamily: fonts.extraBold, fontSize: 12.5 },
  badge: { borderRadius: 9, marginTop: 4, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontFamily: fonts.bold, fontSize: 8.5 },
  empty: { alignItems: "center", gap: 7, padding: 28 },
  emptyTitle: { color: colors.ink, fontFamily: fonts.bold, fontSize: 12 },
  emptyText: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 10, paddingVertical: 13 },
  retry: { backgroundColor: colors.green700, borderRadius: 11, marginTop: 6, paddingHorizontal: 14, paddingVertical: 9 },
  retryText: { color: colors.white, fontFamily: fonts.bold, fontSize: 10 },
  hero: { backgroundColor: colors.green950, borderRadius: 22, padding: 20, ...shadow },
  heroLabel: { color: "rgba(255,255,255,.45)", fontFamily: fonts.bold, fontSize: 8, letterSpacing: 1.2 },
  heroValue: { color: colors.white, fontFamily: fonts.extraBold, fontSize: 30, marginTop: 5 },
  heroRule: { backgroundColor: "rgba(255,255,255,.1)", height: 1, marginVertical: 15 },
  heroFooter: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  heroStatus: { fontFamily: fonts.extraBold, fontSize: 10, letterSpacing: 0.6 },
  heroDate: { color: "rgba(255,255,255,.55)", fontFamily: fonts.regular, fontSize: 9 },
  sectionTitle: { color: colors.ink, fontFamily: fonts.bold, fontSize: 13, marginBottom: 10, marginTop: 22 },
  info: { paddingVertical: 11 },
  infoLabel: { color: colors.inkFaint, fontFamily: fonts.bold, fontSize: 7.5, textTransform: "uppercase" },
  infoValue: { color: colors.ink, fontFamily: fonts.semibold, fontSize: 10.5, marginTop: 3 },
  decided: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 9.5, lineHeight: 14, marginTop: 10 },
  errorText: { backgroundColor: colors.brick100, borderRadius: 11, color: colors.brick500, fontFamily: fonts.medium, fontSize: 10, overflow: "hidden", padding: 11 },
  warn: { alignItems: "center", backgroundColor: colors.amber100, borderRadius: 13, flexDirection: "row", gap: 9, marginBottom: 10, padding: 12 },
  warnText: { color: colors.ink, flex: 1, fontFamily: fonts.medium, fontSize: 9.5, lineHeight: 14 },
  prevRow: { alignItems: "center", flexDirection: "row", gap: 10, paddingVertical: 11 },
  prevValue: { color: colors.ink, fontFamily: fonts.bold, fontSize: 11 },
  prevTitle: { color: colors.ink, fontFamily: fonts.semibold, fontSize: 10.5 },
  miniGrid: { flexDirection: "row", gap: 8, marginBottom: 10 },
  mini: { backgroundColor: colors.green50, borderRadius: 12, flex: 1, padding: 10 },
  miniLabel: { color: colors.inkFaint, fontFamily: fonts.bold, fontSize: 7.5, textTransform: "uppercase" },
  miniValue: { color: colors.green800, fontFamily: fonts.extraBold, fontSize: 11, marginTop: 3 },
  linkButton: { alignItems: "center", backgroundColor: colors.green50, borderColor: colors.green100, borderRadius: 14, borderWidth: 1, flexDirection: "row", gap: 8, justifyContent: "center", marginTop: 12, padding: 13 },
  linkButtonText: { color: colors.green700, fontFamily: fonts.bold, fontSize: 10.5 },
  noteInput: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 16, borderWidth: 1, color: colors.ink, fontFamily: fonts.regular, fontSize: 10.5, minHeight: 90, padding: 14, textAlignVertical: "top" },
  actions: { gap: 9, marginTop: 14 },
  primary: { alignItems: "center", backgroundColor: colors.green700, borderRadius: 14, flexDirection: "row", gap: 7, justifyContent: "center", minHeight: 50 },
  primaryText: { color: colors.white, fontFamily: fonts.bold, fontSize: 10.5 },
  danger: { alignItems: "center", backgroundColor: colors.brick100, borderRadius: 14, flexDirection: "row", gap: 7, justifyContent: "center", minHeight: 48 },
  dangerText: { color: colors.danger, fontFamily: fonts.bold, fontSize: 10.5 },
  docGrid: { flexDirection: "row", gap: 8 },
  docTile: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 14, borderWidth: 1, flex: 1, overflow: "hidden", paddingBottom: 9 },
  docEmpty: { alignItems: "center", borderStyle: "dashed", gap: 4, justifyContent: "center", minHeight: 130, paddingHorizontal: 6 },
  docThumb: { height: 96, width: "100%" },
  docName: { color: colors.ink, fontFamily: fonts.bold, fontSize: 9.5, marginTop: 7, paddingHorizontal: 8 },
  viewer: { backgroundColor: "rgba(0,0,0,.95)", flex: 1, paddingTop: 48 },
  viewerBar: { alignItems: "center", flexDirection: "row", gap: 10, paddingHorizontal: 18, paddingVertical: 10 },
  viewerTitle: { color: colors.white, flex: 1, fontFamily: fonts.bold, fontSize: 12 },
  viewerClose: { alignItems: "center", height: 40, justifyContent: "center", width: 40 },
  viewerImage: { flex: 1, width: "100%" },
});
