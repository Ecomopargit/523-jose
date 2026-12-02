import type { DocumentData } from "firebase-admin/firestore";

import { toIso } from "@/lib/credit";
import { hasIdentityDocument } from "@/lib/documents";
import { adminDb } from "@/lib/firebase-admin";
import { validateFullName } from "@/lib/full-name";
import { parseLocation } from "@/lib/location-types";
import type { RiskAssessment, RiskFlag, RiskLevel } from "@/lib/risk-types";

/**
 * Análise de risco de cadastros: compara a localização com a cidade informada,
 * confere documentos e procura repetições (CPF, telefone, chave PIX, mesmo ponto no mapa).
 * É um sinal para o admin decidir — nunca bloqueia ninguém sozinho.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Distância (km) a partir da qual a localização destoa da cidade informada. */
const CITY_WARN_KM = 60;
const CITY_HIGH_KM = 150;
/** Precisão (m) acima da qual o GPS é considerado pouco confiável. */
const ACCURACY_WARN_M = 5000;
/** Distância (m) para considerar "mesmo ponto" entre dois cadastros. */
const SAME_SPOT_M = 40;

type GeoPoint = { latitude: number; longitude: number };

export function distanceKm(a: GeoPoint, b: GeoPoint) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

const cityKey = (cidade: string, estado: string) =>
  `${cidade}|${estado}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);

type CachedCity = { latitude: number; longitude: number } | { notFound: true };

/**
 * Centro da cidade pelo OpenStreetMap (Nominatim), com cache no Firestore.
 * `allowFetch=false` só lê o cache. Retorna undefined quando não há resposta (ainda).
 */
export async function geocodeCity(
  cidade: string,
  estado: string,
  allowFetch = true,
): Promise<GeoPoint | null | undefined> {
  const key = cityKey(cidade, estado);
  if (!key || !cidade.trim()) return null;
  const ref = adminDb.collection("geocodeCache").doc(key);
  const cached = await ref.get();
  if (cached.exists) {
    const data = cached.data() as CachedCity;
    if ("notFound" in data) return null;
    return { latitude: data.latitude, longitude: data.longitude };
  }
  if (!allowFetch) return undefined;

  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "1");
    url.searchParams.set("countrycodes", "br");
    url.searchParams.set("q", `${cidade}, ${estado}, Brasil`);
    const response = await fetch(url, {
      headers: { "User-Agent": "ECOMOPAR-admin/1.0 (suporte@ecomopar.org)", "Accept-Language": "pt-BR" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return undefined;
    const results = (await response.json()) as Array<{ lat?: string; lon?: string }>;
    const first = results[0];
    const latitude = Number(first?.lat);
    const longitude = Number(first?.lon);
    if (!first || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      await ref.set({ notFound: true, cidade, estado, at: new Date().toISOString() });
      return null;
    }
    await ref.set({ latitude, longitude, cidade, estado, at: new Date().toISOString() });
    return { latitude, longitude };
  } catch {
    return undefined;
  }
}

function levelFor(score: number): RiskLevel {
  if (score >= 50) return "alto";
  if (score >= 20) return "medio";
  return "baixo";
}

const SEVERITY_SCORE = { info: 5, warn: 20, high: 50 } as const;

type AssessOptions = {
  documentTypes: string[];
  /** Permite consultar o Nominatim para cidades fora do cache. */
  allowGeocode?: boolean;
  /** Localização gravada no pedido de crédito (comparada com a atual). */
  requestLocation?: GeoPoint | null;
  now?: Date;
};

/** Repetições: CPF, telefone, chave PIX e mesmo ponto no mapa em outros cadastros. */
async function duplicateFlags(memberId: string, member: DocumentData, point: GeoPoint | null) {
  const flags: RiskFlag[] = [];
  const users = adminDb.collection("users");
  const cpf = String(member.cpf ?? "").replace(/\D/g, "");
  const phone = String(member.telefone ?? "").replace(/\D/g, "");
  const formatted = cpf.length === 11 ? `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}` : "";

  const [cpfSnaps, byPhone, byLat] = await Promise.all([
    cpf
      ? Promise.all([
          users.where("cpfDigits", "==", cpf).limit(5).get(),
          users.where("cpf", "==", cpf).limit(5).get(),
          formatted ? users.where("cpf", "==", formatted).limit(5).get() : Promise.resolve(null),
        ])
      : Promise.resolve([] as Array<FirebaseFirestore.QuerySnapshot | null>),
    phone ? users.where("telefone", "==", member.telefone).limit(5).get() : Promise.resolve(null),
    point
      ? users
          .where("location.latitude", ">=", point.latitude - 0.0005)
          .where("location.latitude", "<=", point.latitude + 0.0005)
          .limit(50)
          .get()
      : Promise.resolve(null),
  ]);

  const names = (docs: FirebaseFirestore.QueryDocumentSnapshot[]) =>
    docs
      .filter((doc) => doc.id !== memberId)
      .map((doc) => String(doc.data().nome || "Associado"))
      .slice(0, 3)
      .join(", ");

  if (cpf) {
    const byId = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
    for (const snap of cpfSnaps) {
      if (!snap) continue;
      for (const doc of snap.docs) byId.set(doc.id, doc);
    }
    const others = names([...byId.values()]);
    if (others) flags.push({ code: "cpf-duplicado", severity: "high", message: `Mesmo CPF em outro cadastro: ${others}.` });
  }
  if (byPhone) {
    const others = names(byPhone.docs);
    if (others) flags.push({ code: "telefone-duplicado", severity: "warn", message: `Mesmo telefone em outro cadastro: ${others}.` });
  }
  if (byLat && point) {
    const near = byLat.docs.filter((doc) => {
      if (doc.id === memberId) return false;
      const other = parseLocation(doc.data().location);
      return Boolean(other) && distanceKm(point, other!) * 1000 <= SAME_SPOT_M;
    });
    const others = names(near);
    if (others) flags.push({ code: "mesmo-ponto", severity: "warn", message: `Mesma localização exata de: ${others}.` });
  }
  return flags;
}
async function pixKeyFlags(memberId: string) {
  const flags: RiskFlag[] = [];
  const snap = await adminDb.collection("creditRequests").where("memberId", "==", memberId).limit(20).get();
  const keys = [...new Set(snap.docs.map((doc) => String(doc.data().pixKey ?? "").trim()).filter(Boolean))];
  for (const key of keys.slice(0, 3)) {
    const others = await adminDb.collection("creditRequests").where("pixKey", "==", key).limit(10).get();
    const different = new Set(others.docs.map((doc) => String(doc.data().memberId)).filter((id) => id !== memberId));
    if (different.size) {
      flags.push({
        code: "pix-compartilhado",
        severity: "high",
        message: `A chave PIX ${key} também foi usada por ${different.size} outro(s) associado(s).`,
      });
    }
  }
  return flags;
}

/** Avalia um associado. `cheap=true` pula as consultas extras (usado na varredura geral). */
export async function assessMember(
  memberId: string,
  member: DocumentData,
  options: AssessOptions & { cheap?: boolean },
): Promise<RiskAssessment> {
  const now = options.now ?? new Date();
  const flags: RiskFlag[] = [];
  const add = (code: string, severity: RiskFlag["severity"], message: string) => flags.push({ code, severity, message });

  const nome = String(member.nome ?? "");
  const nameError = validateFullName(nome);
  if (nameError) add("nome-invalido", "warn", `Nome fora do padrão: ${nameError}`);

  if (!hasIdentityDocument(options.documentTypes)) {
    add("sem-documento", "warn", "Nenhuma CNH ou RG enviado.");
  }

  const point = parseLocation(member.location);
  const cidade = String(member.cidade ?? "").trim();
  const estado = String(member.estado ?? "").trim();
  let cityDistanceKm: number | null = null;
  let geocodePending = false;

  if (!point) {
    add("sem-localizacao", "warn", "Associado ainda não compartilhou a localização.");
  } else {
    if (point.accuracy && point.accuracy > ACCURACY_WARN_M) {
      add("gps-impreciso", "warn", `Precisão do GPS muito baixa (${Math.round(point.accuracy / 1000)} km). Pode ser localização aproximada ou simulada.`);
    }
    const captured = point.capturedAt ? new Date(point.capturedAt).getTime() : NaN;
    if (Number.isFinite(captured) && now.getTime() - captured > 180 * DAY_MS) {
      add("localizacao-antiga", "info", "A localização foi capturada há mais de 6 meses.");
    }

    if (!cidade) {
      add("sem-cidade", "info", "Cidade não informada no cadastro; não dá para comparar com a localização.");
    } else {
      const center = await geocodeCity(cidade, estado, options.allowGeocode ?? true);
      if (center === undefined) {
        geocodePending = true;
      } else if (center === null) {
        add("cidade-nao-encontrada", "info", `Não foi possível localizar a cidade "${cidade}${estado ? `/${estado}` : ""}" no mapa.`);
      } else {
        cityDistanceKm = Math.round(distanceKm(point, center));
        const label = `${cidade}${estado ? `/${estado}` : ""}`;
        if (cityDistanceKm >= CITY_HIGH_KM) {
          add("fora-da-cidade", "high", `A localização está a ${cityDistanceKm} km do centro de ${label}, a cidade informada.`);
        } else if (cityDistanceKm >= CITY_WARN_KM) {
          add("longe-da-cidade", "warn", `A localização está a ${cityDistanceKm} km do centro de ${label}.`);
        }
      }
    }

    if (options.requestLocation) {
      const moved = distanceKm(point, options.requestLocation);
      if (moved >= 5) {
        add("localizacao-mudou", "warn", `A localização atual está a ${Math.round(moved)} km da que foi capturada no pedido.`);
      }
    }
  }

  if (!options.cheap) {
    const [duplicates, pix] = await Promise.all([duplicateFlags(memberId, member, point), pixKeyFlags(memberId)]);
    flags.push(...duplicates, ...pix);
  }

  const createdAt = toIso(member.createdAt);
  if (createdAt && now.getTime() - new Date(createdAt).getTime() < 2 * DAY_MS && Number(member.saldoDisponivel ?? 0) > 0) {
    add("conta-nova", "info", "Cadastro com menos de 2 dias e já com saldo.");
  }

  const score = flags.reduce((sum, flag) => sum + SEVERITY_SCORE[flag.severity], 0);
  return {
    memberId,
    memberName: nome || "Associado",
    level: levelFor(score),
    score,
    flags,
    cityDistanceKm,
    geocodePending,
  };
}
