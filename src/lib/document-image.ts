import { DOCUMENT_MAX_DATA_URL_CHARS } from "@/lib/documents-types";

const MAX_FILE_BYTES = 15 * 1024 * 1024;

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível abrir essa imagem. Use uma foto JPEG, PNG ou WebP."));
    };
    image.src = url;
  });
}

function render(image: HTMLImageElement, maxSide: number, quality: number) {
  const ratio = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * ratio));
  canvas.height = Math.max(1, Math.round(image.height * ratio));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Não foi possível processar a imagem.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

/**
 * Reduz a foto do documento para caber no limite do servidor mantendo a leitura:
 * começa grande e vai baixando tamanho e qualidade até caber.
 */
export async function fileToDocumentDataUrl(file: File) {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecione uma foto do documento (JPEG, PNG ou WebP).");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("A imagem precisa ter no máximo 15 MB.");
  }
  const image = await loadImage(file);
  const attempts: [number, number][] = [
    [1600, 0.72],
    [1400, 0.65],
    [1200, 0.58],
    [1000, 0.5],
  ];
  for (const [side, quality] of attempts) {
    const dataUrl = render(image, side, quality);
    if (dataUrl.length <= DOCUMENT_MAX_DATA_URL_CHARS) return dataUrl;
  }
  throw new Error("Essa imagem ficou grande demais. Tire outra foto, mais próxima do documento.");
}
