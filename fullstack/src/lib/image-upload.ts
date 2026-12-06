const MAX_RAW_PHOTO_BYTES = 15 * 1024 * 1024;

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read compressed photo."));
      }
    };
    reader.onerror = () => reject(new Error("Could not read compressed photo."));
    reader.readAsDataURL(blob);
  });
}

function loadImageFromFile(file: File): Promise<{
  img: HTMLImageElement;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const cleanup = () => URL.revokeObjectURL(objectUrl);
    img.onload = () => resolve({ img, cleanup });
    img.onerror = () => {
      cleanup();
      reject(new Error("Could not decode the selected image file."));
    };
    img.src = objectUrl;
  });
}

function encodeCanvasJpeg(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not encode photo as JPEG."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      quality
    );
  });
}

/**
 * Resize, strip EXIF metadata via canvas redraw, and compress a user review photo
 * into a bounded JPEG Blob and data URL.
 */
export async function prepareReviewPhoto(
  file: File,
  options?: { maxDimension?: number; quality?: number; maxBytes?: number }
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const mime = (file.type || "").toLowerCase();
  if (
    !mime ||
    mime === "image/svg+xml" ||
    (!mime.startsWith("image/") &&
      mime !== "image/jpeg" &&
      mime !== "image/png" &&
      mime !== "image/webp")
  ) {
    throw new Error("Please select a JPEG, PNG, or WebP photo.");
  }
  if (file.size <= 0 || file.size > MAX_RAW_PHOTO_BYTES) {
    throw new Error("Photo must be smaller than 15 MB.");
  }

  const maxDimension = Math.max(120, options?.maxDimension ?? 1200);
  const initialQuality = Math.min(0.95, Math.max(0.2, options?.quality ?? 0.82));
  const maxBytes = Math.max(10_000, options?.maxBytes ?? 1_500_000);

  const { img, cleanup } = await loadImageFromFile(file);
  try {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error("Image has invalid dimensions.");
    }

    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas image processing is unavailable in this browser.");
    }
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = Array.from(
      new Set(
        [initialQuality, 0.68, 0.55, 0.42].filter((q) => q <= initialQuality)
      )
    );
    let chosenBlob: Blob | null = null;
    for (const q of qualities) {
      const candidate = await encodeCanvasJpeg(canvas, q);
      chosenBlob = candidate;
      if (candidate.size <= maxBytes) {
        break;
      }
    }

    if (!chosenBlob || chosenBlob.size > maxBytes) {
      throw new Error(
        `Compressed photo still exceeds ${(maxBytes / 1000).toFixed(0)} KB. Please try a smaller photo.`
      );
    }

    const dataUrl = await readBlobAsDataUrl(chosenBlob);
    return { blob: chosenBlob, dataUrl, width, height };
  } finally {
    cleanup();
  }
}
