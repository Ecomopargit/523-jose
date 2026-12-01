import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAdminUser } from "@/lib/api-auth";
import { adminDb } from "@/lib/firebase-admin";
import { assessMember, geocodeCity } from "@/lib/risk";
import type { RiskAssessment, RiskListResponse } from "@/lib/risk-types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 26;

/** Cidades novas consultadas ao OpenStreetMap por chamada (limite de 1 req/s do serviço). */
const GEOCODE_BUDGET = 5;

/**
 * Varredura de cadastros suspeitos (admin). Sem consultas extras por associado:
 * compara localização × cidade, documentos e dados duplicados simples.
 * Se ainda restam cidades sem consulta, `pending` > 0 e o painel chama de novo.
 */
export async function GET(request: NextRequest) {
  try {
    await requireAdminUser(request);
    const [usersSnap, docsSnap] = await Promise.all([
      adminDb.collection("users").get(),
      adminDb.collection("memberDocuments").select("memberId", "type").get(),
    ]);

    const typesByMember = new Map<string, string[]>();
    for (const doc of docsSnap.docs) {
      const data = doc.data();
      const id = String(data.memberId ?? "");
      if (!id) continue;
      typesByMember.set(id, [...(typesByMember.get(id) ?? []), String(data.type ?? "")]);
    }

    const members = usersSnap.docs.filter((doc) => doc.data().role !== "admin" && doc.data().email !== "admin@ecomopar.org");

    // Preenche o cache de cidades (poucas por chamada, em sequência).
    const cities = new Map<string, { cidade: string; estado: string }>();
    for (const doc of members) {
      const data = doc.data();
      if (!data.location || !data.cidade) continue;
      cities.set(`${data.cidade}|${data.estado}`, { cidade: String(data.cidade), estado: String(data.estado ?? "") });
    }
    let budget = GEOCODE_BUDGET;
    for (const { cidade, estado } of cities.values()) {
      const cached = await geocodeCity(cidade, estado, false);
      if (cached !== undefined || budget <= 0) continue;
      budget -= 1;
      await geocodeCity(cidade, estado, true);
      await new Promise((resolve) => setTimeout(resolve, 1100));
    }

    // Repetições simples em memória (CPF, telefone, mesmo ponto).
    const byCpf = new Map<string, string[]>();
    const byPhone = new Map<string, string[]>();
    for (const doc of members) {
      const data = doc.data();
      const cpf = String(data.cpf ?? "").replace(/\D/g, "");
      const phone = String(data.telefone ?? "").replace(/\D/g, "");
      if (cpf) byCpf.set(cpf, [...(byCpf.get(cpf) ?? []), doc.id]);
      if (phone) byPhone.set(phone, [...(byPhone.get(phone) ?? []), doc.id]);
    }

    const items: RiskAssessment[] = [];
    let pending = 0;
    for (const doc of members) {
      const data = doc.data();
      const assessment = await assessMember(doc.id, data, {
        documentTypes: typesByMember.get(doc.id) ?? [],
        allowGeocode: false,
        cheap: true,
      });
      const cpf = String(data.cpf ?? "").replace(/\D/g, "");
      const phone = String(data.telefone ?? "").replace(/\D/g, "");
      if (cpf && (byCpf.get(cpf)?.length ?? 0) > 1) {
        assessment.flags.push({ code: "cpf-duplicado", severity: "high", message: "Mesmo CPF em mais de um cadastro." });
        assessment.score += 50;
      }
      if (phone && (byPhone.get(phone)?.length ?? 0) > 1) {
        assessment.flags.push({ code: "telefone-duplicado", severity: "warn", message: "Mesmo telefone em mais de um cadastro." });
        assessment.score += 20;
      }
      assessment.level = assessment.score >= 50 ? "alto" : assessment.score >= 20 ? "medio" : "baixo";
      if (assessment.geocodePending) pending += 1;
      // Só interessa quem tem algo a observar (ignora só "sem localização" de cadastros novos).
      if (assessment.level !== "baixo") items.push(assessment);
    }

    items.sort((a, b) => b.score - a.score);
    return NextResponse.json({ items, pending, total: members.length } satisfies RiskListResponse);
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível analisar os cadastros." },
      { status: 500 },
    );
  }
}
