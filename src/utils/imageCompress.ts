const MAX_DIMENSION = 1920;
const MAX_UNCOMPRESSED_BYTES = 1024 * 1024;
const JPEG_QUALITY = 0.85;

export async function compressImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);

  try {
    const longestSide = Math.max(bitmap.width, bitmap.height);
    if (file.size < MAX_UNCOMPRESSED_BYTES && longestSide <= MAX_DIMENSION) {
      return file;
    }

    const scale = Math.min(1, MAX_DIMENSION / longestSide);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("画像圧縮用のCanvasを初期化できませんでした。");
    }

    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);

    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => blob
          ? resolve(blob)
          : reject(new Error("画像をJPEGに変換できませんでした。")),
        "image/jpeg",
        JPEG_QUALITY,
      );
    });

    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([jpeg], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } finally {
    bitmap.close();
  }
}
