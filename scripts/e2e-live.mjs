/**
 * Teste de ponta a ponta (crédito, documentos, saque, avisos, caixa, histórico e risco).
 *
 * Usa o Firebase REAL, mas só com contas de teste criadas aqui ("TESTE E2E ...") e
 * apaga tudo no final (inclusive se o teste falhar). Nenhum associado de verdade é tocado.
 *
 *   node scripts/e2e-live.mjs [URL_BASE]        (padrão: https://ecomopar.netlify.app)
 *
 * Precisa de `src/firebase-service-account.json` (ou FIREBASE_SERVICE_ACCOUNT_JSON) e do `.env`
 * com NEXT_PUBLIC_FIREBASE_API_KEY.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";

const root = process.cwd();
const BASE = (process.argv[2] || process.env.E2E_BASE_URL || "https://ecomopar.netlify.app").replace(/\/$/, "");

function readEnv() {
  const file = join(root, ".env");
  const env = {};
  if (!existsSync(file)) return env;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (match) env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
  return env;
}
const env = readEnv();
const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || env.NEXT_PUBLIC_FIREBASE_API_KEY;
if (!apiKey) throw new Error("NEXT_PUBLIC_FIREBASE_API_KEY não encontrada no .env.");

const saPath = join(root, "src", "firebase-service-account.json");
const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
  : JSON.parse(readFileSync(saPath, "utf8"));
initializeApp({ credential: cert(serviceAccount) });
const auth = getAuth();
const db = getFirestore();
const projectId = serviceAccount.project_id || serviceAccount.projectId;

// `--limpar CARIMBO` só apaga os dados de uma execução interrompida.
const cleanupOnly = process.argv.includes("--limpar") ? process.argv[process.argv.indexOf("--limpar") + 1] : "";
const stamp = cleanupOnly || Date.now();
const memberUid = `e2e-membro-${stamp}`;
const adminUid = `e2e-admin-${stamp}`;
const createdUids = [memberUid, adminUid];

const results = [];
let failed = 0;
function check(name, condition, detail = "") {
  results.push({ name, ok: Boolean(condition), detail });
  if (!condition) failed += 1;
  console.log(`${condition ? "  OK " : " FALHA"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function idTokenFor(uid) {
  const custom = await auth.createCustomToken(uid);
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  const data = await response.json();
  if (!data.idToken) throw new Error(`Login de teste falhou: ${JSON.stringify(data).slice(0, 200)}`);
  return data.idToken;
}

async function api(token, path, init = {}) {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    signal: AbortSignal.timeout(90000),
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : null),
    },
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

/** Escrita no Firestore como o painel faz (REST com o token do admin, sujeita às regras). */
async function clientPatch(token, collection, id, fields) {
  const mask = Object.keys(fields).map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`).join("&");
  const toValue = (value) => {
    if (value instanceof Date) return { timestampValue: value.toISOString() };
    if (typeof value === "number") return { doubleValue: value };
    return { stringValue: String(value) };
  };
  const body = { fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, toValue(value)])) };
  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collection}/${id}?${mask}`,
    { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  return { ok: response.ok, status: response.status, text: response.ok ? "" : await response.text() };
}

const daysAgo = (days) => new Date(Date.now() - days * 86400000);
const fakeImage = () => `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(2048, 7)]).toString("base64")}`;

async function seed() {
  await auth.createUser({ uid: memberUid, displayName: "TESTE E2E Membro" });
  await auth.createUser({ uid: adminUid, displayName: "TESTE E2E Admin" });
  await db.collection("users").doc(adminUid).set({
    nome: "TESTE E2E Admin", email: "", role: "admin", status: "ativo", createdAt: FieldValue.serverTimestamp(),
    saldoDisponivel: 0, saldoBloqueado: 0, saldoBonus: 0,
  });
  await db.collection("users").doc(memberUid).set({
    nome: "TESTE E2E Membro Automatico",
    email: "",
    cpf: "000.111.222-33",
    telefone: "(00) 90000-0000",
    cidade: "São Paulo",
    estado: "SP",
    role: "member",
    status: "ativo",
    saldoDisponivel: 50,
    saldoBloqueado: 0,
    saldoBonus: 0,
    depositosCount: 3,
    createdAt: Timestamp.fromDate(daysAgo(45)),
    activatedAt: Timestamp.fromDate(daysAgo(40)),
    lastDepositAt: Timestamp.fromDate(new Date()),
    activeUntil: Timestamp.fromDate(new Date(Date.now() + 20 * 86400000)),
    // Push de teste: o Expo recusa o token falso, o que exercita o caminho de envio sem avisar ninguém.
    expoPushToken: "ExponentPushToken[E2E-TESTE-0000000000000]",
    // Localização em Manaus, mas a cidade informada é São Paulo: deve ser sinalizado.
    location: { latitude: -3.119, longitude: -60.0217, accuracy: 20, capturedAt: new Date().toISOString() },
  });
}

async function cleanup() {
  console.log("\nLimpando dados de teste...");
  const memberIds = createdUids;
  for (const collection of ["creditRequests", "withdrawals", "memberDocuments", "auditLogs"]) {
    const snap = await db.collection(collection).where("memberId", "in", memberIds).get();
    await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
  }
  await Promise.all(memberIds.map((uid) => db.collection("users").doc(uid).delete().catch(() => undefined)));
  await Promise.all(memberIds.map((uid) => auth.deleteUser(uid).catch(() => undefined)));

  // Confere que nada sobrou.
  let leftovers = 0;
  for (const collection of ["creditRequests", "withdrawals", "memberDocuments", "auditLogs"]) {
    leftovers += (await db.collection(collection).where("memberId", "in", memberIds).get()).size;
  }
  for (const uid of memberIds) {
    if ((await db.collection("users").doc(uid).get()).exists) leftovers += 1;
    try {
      await auth.getUser(uid);
      leftovers += 1;
    } catch {
      // removido
    }
  }
  console.log(leftovers === 0 ? "  Tudo removido (0 restos)." : `  ATENÇÃO: ${leftovers} registro(s) de teste ficaram para trás.`);
  return leftovers;
}

async function main() {
  console.log(`E2E em ${BASE}\n`);
  await seed();
  const memberToken = await idTokenFor(memberUid);
  const adminToken = await idTokenFor(adminUid);

  console.log("1) Documentos e elegibilidade do crédito");
  let r = await api(memberToken, "/api/credit");
  check("elegibilidade bloqueia sem documento", r.status === 200 && r.data.eligibility?.hasIdentityDocument === false, r.data.eligibility?.reasons?.join(" | "));
  r = await api(memberToken, "/api/credit", { method: "POST", body: JSON.stringify({ value: 20, pixKey: "teste-e2e@pix" }) });
  check("pedido de crédito sem CNH/RG é recusado", r.status === 403, `status ${r.status}`);
  r = await api(memberToken, "/api/documents", { method: "PUT", body: JSON.stringify({ type: "rg", dataUrl: "data:image/png;base64,AAAA" }) });
  check("documento inválido é recusado", r.status === 400, `status ${r.status}`);
  r = await api(memberToken, "/api/documents", { method: "PUT", body: JSON.stringify({ type: "rg", dataUrl: fakeImage() }) });
  check("envio de RG aceito", r.status === 200 && r.data.ok, `status ${r.status}`);
  r = await api(adminToken, `/api/documents?memberId=${memberUid}&include=image`);
  check("admin enxerga o documento enviado", r.status === 200 && r.data.items?.some((d) => d.type === "rg" && d.dataUrl), `status ${r.status}`);
  r = await api(memberToken, `/api/documents?memberId=${adminUid}`);
  check("associado não lê documento de outro", r.status === 403, `status ${r.status}`);

  console.log("\n2) Crédito: pedido, risco, decisão, avisos e histórico");
  const cashBefore = (await api(adminToken, "/api/admin/cash")).data;
  r = await api(memberToken, "/api/credit", { method: "POST", body: JSON.stringify({ value: 20, pixKey: "teste-e2e@pix", reason: "Teste E2E" }) });
  check("pedido de crédito criado", r.status === 200 && r.data.id, `status ${r.status} ${r.data.error ?? ""}`);
  const creditId = r.data.id;
  r = await api(memberToken, "/api/credit", { method: "POST", body: JSON.stringify({ value: 20, pixKey: "teste-e2e@pix" }) });
  check("segundo pedido em aberto é barrado", r.status === 403, `status ${r.status}`);

  r = await api(adminToken, `/api/credit?memberId=${memberUid}`);
  check("admin recebe a análise de risco", r.status === 200 && r.data.risk, `nível ${r.data.risk?.level}`);
  const codes = (r.data.risk?.flags ?? []).map((f) => f.code);
  check("risco sinaliza localização longe da cidade informada", codes.includes("fora-da-cidade"), `${r.data.risk?.cityDistanceKm} km · sinais: ${codes.join(", ")}`);
  r = await api(memberToken, `/api/credit?memberId=${memberUid}`);
  check("associado não recebe a análise de risco", r.status === 200 && !r.data.risk);

  r = await api(memberToken, `/api/credit/${creditId}`, { method: "PATCH", body: JSON.stringify({ action: "aprovar" }) });
  check("associado não decide o próprio crédito", r.status === 403, `status ${r.status}`);
  r = await api(adminToken, `/api/credit/${creditId}`, { method: "PATCH", body: JSON.stringify({ action: "liberar" }) });
  check("liberar antes de aprovar é barrado", r.status === 409, `status ${r.status}`);
  r = await api(adminToken, `/api/credit/${creditId}`, { method: "PATCH", body: JSON.stringify({ action: "aprovar", adminNote: "ok E2E" }) });
  check("admin aprova", r.status === 200 && r.data.item?.status === "aprovado", `status ${r.status}`);
  r = await api(adminToken, `/api/credit/${creditId}`, { method: "PATCH", body: JSON.stringify({ action: "liberar" }) });
  check("admin libera (PIX enviado)", r.status === 200 && r.data.item?.status === "liberado", `status ${r.status}`);

  r = await api(memberToken, "/api/credit", { method: "POST", body: JSON.stringify({ value: 30, pixKey: "teste-e2e@pix", reason: "Teste recusa" }) });
  const refusedId = r.data.id;
  check("segundo pedido criado após conclusão do primeiro", r.status === 200 && refusedId, `status ${r.status}`);
  r = await api(adminToken, `/api/credit/${refusedId}`, { method: "PATCH", body: JSON.stringify({ action: "recusar" }) });
  check("recusa exige motivo", r.status === 400, `status ${r.status}`);
  r = await api(adminToken, `/api/credit/${refusedId}`, { method: "PATCH", body: JSON.stringify({ action: "recusar", adminNote: "Recusa de teste E2E" }) });
  check("admin recusa com motivo", r.status === 200 && r.data.item?.status === "recusado", `status ${r.status}`);

  console.log("\n3) Saque: pedido, pagamento (como o painel), aviso e histórico");
  r = await api(memberToken, "/api/withdrawals", { method: "POST", body: JSON.stringify({ value: 5, pixKey: "teste-e2e@pix" }) });
  check("saque abaixo do mínimo é recusado", r.status >= 400 && r.status < 500, `status ${r.status}`);
  r = await api(memberToken, "/api/withdrawals", { method: "POST", body: JSON.stringify({ value: 999, pixKey: "teste-e2e@pix" }) });
  check("saque acima do saldo é recusado", r.status >= 400 && r.status < 500, `status ${r.status}`);
  r = await api(memberToken, "/api/withdrawals", { method: "POST", body: JSON.stringify({ value: 15, pixKey: "teste-e2e@pix", note: "Teste E2E" }) });
  check("saque criado", r.status === 200, `status ${r.status} ${r.data.error ?? ""}`);
  let withdrawals = await db.collection("withdrawals").where("memberId", "==", memberUid).get();
  const paidId = withdrawals.docs[0]?.id;
  check("saque gravado como solicitado", withdrawals.docs[0]?.data().status === "solicitado");

  const actorName = "TESTE E2E Admin";
  let patch = await clientPatch(memberToken, "withdrawals", paidId, { status: "pago" });
  check("associado não altera status do próprio saque", !patch.ok, `status ${patch.status}`);
  patch = await clientPatch(adminToken, "users", memberUid, { saldoDisponivel: 35 });
  check("admin debita o saldo (regras permitem)", patch.ok, patch.text.slice(0, 120));
  patch = await clientPatch(adminToken, "withdrawals", paidId, {
    status: "pago", adminNote: "Pago no E2E", decidedBy: adminUid, decidedByName: actorName, updatedAt: new Date(),
  });
  check("admin marca o saque como pago", patch.ok, patch.text.slice(0, 120));

  r = await api(memberToken, "/api/admin/withdrawals/decided", { method: "POST", body: JSON.stringify({ ids: [paidId] }) });
  check("associado não aciona o registro de decisão", r.status === 403, `status ${r.status}`);
  r = await api(adminToken, "/api/admin/withdrawals/decided", { method: "POST", body: JSON.stringify({ ids: [paidId] }) });
  check("registro de decisão processado", r.status === 200 && r.data.processed === 1, JSON.stringify(r.data));
  r = await api(adminToken, "/api/admin/withdrawals/decided", { method: "POST", body: JSON.stringify({ ids: [paidId] }) });
  check("repetir não duplica (idempotente)", r.status === 200 && r.data.processed === 0, JSON.stringify(r.data));
  const paidDoc = (await db.collection("withdrawals").doc(paidId).get()).data();
  check("aviso ao associado marcado como enviado", paidDoc?.notifiedStatus === "pago" && paidDoc?.auditedStatus === "pago");
  check("responsável gravado no saque", paidDoc?.decidedBy === adminUid, paidDoc?.decidedByName);

  // Segundo saque: rejeitado.
  r = await api(memberToken, "/api/withdrawals", { method: "POST", body: JSON.stringify({ value: 10, pixKey: "teste-e2e@pix" }) });
  withdrawals = await db.collection("withdrawals").where("memberId", "==", memberUid).get();
  const rejectedId = withdrawals.docs.find((d) => d.id !== paidId)?.id;
  check("segundo saque criado", r.status === 200 && rejectedId, `status ${r.status}`);
  await clientPatch(adminToken, "withdrawals", rejectedId, {
    status: "rejeitado", adminNote: "Rejeitado no E2E", decidedBy: adminUid, decidedByName: actorName, updatedAt: new Date(),
  });
  r = await api(adminToken, "/api/admin/withdrawals/decided", { method: "POST", body: JSON.stringify({ ids: [rejectedId] }) });
  check("rejeição registrada e avisada", r.status === 200 && r.data.processed === 1, JSON.stringify(r.data));

  console.log("\n4) Relatórios do admin");
  r = await api(adminToken, "/api/admin/approvals");
  const mine = (r.data.items ?? []).filter((item) => item.memberId === memberUid);
  const actions = mine.map((item) => `${item.type}:${item.action}`).sort();
  check("histórico lista as 5 decisões do teste", r.status === 200 && mine.length === 5, actions.join(", "));
  check("histórico traz o responsável correto", mine.length > 0 && mine.every((item) => item.adminId === adminUid), [...new Set(mine.map((i) => i.adminName))].join(", "));
  r = await api(memberToken, "/api/admin/approvals");
  check("associado não acessa o histórico", r.status === 403, `status ${r.status}`);

  const cashAfter = (await api(adminToken, "/api/admin/cash")).data;
  const round = (n) => Math.round(n * 100) / 100;
  check("caixa: saques pagos subiram R$ 15", round(cashAfter.saquesPagos - cashBefore.saquesPagos) === 15, `${cashBefore.saquesPagos} → ${cashAfter.saquesPagos}`);
  check("caixa: créditos liberados subiram R$ 20", round(cashAfter.creditosLiberados - cashBefore.creditosLiberados) === 20, `${cashBefore.creditosLiberados} → ${cashAfter.creditosLiberados}`);
  check("caixa: saldo calculado confere (entrou − saiu)", round(cashAfter.entradas - cashAfter.saquesPagos - cashAfter.creditosLiberados) === cashAfter.saldoCalculado);
  check("caixa informa o saldo do Mercado Pago ou o motivo", cashAfter.mercadoPago !== null || Boolean(cashAfter.mercadoPagoNote), cashAfter.mercadoPago ? `disponível ${cashAfter.mercadoPago.available}` : cashAfter.mercadoPagoNote);
  r = await api(memberToken, "/api/admin/cash");
  check("associado não acessa o caixa", r.status === 403, `status ${r.status}`);

  r = await api(adminToken, "/api/movements?scope=all&limit=1000");
  const memberMovements = (r.data.items ?? []).filter((item) => item.memberId === memberUid);
  check("movimentações trazem os saques e créditos do teste", memberMovements.filter((i) => i.kind === "saque").length === 2 && memberMovements.filter((i) => i.kind === "credito").length === 2, `${memberMovements.length} itens`);

  let rounds = 0;
  let flagged;
  do {
    r = await api(adminToken, "/api/admin/risk");
    flagged = (r.data.items ?? []).find((item) => item.memberId === memberUid);
    rounds += 1;
  } while (r.status === 200 && r.data.pending > 0 && !flagged && rounds < 6);
  check("varredura de suspeitos inclui o cadastro de teste", r.status === 200 && Boolean(flagged), flagged ? `${flagged.level}: ${flagged.flags.map((f) => f.code).join(", ")}` : `status ${r.status}`);

  console.log("\n5) Risco volta a ficar baixo com a localização correta");
  await db.collection("users").doc(memberUid).update({ location: { latitude: -23.5505, longitude: -46.6333, accuracy: 15, capturedAt: new Date().toISOString() } });
  r = await api(adminToken, `/api/credit?memberId=${memberUid}`);
  const codes2 = (r.data.risk?.flags ?? []).map((f) => f.code);
  check("sem sinal de 'fora da cidade' em São Paulo", !codes2.includes("fora-da-cidade") && !codes2.includes("longe-da-cidade"), `${r.data.risk?.cityDistanceKm} km · ${codes2.join(", ")}`);
}

let leftovers = -1;
try {
  if (!cleanupOnly) await main();
} catch (error) {
  failed += 1;
  console.error("\nERRO NO TESTE:", error);
} finally {
  leftovers = await cleanup().catch((error) => {
    console.error("Falha na limpeza:", error);
    return -1;
  });
}

console.log(`\nResumo: ${results.filter((x) => x.ok).length}/${results.length} verificações OK${failed ? ` · ${failed} falha(s)` : ""} · restos: ${leftovers}`);
process.exit(failed || leftovers !== 0 ? 1 : 0);
