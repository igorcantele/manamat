import { createWorker, PSM, type Worker } from 'tesseract.js';

export interface CardScanOcrOutput {
  rawText: string;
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

// Default card alignment box (centered 2.5 x 3.5 card inside frame)
export const DEFAULT_TITLE_STRIP: CropBoxNormalized = {
  x: 0.05,
  y: 0.035,
  w: 0.74,
  h: 0.125,
};

let workerPromise: Promise<Worker> | null = null;

async function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const worker = await createWorker('eng');
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      });
      return worker;
    })();
  }
  return workerPromise;
}

/**
 * Applies grayscale + contrast stretching (and optional inversion for light-on-dark MTG titles)
 * so Tesseract reads Magic card titles cleanly from webcam/phone photos.
 */
function preprocessTitleCanvas(
  source: HTMLCanvasElement,
  invert: boolean
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  const scale = Math.max(1, Math.min(3, 960 / Math.max(1, source.width)));
  out.width = Math.round(source.width * scale);
  out.height = Math.round(source.height * scale);

  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, out.width, out.height);

  const imgData = ctx.getImageData(0, 0, out.width, out.height);
  const d = imgData.data;

  // Compute min/max luminance for adaptive contrast stretch
  let minLum = 255;
  let maxLum = 0;
  const lums = new Uint8Array(out.width * out.height);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    lums[p] = lum;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
  }

  const range = Math.max(20, maxLum - minLum);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let norm = ((lums[p] - minLum) / range) * 255;
    // Gentle S-curve contrast boost without destroying thin serifs
    norm = norm < 128 ? (norm / 128) ** 1.25 * 128 : 255 - ((255 - norm) / 128) ** 1.25 * 128;
    const val = Math.max(0, Math.min(255, Math.round(invert ? 255 - norm : norm)));
    d[i] = val;
    d[i + 1] = val;
    d[i + 2] = val;
    d[i + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

function cropRegionFromSource(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  cardRect: CropBoxNormalized,
  subRect: CropBoxNormalized
): HTMLCanvasElement {
  const sx = Math.round((cardRect.x + cardRect.w * subRect.x) * srcW);
  const sy = Math.round((cardRect.y + cardRect.h * subRect.y) * srcH);
  const sw = Math.max(16, Math.round(cardRect.w * subRect.w * srcW));
  const sh = Math.max(16, Math.round(cardRect.h * subRect.h * srcH));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvas;
}

function extractCardPhotoDataUrl(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  cardRect: CropBoxNormalized
): string {
  const sx = Math.round(cardRect.x * srcW);
  const sy = Math.round(cardRect.y * srcH);
  const sw = Math.max(40, Math.round(cardRect.w * srcW));
  const sh = Math.max(56, Math.round(cardRect.h * srcH));

  // Scale down to keep custom photo cards lightweight in localStorage & WebSockets
  const maxW = 420;
  const scale = Math.min(1, maxW / sw);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

function parseCollectorHint(text: string): { setCode?: string; collectorNumber?: string } | undefined {
  // Modern M15+ bottom-left collector info: e.g. "0142  R\nCMM • EN" or "CMM EN 0142"
  const upper = text.toUpperCase();
  const numMatch = upper.match(/\b0?(\d{1,4})\b/);
  const setMatch = upper.match(/\b([A-Z0-9]{3})\s*[•·.\-\s]+(?:EN|FR|DE|ES|IT|JP|PT)\b/);
  if (setMatch && numMatch) {
    return {
      setCode: setMatch[1].toLowerCase(),
      collectorNumber: String(parseInt(numMatch[1], 10)),
    };
  }
  return undefined;
}

/**
 * Runs targeted in-browser Tesseract.js OCR on a camera frame or uploaded card image.
 * Crops the top title bar first (with automatic dark-frame inversion fallback) for fast, accurate matching.
 */
export async function scanCardFromSource(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  options?: {
    cardRect?: CropBoxNormalized;
    titleStrip?: CropBoxNormalized;
    onStatus?: (msg: string) => void;
  }
): Promise<CardScanOcrOutput> {
  const srcW =
    source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const srcH =
    source instanceof HTMLVideoElement ? source.videoHeight : source.height;

  const cardRect: CropBoxNormalized = options?.cardRect ?? { x: 0, y: 0, w: 1, h: 1 };
  const titleStrip: CropBoxNormalized = options?.titleStrip ?? DEFAULT_TITLE_STRIP;

  options?.onStatus?.('Loading local OCR engine...');
  const worker = await getOcrWorker();

  options?.onStatus?.('Reading card title bar...');
  const rawTitleCanvas = cropRegionFromSource(source, srcW, srcH, cardRect, titleStrip);
  const fullPhotoDataUrl = extractCardPhotoDataUrl(source, srcW, srcH, cardRect);

  // Pass 1: Standard contrast-enhanced grayscale (best for classic/white/multicolor/green/blue/red frames)
  const normalCanvas = preprocessTitleCanvas(rawTitleCanvas, false);
  const pass1 = await worker.recognize(normalCanvas);
  let bestText = pass1.data.text.trim();
  let bestConfidence = pass1.data.confidence;
  let bestPreview = normalCanvas.toDataURL('image/png');

  // Pass 2: If low confidence or very short text, try inverted (great for white-on-black promo/Showcase frames)
  const alphaLen = bestText.replace(/[^A-Za-z]/g, '').length;
  if (bestConfidence < 62 || alphaLen < 4) {
    options?.onStatus?.('Retrying dark-frame contrast pass...');
    const invertedCanvas = preprocessTitleCanvas(rawTitleCanvas, true);
    const pass2 = await worker.recognize(invertedCanvas);
    const alphaLen2 = pass2.data.text.replace(/[^A-Za-z]/g, '').length;
    if (
      (alphaLen2 >= 4 && pass2.data.confidence > bestConfidence + 5) ||
      (alphaLen < 4 && alphaLen2 > alphaLen)
    ) {
      bestText = pass2.data.text.trim();
      bestConfidence = pass2.data.confidence;
      bestPreview = invertedCanvas.toDataURL('image/png');
    }
  }

  // Pass 3: If still nothing readable (e.g. photo wasn't aligned tightly to the guide), scan top 35% broadly
  if (bestText.replace(/[^A-Za-z]/g, '').length < 3) {
    options?.onStatus?.('Scanning wider card header...');
    const widerCanvas = cropRegionFromSource(source, srcW, srcH, cardRect, {
      x: 0.02,
      y: 0.01,
      w: 0.96,
      h: 0.32,
    });
    const wideProcessed = preprocessTitleCanvas(widerCanvas, false);
    const pass3 = await worker.recognize(wideProcessed);
    if (pass3.data.text.replace(/[^A-Za-z]/g, '').length > bestText.replace(/[^A-Za-z]/g, '').length) {
      bestText = pass3.data.text.trim();
      bestConfidence = pass3.data.confidence;
      bestPreview = wideProcessed.toDataURL('image/png');
    }
  }

  // Optional collector strip pass for printing precision (only if card is full height)
  let collectorHint: { setCode?: string; collectorNumber?: string } | undefined;
  try {
    const bottomLeft = cropRegionFromSource(source, srcW, srcH, cardRect, {
      x: 0.03,
      y: 0.9,
      w: 0.45,
      h: 0.09,
    });
    const bottomInv = preprocessTitleCanvas(bottomLeft, true);
    const colRes = await worker.recognize(bottomInv);
    collectorHint = parseCollectorHint(colRes.data.text);
  } catch {
    // ignore collector strip errors
  }

  return {
    rawText: bestText,
    confidence: Math.round(bestConfidence),
    titlePreviewUrl: bestPreview,
    fullPhotoDataUrl,
    collectorHint,
  };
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
