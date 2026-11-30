import type { NavigatorScreenParams } from "@react-navigation/native";
import type { MemberLocation } from "./lib/location";

export type MemberStatus = "pendente" | "ativo" | "inadimplente" | "bloqueado";

export type MemberProfile = {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  email: string;
  dataNascimento: string;
  endereco: string;
  cidade: string;
  estado: string;
  cep: string;
  tipoVeiculo: string;
  modelo: string;
  carroProprio: "sim" | "nao" | "";
  locadora: string;
  placa: string;
  chavePix: string;
  aderiuIndicacao: boolean;
  codigoIndicacao: string;
  referralCode: string;
  referredByUid: string;
  referredByCode: string;
  referralValidCount: number;
  referralBonusPaidGroups: number;
  activatedAt: string | null;
  lastDepositAt: string | null;
  /** Momento (ISO) em que a ativação vence; cada R$ 7 pago soma 24h. */
  activeUntil: string | null;
  /** Legado: último dia (YYYY-MM-DD Brasília) com acesso aos benefícios. */
  coverageUntilDate: string | null;
  withdrawalLockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
  status: MemberStatus;
  role: "member" | "admin";
  saldoDisponivel: number;
  saldoBloqueado: number;
  saldoBonus: number;
  depositosCount: number;
  notasAdmin: string;
  photoURL: string;
  location: MemberLocation | null;
};

export type RootStackParamList = {
  Welcome: undefined;
  Login: undefined;
  Register: undefined;
  App: NavigatorScreenParams<AppTabParamList> | undefined;
  Admin: undefined;
  AdminOperations: { section: "associados" | "saques" | "atendimento" };
  AdminMember: { memberId: string };
  AdminWithdrawal: { memberId?: string; withdrawalId?: string };
  AdminChat: { chatId: string; memberName: string; memberEmail: string };
  Support: undefined;
  EditProfile: undefined;
  PrivacySecurity: undefined;
  NotificationSettings: undefined;
  PrivacyPolicy: { origin?: "register" } | undefined;
  HelpCenter: undefined;
  Movements: { memberId?: string; memberName?: string; all?: boolean } | undefined;
  Credit: undefined;
  AdminCredit: undefined;
  BenefitDetail: {
    benefitId: "financial" | "health" | "legal" | "vehicle" | "recovery";
  };
};

export type AppTabParamList = {
  Início: undefined;
  Pagamentos: undefined;
  Carteira: { flow?: "withdraw" } | undefined;
  Benefícios: undefined;
  Perfil: undefined;
};
