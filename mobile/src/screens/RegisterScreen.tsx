import { Feather } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChoiceRow } from "../features/intake/ChoiceRow";
import {
  birthDateToIso,
  formatBirthDate,
  formatCep,
  formatCpf,
  formatPhone,
  formatPlaca,
  isValidCpf,
} from "../features/intake/format";
import { INTAKE_PHASES, OPTIONAL_PHASES, PHASE_COPY, VEHICLE_TYPES, type IntakePhase } from "../features/intake/types";
import { clearRegisterDraft, loadRegisterDraft, saveRegisterDraft } from "../features/intake/draft";
import { Button, Field } from "../components/UI";
import { DocumentSlots } from "../components/DocumentSlots";
import { LocationPicker } from "../components/LocationPicker";
import { sanitizeFullName, validateFullName } from "../lib/full-name";
import type { MemberLocation } from "../lib/location";
import { DOCUMENT_LABEL, pickDocumentImage, uploadDocument, type DocumentType } from "../lib/documents";
import { register } from "../lib/members";
import { colors, fonts, shadow } from "../theme";
import type { RootStackParamList } from "../types";

type Props = NativeStackScreenProps<RootStackParamList, "Register">;

const initial = {
  nome: "",
  dataNascimento: "",
  cpf: "",
  telefone: "",
  endereco: "",
  cidade: "",
  estado: "",
  cep: "",
  tipoVeiculo: "",
  modelo: "",
  placa: "",
  carroProprio: "" as "" | "sim" | "nao",
  locadora: "",
  chavePix: "",
  codigoIndicacao: "",
  email: "",
  password: "",
  confirmPassword: "",
};

export function RegisterScreen({ navigation }: Props) {
  const [phase, setPhase] = useState<IntakePhase>("intro");
  const [form, setForm] = useState(initial);
  const [accepted, setAccepted] = useState(false);
  const [location, setLocation] = useState<MemberLocation | null>(null);
  const [loading, setLoading] = useState(false);
  const [nameWarning, setNameWarning] = useState("");
  const [draftReady, setDraftReady] = useState(false);
  // Fotos dos documentos ficam só na memória (são pesadas demais para o rascunho).
  const [docs, setDocs] = useState<Partial<Record<DocumentType, string>>>({});
  const [docBusy, setDocBusy] = useState<DocumentType | null>(null);
  const set = (key: keyof typeof initial) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    let active = true;
    void loadRegisterDraft().then((draft) => {
      if (!active || !draft) {
        if (active) setDraftReady(true);
        return;
      }
      setPhase(draft.phase);
      setForm(draft.form);
      setAccepted(draft.accepted);
      setLocation(draft.location ?? null);
      setDraftReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    void saveRegisterDraft({ phase, form, accepted, location });
  }, [accepted, draftReady, form, location, phase]);

  useFocusEffect(
    useCallback(() => {
      void loadRegisterDraft().then((draft) => {
        if (!draft) return;
        setPhase(draft.phase);
        setForm(draft.form);
        setAccepted(draft.accepted);
        setLocation(draft.location ?? null);
        setDraftReady(true);
      });
    }, []),
  );

  function openTerms() {
    void saveRegisterDraft({ phase, form, accepted, location });
    navigation.push("PrivacyPolicy", { origin: "register" });
  }

  const copy = PHASE_COPY[phase];
  const optionalIndex = OPTIONAL_PHASES.indexOf(phase);
  const showSkipAll = phase !== "account";
  const showSkipPhase = OPTIONAL_PHASES.includes(phase);

  const missingAccount = useMemo(() => {
    const gaps: string[] = [];
    if (!form.cpf.replace(/\D/g, "")) gaps.push("CPF");
    if (!form.telefone.trim()) gaps.push("telefone");
    if (!form.email.trim()) gaps.push("e-mail");
    if (!form.password) gaps.push("senha");
    return gaps;
  }, [form.cpf, form.email, form.nome, form.password, form.telefone]);

  async function pickDocument(type: DocumentType, source: "camera" | "library") {
    setDocBusy(type);
    try {
      const dataUrl = await pickDocumentImage(source);
      if (dataUrl) setDocs((current) => ({ ...current, [type]: dataUrl }));
    } catch (error) {
      Alert.alert("Documento", error instanceof Error ? error.message : "Não foi possível anexar o documento.");
    } finally {
      setDocBusy(null);
    }
  }

  function removeDocument(type: DocumentType) {
    setDocs((current) => {
      const next = { ...current };
      delete next[type];
      return next;
    });
  }

  function goTo(next: IntakePhase) {
    setPhase(next);
  }

  function goBack() {
    const index = INTAKE_PHASES.indexOf(phase);
    if (index > 0) {
      goTo(INTAKE_PHASES[index - 1]);
      return;
    }
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate("Welcome");
  }

  function skipAll() {
    goTo("account");
  }

  function skipPhase() {
    const index = INTAKE_PHASES.indexOf(phase);
    goTo(INTAKE_PHASES[Math.min(INTAKE_PHASES.length - 1, index + 1)]);
  }

  function continuePhase() {
    if (phase === "intro") {
      goTo("you");
      return;
    }
    if (phase === "you" && form.nome.trim() && validateFullName(form.nome)) {
      Alert.alert("Nome completo", validateFullName(form.nome));
      return;
    }
    if (phase === "you" && form.cpf && !isValidCpf(form.cpf)) {
      Alert.alert("CPF inválido", "Confira os números e tente de novo.");
      return;
    }
    skipPhase();
  }

  async function submit() {
    const nameError = validateFullName(form.nome);
    if (nameError) {
      Alert.alert("Nome completo", nameError);
      return;
    }
    if (!location) {
      Alert.alert("Localização obrigatória", "Compartilhe sua localização para criar a conta.");
      return;
    }
    if (missingAccount.length) {
      Alert.alert(
        "Complete o acesso",
        `Para criar a conta, ainda falta: ${missingAccount.join(", ")}.`,
      );
      return;
    }
    if (form.password.length < 6) {
      Alert.alert("Senha curta", "Use no mínimo 6 caracteres.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      Alert.alert("Senhas diferentes", "A confirmação precisa ser igual à senha.");
      return;
    }
    if (form.cpf && !isValidCpf(form.cpf)) {
      Alert.alert("CPF inválido", "Confira os números e tente de novo.");
      return;
    }
    if (!accepted) {
      Alert.alert("Termos", "Para continuar, aceite os termos de uso e a política de privacidade.");
      return;
    }

    setLoading(true);
    const result = await register({
      nome: form.nome.trim(),
      location,
      email: form.email,
      password: form.password,
      cpf: form.cpf,
      telefone: form.telefone,
      dataNascimento: birthDateToIso(form.dataNascimento),
      endereco: form.endereco,
      cidade: form.cidade,
      estado: form.estado,
      cep: form.cep,
      tipoVeiculo: form.tipoVeiculo,
      modelo: form.modelo,
      placa: form.placa,
      carroProprio: form.carroProprio,
      locadora: form.carroProprio === "nao" ? form.locadora : "",
      chavePix: form.chavePix,
      codigoIndicacao: form.codigoIndicacao,
    });
    if (!result.ok) {
      setLoading(false);
      Alert.alert("Não foi possível cadastrar", result.error);
      return;
    }

    // Conta criada: envia os documentos anexados. Falha aqui não desfaz o cadastro.
    const failedDocs: string[] = [];
    for (const [type, dataUrl] of Object.entries(docs) as [DocumentType, string][]) {
      try {
        await uploadDocument(type, dataUrl);
      } catch {
        failedDocs.push(DOCUMENT_LABEL[type]);
      }
    }
    setLoading(false);

    if (failedDocs.length) {
      Alert.alert(
        "Conta criada",
        `Não conseguimos enviar: ${failedDocs.join(", ")}. Você pode anexar de novo na tela de Crédito.`,
      );
    }
    if ("warning" in result) {
      Alert.alert("Conta criada", `${result.warning} Você poderá tentar novamente na área de Benefícios.`);
    }
    await clearRegisterDraft();
  }

  if (!draftReady) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loading}>
          <Text style={styles.loadingText}>Carregando cadastro…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={styles.top}>
          <Pressable accessibilityLabel="Voltar" onPress={goBack} style={styles.back}>
            <Feather color={colors.green800} name="arrow-left" size={21} />
          </Pressable>
          {phase !== "intro" ? (
            <View style={styles.progressTrack}>
              {OPTIONAL_PHASES.map((item, index) => (
                <View
                  key={item}
                  style={[
                    styles.progressBar,
                    (optionalIndex > index || phase === "account") && styles.progressDone,
                    optionalIndex === index && styles.progressActive,
                  ]}
                />
              ))}
            </View>
          ) : (
            <Text style={styles.stepLabel}>CADASTRO DIGITAL</Text>
          )}
          {showSkipAll ? (
            <Pressable accessibilityLabel="Pular tudo" hitSlop={8} onPress={skipAll}>
              <Text style={styles.skipAll}>Pular tudo</Text>
            </Pressable>
          ) : (
            <View style={styles.skipPlaceholder} />
          )}
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.intro}>
            <View style={styles.iconWrap}>
              <Feather color={colors.green700} name={copy.icon} size={18} />
            </View>
            <Text style={styles.eyebrow}>{copy.eyebrow.toUpperCase()}</Text>
            <Text style={styles.title}>{copy.title}</Text>
            <Text style={styles.subtitle}>{copy.subtitle}</Text>
          </View>

          {phase === "intro" ? (
            <View style={styles.preview}>
              {[
                { icon: "user" as const, label: "Você", detail: "Nome, idade e contato" },
                { icon: "map-pin" as const, label: "Cidade", detail: "Endereço da rotina" },
                { icon: "truck" as const, label: "Veículo", detail: "Tipo, placa e propriedade" },
                { icon: "zap" as const, label: "PIX", detail: "Chave da reserva" },
              ].map((item) => (
                <View key={item.label} style={styles.previewRow}>
                  <View style={styles.previewIcon}>
                    <Feather color={colors.green700} name={item.icon} size={16} />
                  </View>
                  <View>
                    <Text style={styles.previewLabel}>{item.label}</Text>
                    <Text style={styles.previewDetail}>{item.detail}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {phase === "you" ? (
            <View style={styles.form}>
              <Field autoCapitalize="words" icon="user" label="Nome completo" onChangeText={(value) => {
                const clean = sanitizeFullName(value);
                set("nome")(clean);
                if (!clean) setNameWarning("");
                else if (/[^\p{L}\s'’`´-]/u.test(value)) setNameWarning(value.includes("@") ? "Aqui vai o seu nome completo, não o e-mail. O e-mail é informado na etapa da conta." : "O nome só aceita letras. Números e símbolos foram removidos.");
              }} placeholder="Nome e sobrenome, como no documento" value={form.nome} />
              <Text style={[styles.hintText, nameWarning ? styles.hintWarn : null]}>{nameWarning || "Só letras. Não digite e-mail, números ou símbolos aqui."}</Text>
              <Field icon="calendar" keyboardType="numeric" label="Data de nascimento" onChangeText={(value) => set("dataNascimento")(formatBirthDate(value))} placeholder="DD/MM/AAAA" value={form.dataNascimento} />
              <Field icon="file-text" keyboardType="numeric" label="CPF" onChangeText={(value) => set("cpf")(formatCpf(value))} placeholder="000.000.000-00" value={form.cpf} />
              <Field icon="phone" keyboardType="phone-pad" label="Telefone / WhatsApp" onChangeText={(value) => set("telefone")(formatPhone(value))} placeholder="(11) 90000-0000" value={form.telefone} />
            </View>
          ) : null}

          {phase === "home" ? (
            <View style={styles.form}>
              <Field autoCapitalize="words" icon="home" label="Endereço" onChangeText={set("endereco")} placeholder="Rua, número, bairro" value={form.endereco} />
              <Field autoCapitalize="words" icon="navigation" label="Cidade" onChangeText={set("cidade")} value={form.cidade} />
              <View style={styles.columns}>
                <View style={{ flex: 1 }}>
                  <Field autoCapitalize="characters" label="UF" onChangeText={(value) => set("estado")(value.replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase())} placeholder="SP" value={form.estado} />
                </View>
                <View style={{ flex: 1.6 }}>
                  <Field icon="hash" keyboardType="numeric" label="CEP" onChangeText={(value) => set("cep")(formatCep(value))} placeholder="00000-000" value={form.cep} />
                </View>
              </View>
              <Text style={styles.fieldLabel}>Sua localização (obrigatória)</Text>
              <Text style={styles.hintText}>Usamos para a equipe validar seu cadastro e seus pedidos de crédito. Permita o acesso quando o celular pedir.</Text>
              <LocationPicker onChange={setLocation} value={location} />
            </View>
          ) : null}

          {phase === "vehicle" ? (
            <View style={styles.form}>
              <Text style={styles.fieldLabel}>Tipo de veículo</Text>
              <ChoiceRow
                onChange={set("tipoVeiculo")}
                options={VEHICLE_TYPES}
                value={form.tipoVeiculo}
              />
              <Field autoCapitalize="words" icon="tag" label="Modelo / marca" onChangeText={set("modelo")} placeholder="Ex.: Chevrolet Onix" value={form.modelo} />
              <Text style={styles.fieldLabel}>O veículo é próprio?</Text>
              <ChoiceRow
                onChange={(value) => set("carroProprio")(value as "sim" | "nao")}
                options={[
                  { value: "sim", label: "Sim, próprio" },
                  { value: "nao", label: "Alugado" },
                ]}
                value={form.carroProprio}
              />
              {form.carroProprio === "nao" ? (
                <Field autoCapitalize="words" icon="briefcase" label="Locadora" onChangeText={set("locadora")} placeholder="Nome da locadora" value={form.locadora} />
              ) : null}
              <Field autoCapitalize="characters" icon="hash" label="Placa" onChangeText={(value) => set("placa")(formatPlaca(value))} placeholder="ABC1D23" value={form.placa} />
            </View>
          ) : null}

          {phase === "pix" ? (
            <View style={styles.form}>
              <Field icon="zap" label="Chave PIX" onChangeText={set("chavePix")} placeholder="CPF, e-mail, telefone ou aleatória" value={form.chavePix} />
              <Field autoCapitalize="characters" icon="gift" label="Código de indicação (opcional)" onChangeText={(value) => set("codigoIndicacao")(value.toUpperCase())} value={form.codigoIndicacao} />
            </View>
          ) : null}

          {phase === "documents" ? (
            <View style={styles.form}>
              <DocumentSlots
                busyType={docBusy}
                disabled={docBusy !== null}
                onPick={(type, source) => void pickDocument(type, source)}
                onRemove={removeDocument}
                slots={Object.fromEntries(Object.entries(docs).map(([type, previewUrl]) => [type, { previewUrl }]))}
              />
            </View>
          ) : null}

          {phase === "account" ? (
            <View style={styles.form}>
              {validateFullName(form.nome) ? (
                <Field autoCapitalize="words" icon="user" label="Nome completo" onChangeText={(value) => set("nome")(sanitizeFullName(value))} placeholder="Nome e sobrenome, como no documento" value={form.nome} />
              ) : null}
              {!location ? (
                <>
                  <Text style={styles.fieldLabel}>Sua localização (obrigatória)</Text>
                  <LocationPicker onChange={setLocation} value={location} />
                </>
              ) : null}
              {!form.cpf.replace(/\D/g, "") ? (
                <Field icon="file-text" keyboardType="numeric" label="CPF" onChangeText={(value) => set("cpf")(formatCpf(value))} placeholder="000.000.000-00" value={form.cpf} />
              ) : null}
              {!form.telefone.trim() ? (
                <Field icon="phone" keyboardType="phone-pad" label="Telefone / WhatsApp" onChangeText={(value) => set("telefone")(formatPhone(value))} value={form.telefone} />
              ) : null}
              <Field icon="mail" keyboardType="email-address" label="E-mail" onChangeText={set("email")} placeholder="voce@email.com" value={form.email} />
              <Field icon="lock" label="Crie uma senha" onChangeText={set("password")} placeholder="Mínimo de 6 caracteres" secureTextEntry value={form.password} />
              <Field icon="lock" label="Confirme a senha" onChangeText={set("confirmPassword")} secureTextEntry value={form.confirmPassword} />
              <View style={styles.termsRow}>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: accepted }} onPress={() => setAccepted((current) => !current)}>
                  <View style={[styles.checkbox, accepted && styles.checkboxOn]}>
                    {accepted ? <Feather color={colors.white} name="check" size={14} /> : null}
                  </View>
                </Pressable>
                <Text style={styles.termsText}>
                  Li e aceito os{" "}
                  <Text onPress={openTerms} style={styles.termsLink}>
                    termos de uso e a política de privacidade
                  </Text>
                  {" "}da ECOMOPAR.
                </Text>
              </View>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          {phase === "intro" ? (
            <>
              <Button icon="arrow-right" label="Começar cadastro" onPress={() => goTo("you")} />
              <Button label="Pular etapas · ir direto para a conta" onPress={skipAll} variant="ghost" />
            </>
          ) : phase === "account" ? (
            <Button icon="check" label="Criar minha conta" loading={loading} onPress={() => void submit()} />
          ) : (
            <View style={styles.footerRow}>
              {showSkipPhase ? (
                <View style={styles.skipWrap}>
                  <Button fullWidth label="Pular" onPress={skipPhase} size="lg" variant="outline" />
                </View>
              ) : null}
              <View style={styles.continueWrap}>
                <Button fullWidth icon="arrow-right" label="Continuar" onPress={continuePhase} />
              </View>
            </View>
          )}
          {phase === "account" ? (
            <Text style={styles.legal}>Cadastro analisado em até 48 horas úteis. Ativação via PIX de R$ 7 por dia.</Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 },
  top: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  back: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: 13,
    borderWidth: 1,
    height: 44,
    justifyContent: "center",
    width: 44,
    ...shadow,
  },
  stepLabel: {
    color: colors.green600,
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 1.6,
  },
  progressTrack: { flex: 1, flexDirection: "row", gap: 6 },
  progressBar: { backgroundColor: colors.line, borderRadius: 99, flex: 1, height: 4 },
  progressDone: { backgroundColor: colors.green400 },
  progressActive: { backgroundColor: colors.green600 },
  skipAll: { color: colors.inkSoft, fontFamily: fonts.semibold, fontSize: 13 },
  skipPlaceholder: { width: 72 },
  content: { paddingHorizontal: 24, paddingBottom: 16, paddingTop: 12 },
  intro: { marginBottom: 22 },
  iconWrap: {
    alignItems: "center",
    backgroundColor: colors.green100,
    borderRadius: 12,
    height: 36,
    justifyContent: "center",
    marginBottom: 14,
    width: 36,
  },
  eyebrow: { color: colors.green600, fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.8 },
  title: { color: colors.ink, fontFamily: fonts.extraBold, fontSize: 32, letterSpacing: -1.2, lineHeight: 36, marginTop: 8 },
  subtitle: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, marginTop: 10, maxWidth: 340 },
  preview: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 20, borderWidth: 1, gap: 4, padding: 8, ...shadow },
  previewRow: { alignItems: "center", flexDirection: "row", gap: 12, paddingHorizontal: 10, paddingVertical: 10 },
  previewIcon: { alignItems: "center", backgroundColor: colors.green50, borderRadius: 12, height: 36, justifyContent: "center", width: 36 },
  previewLabel: { color: colors.ink, fontFamily: fonts.bold, fontSize: 14 },
  previewDetail: { color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 12, marginTop: 1 },
  form: { gap: 16 },
  fieldLabel: { color: colors.ink, fontFamily: fonts.semibold, fontSize: 13, marginBottom: -6 },
  hintText: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, marginTop: -6 },
  hintWarn: { color: colors.danger, fontFamily: fonts.semibold },
  columns: { flexDirection: "row", gap: 10 },
  termsRow: { alignItems: "flex-start", flexDirection: "row", gap: 10, paddingTop: 4 },
  checkbox: {
    alignItems: "center",
    borderColor: colors.line,
    borderRadius: 8,
    borderWidth: 1.5,
    height: 22,
    justifyContent: "center",
    marginTop: 1,
    width: 22,
  },
  checkboxOn: { backgroundColor: colors.green600, borderColor: colors.green600 },
  termsText: { color: colors.inkSoft, flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  termsLink: { color: colors.green700, fontFamily: fonts.bold, textDecorationLine: "underline" },
  loading: { alignItems: "center", flex: 1, justifyContent: "center" },
  loadingText: { color: colors.inkSoft, fontFamily: fonts.regular, fontSize: 14 },
  footer: { gap: 12, paddingHorizontal: 24, paddingBottom: 16, paddingTop: 10 },
  footerRow: { alignItems: "stretch", flexDirection: "row", gap: 10 },
  skipWrap: { width: 108 },
  continueWrap: { flex: 1 },
  legal: { color: colors.inkFaint, fontFamily: fonts.regular, fontSize: 11, lineHeight: 16, textAlign: "center" },
});
