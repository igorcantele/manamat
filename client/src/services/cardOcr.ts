import { createWorker, PSM, type Worker } from 'tesseract.js';

export interface CardScanOcrOutput {
  rawText: string;
  extraLines: string[];
  confidence: number;
  titlePreviewUrl: string;
  fullPhotoDataUrl: string;
  collectorHint?: {
    setCode?: string;
    collectorNumber?: string;
  };
}

export interface CropBoxNormalized {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

// Title bar region inside a tightly framed MTG card
export const DEFAULT_TITLE_STRIP: CropBoxNormalized = {
  x: 0.05,
  y: 0.035,
  w: 0.74,
  h: 0.12,
};

let workerPromise: Promise<Worker> | null = null;

async function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const worker = await createWorker('eng');
      return worker;
    })();
  }
  return workerPromise;
}

/**
 * Computes Otsu's optimal global binarization threshold on grayscale luminance values.
 * Dramatically cleans up Magic's textured parchment/metallic title bars into crisp black-on-white text.
 */
function computeOtsuThreshold(lums: Uint8Array): number {
  const hist = new Int32Array(256);
  for (let i = 0; i < lums.length; i++) hist[lums[i]]++;

  const total = lums.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }
  return threshold;
}

/**
 * Upscales, normalizes contrast, optionally applies Otsu binarization, and adds a clean
 * 24px pure-white border (Tesseract reads single lines MUCH more accurately with white padding!).
 */
function preprocessForOcr(
  source: HTMLCanvasElement,
  options: { invert?: boolean; binarize?: boolean; targetWidth?: number }
): HTMLCanvasElement {
  const targetWidth = options.targetWidth ?? 900;
  const scale = Math.max(1, Math.min(3.5, targetWidth / Math.max(1, source.width)));
  const scaledW = Math.round(source.width * scale);
  const scaledH = Math.round(source.height * scale);
  const pad = 24;

  const out = document.createElement('canvas');
  out.width = scaledW + pad * 2;
  out.height = scaledH + pad * 2;

  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, pad, pad, scaledW, scaledH);

  const imgData = ctx.getImageData(pad, pad, scaledW, scaledH);
  const d = imgData.data;

  const pixelCount = scaledW * scaledH;
  const lums = new Uint8Array(pixelCount);
  let minLum = 255;
  let maxLum = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    lums[p] = lum;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
  }

  const range = Math.max(20, maxLum - minLum);
  const normalized = new Uint8Array(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    let val = Math.round(((lums[p] - minLum) / range) * 255);
    if (options.invert) val = 255 - val;
    normalized[p] = val;
  }

  if (options.binarize) {
    const thresh = computeOtsuThreshold(normalized);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const v = normalized[p] >= thresh ? 255 : 0;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
  } else {
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const v = normalized[p];
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
  }

  ctx.putImageData(imgData, pad, pad);
  return out;
}

function cropNormalized(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  rect: CropBoxNormalized
): HTMLCanvasElement {
  const sx = Math.max(0, Math.min(srcW - 16, Math.round(rect.x * srcW)));
  const sy = Math.max(0, Math.min(srcH - 16, Math.round(rect.y * srcH)));
  const sw = Math.max(16, Math.min(srcW - sx, Math.round(rect.w * srcW)));
  const sh = Math.max(16, Math.min(srcH - sy, Math.round(rect.h * srcH)));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvas;
}

function extractPhotoDataUrl(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  rect: CropBoxNormalized,
  maxW = 640
): string {
  const sx = Math.max(0, Math.round(rect.x * srcW));
  const sy = Math.max(0, Math.round(rect.y * srcH));
  const sw = Math.max(40, Math.min(srcW - sx, Math.round(rect.w * srcW)));
  const sh = Math.max(40, Math.min(srcH - sy, Math.round(rect.h * srcH)));

  const scale = Math.min(1, maxW / sw);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

function scoreOcrTitle(text: string, confidence: number): number {
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  const junk = (text.match(/[^\p{L}0-9\s,'\-]/gu) ?? []).length;
  if (letters < 3) return -100;
  return confidence + Math.min(letters, 24) * 2.5 - junk * 8;
}

function parseCollectorHint(text: string): { setCode?: string; collectorNumber?: string } | undefined {
  const upper = text.toUpperCase();
  const numMatch = upper.match(/\b0?(\d{1,4})\b/);
  const setMatch = upper.match(/\b([A-Z0-9]{3})\s*[•·.\-\s]+(?:EN|IT|FR|DE|ES|JP|PT)\b/);
  if (setMatch && numMatch) {
    return {
      setCode: setMatch[1].toLowerCase(),
      collectorNumber: String(parseInt(numMatch[1], 10)),
    };
  }
  return undefined;
}

/**
 * Runs a single-line focused OCR pass (Otsu normal + Otsu inverted + grayscale fallback)
 * on a tightly cropped title strip (either from the pixel-mapped live camera guide OR user manual drag-box).
 */
export async function scanTitleBoxFromSource(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  titleRect: CropBoxNormalized,
  options?: {
    cardRect?: CropBoxNormalized;
    onStatus?: (msg: string) => void;
  }
): Promise<CardScanOcrOutput> {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  const cardRect = options?.cardRect ?? { x: 0, y: 0, w: 1, h: 1 };

  options?.onStatus?.('Loading local OCR engine...');
  const worker = await getOcrWorker();
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });

  options?.onStatus?.('Reading card title...');
  const rawCrop = cropNormalized(source, srcW, srcH, titleRect);
  const fullPhotoDataUrl = extractPhotoDataUrl(source, srcW, srcH, cardRect, 640);

  const passes = [
    { label: 'Reading card title (clean threshold)...', opts: { binarize: true, invert: false } },
    { label: 'Trying dark-frame pass...', opts: { binarize: true, invert: true } },
    { label: 'Trying soft-contrast pass...', opts: { binarize: false, invert: false } },
  ];

  let bestText = '';
  let bestConf = 0;
  let bestScore = -999;
  let bestPreview = '';
  const extraLines: string[] = [];

  for (let i = 0; i < passes.length; i++) {
    const pass = passes[i];
    if (i > 0 && bestScore >= 95) break; // Already high confidence clean title!
    options?.onStatus?.(pass.label);
    const canvas = preprocessForOcr(rawCrop, pass.opts);
    const res = await worker.recognize(canvas);
    const text = res.data.text.trim();
    const conf = Math.round(res.data.confidence);
    const sc = scoreOcrTitle(text, conf);

    if (text.length >= 3) extraLines.push(text);
    if (sc > bestScore || !bestPreview) {
      bestScore = sc;
      bestText = text;
      bestConf = conf;
      bestPreview = canvas.toDataURL('image/png');
    }
  }

  // Optional collector strip if we have a full card box
  let collectorHint: { setCode?: string; collectorNumber?: string } | undefined;
  try {
    const colRect: CropBoxNormalized = {
      x: cardRect.x + cardRect.w * 0.03,
      y: cardRect.y + cardRect.h * 0.89,
      w: cardRect.w * 0.48,
      h: cardRect.h * 0.1,
    };
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const colCrop = cropNormalized(source, srcW, srcH, colRect);
    const colProc = preprocessForOcr(colCrop, { binarize: true, invert: true, targetWidth: 640 });
    const colRes = await worker.recognize(colProc);
    collectorHint = parseCollectorHint(colRes.data.text);
  } catch {
    // ignore
  }

  return {
    rawText: bestText,
    extraLines,
    confidence: bestConf,
    titlePreviewUrl: bestPreview,
    fullPhotoDataUrl,
    collectorHint,
  };
}

/**
 * Smart OCR for uploaded or phone-snapped photos where the card may have table/desk background around it.
 * Combines a direct top-title pass (for tightly cropped scans) AND a broader upper-frame sparse-text scan
 * (for real desk photos with margins!).
 */
export async function scanUploadedPhoto(
  img: HTMLImageElement,
  options?: {
    marginPct?: number;
    onStatus?: (msg: string) => void;
  }
): Promise<CardScanOcrOutput> {
  const m = Math.max(0, Math.min(0.3, (options?.marginPct ?? 0) / 100));
  const cardRect: CropBoxNormalized = {
    x: m,
    y: m,
    w: Math.max(0.4, 1 - m * 2),
    h: Math.max(0.4, 1 - m * 2),
  };

  // Pass A: Direct title strip assuming card fills frame (great for tight photos/screenshots)
  const tightTitleRect: CropBoxNormalized = {
    x: cardRect.x + cardRect.w * DEFAULT_TITLE_STRIP.x,
    y: cardRect.y + cardRect.h * DEFAULT_TITLE_STRIP.y,
    w: cardRect.w * DEFAULT_TITLE_STRIP.w,
    h: cardRect.h * DEFAULT_TITLE_STRIP.h,
  };

  const direct = await scanTitleBoxFromSource(img, tightTitleRect, {
    cardRect,
    onStatus: options?.onStatus,
  });

  // Pass B: If direct crop had weak/empty text (common when a card sits on a desk with background around it!),
  // scan the upper 60% of the full photo using PSM.AUTO / SPARSE_TEXT so we pick up the title wherever it is!
  const directScore = scoreOcrTitle(direct.rawText, direct.confidence);
  if (directScore < 92) {
    options?.onStatus?.('Scanning full photo for card title...');
    const worker = await getOcrWorker();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });

    const upperRegion = cropNormalized(img, img.width, img.height, {
      x: 0.02,
      y: 0.02,
      w: 0.96,
      h: 0.58,
    });
    const procUpper = preprocessForOcr(upperRegion, {
      binarize: false,
      invert: false,
      targetWidth: 1100,
    });
    const res = await worker.recognize(procUpper);
    const lines = res.data.text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => (l.match(/\p{L}/gu) ?? []).length >= 3);

    if (lines.length > 0) {
      const topLine = lines[0];
      const combinedExtras = [...direct.extraLines, ...lines.slice(0, 6)];
      const betterThanDirect =
        scoreOcrTitle(topLine, res.data.confidence) > directScore ||
        (direct.rawText.match(/\p{L}/gu) ?? []).length < 4;

      return {
        ...direct,
        rawText: betterThanDirect ? topLine : direct.rawText,
        extraLines: combinedExtras,
        confidence: betterThanDirect ? Math.round(res.data.confidence) : direct.confidence,
        titlePreviewUrl: betterThanDirect
          ? procUpper.toDataURL('image/jpeg', 0.75)
          : direct.titlePreviewUrl,
      };
    }
  }

  return direct;
}

export function loadImageFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}
