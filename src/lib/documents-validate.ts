/**
 * Validação do envio de documentos. Arquivo sem imports para poder ser testado isoladamente.
 * Não confia no que o cliente diz: confere o formato e os primeiros bytes da imagem.
 */

const MAX_DATA_URL_CHARS = 900_000;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export type ValidatedImage =
  | { ok: true; mimeType: string; sizeBytes: number }
  | { ok: false; error: string };

function matchesSignature(mimeType: string, bytes: Buffer) {
  if (mimeType === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === "image/png") {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (mimeType === "image/webp") {
    return bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
  }
  return false;
}

export function validateImageDataUrl(value: unknown): ValidatedImage {
  if (typeof value !== "string" || !value) {
    return { ok: false, error: "Envie a imagem do documento." };
  }
  if (value.length > MAX_DATA_URL_CHARS) {
    return { ok: false, error: "A imagem ficou grande demais. Tire a foto de novo ou escolha outra." };
  }
  const match = DATA_URL.exec(value);
  if (!match) {
    return { ok: false, error: "Formato não aceito. Envie uma foto JPEG, PNG ou WebP." };
  }
  const bytes = Buffer.from(match[2]!, "base64");
  if (bytes.length < 1024) {
    return { ok: false, error: "A imagem está vazia ou muito pequena." };
  }
  if (!matchesSignature(match[1]!, bytes)) {
    return { ok: false, error: "O arquivo não parece ser uma imagem válida." };
  }
  return { ok: true, mimeType: match[1]!, sizeBytes: bytes.length };
}
