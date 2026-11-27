import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";

import { call } from "./api";

export type DocumentType = "cnh" | "rg" | "comprovante";

export const DOCUMENT_TYPES: { id: DocumentType; label: string; hint: string }[] = [
  { id: "cnh", label: "CNH", hint: "Foto aberta, frente e verso se possível" },
  { id: "rg", label: "RG (identidade)", hint: "Foto legível, sem cortes" },
  { id: "comprovante", label: "Comprovante de residência", hint: "Conta de luz, água ou internet recente" },
];

export const DOCUMENT_LABEL: Record<DocumentType, string> = {
  cnh: "CNH",
  rg: "RG (identidade)",
  comprovante: "Comprovante de residência",
};

/** Limite do data URL: o Firestore aceita ~1 MiB por documento. */
export const DOCUMENT_MAX_DATA_URL_CHARS = 900_000;

export type MemberDocument = {
  type: DocumentType;
  label: string;
  uploadedAt: string;
  sizeKb: number;
  dataUrl?: string;
};

/** Larguras/qualidades tentadas, da melhor para a menor, até caber no limite. */
const ATTEMPTS: { width: number; compress: number }[] = [
  { width: 1600, compress: 0.72 },
  { width: 1400, compress: 0.65 },
  { width: 1200, compress: 0.58 },
  { width: 1000, compress: 0.5 },
];

/** Abre câmera ou galeria e devolve a imagem já reduzida (data URL JPEG) ou `null` se cancelou. */
export async function pickDocumentImage(source: "library" | "camera") {
  const permission =
    source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    throw new Error(
      source === "camera"
        ? "Permita o acesso à câmera para fotografar o documento."
        : "Permita o acesso às fotos para escolher o documento.",
    );
  }

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    allowsEditing: false,
    quality: 0.9,
  };
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);

  const asset = result.canceled ? null : result.assets[0];
  if (!asset?.uri) return null;

  for (const attempt of ATTEMPTS) {
    const width = asset.width ? Math.min(attempt.width, asset.width) : attempt.width;
    const optimized = await manipulateAsync(asset.uri, [{ resize: { width } }], {
      compress: attempt.compress,
      format: SaveFormat.JPEG,
      base64: true,
    });
    if (!optimized.base64) throw new Error("Não foi possível processar a imagem.");
    const dataUrl = `data:image/jpeg;base64,${optimized.base64}`;
    if (dataUrl.length <= DOCUMENT_MAX_DATA_URL_CHARS) return dataUrl;
  }
  throw new Error("Essa imagem ficou grande demais. Fotografe de novo com mais luz e menos detalhes ao fundo.");
}

/** Documentos do associado logado ou, para admin, de `memberId` (com imagens se `images`). */
export async function fetchDocuments(options: { memberId?: string; images?: boolean } = {}) {
  const params = new URLSearchParams();
  if (options.memberId) params.set("memberId", options.memberId);
  if (options.images) params.set("include", "image");
  const data = await call<{ items?: MemberDocument[] }>(
    `/api/documents?${params.toString()}`,
    {},
    "Não foi possível carregar os documentos.",
  );
  return data.items ?? [];
}

export async function uploadDocument(type: DocumentType, dataUrl: string) {
  await call<{ ok: boolean }>(
    "/api/documents",
    { method: "PUT", body: JSON.stringify({ type, dataUrl }) },
    "Não foi possível enviar o documento.",
  );
}

export async function removeDocument(type: DocumentType) {
  await call<{ ok: boolean }>(
    `/api/documents?type=${type}`,
    { method: "DELETE" },
    "Não foi possível remover o documento.",
  );
}
