import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Camera,
  Upload,
  Sparkles,
  Check,
  Search,
  RefreshCw,
  Image as ImageIcon,
  Plus,
  Minus,
  Layers,
  AlertCircle,
  SwitchCamera,
  SlidersHorizontal,
} from 'lucide-react';
import type { CardDefinition, DeckBoard } from '@shared/types';
import { makeId } from '@shared/tableEngine';
import {
  DEFAULT_TITLE_STRIP,
  loadImageFile,
  scanCardFromSource,
  type CropBoxNormalized,
} from '../../services/cardOcr';
import {
  fetchCardPrintings,
  matchScannedCard,
  searchScryfallCards,
} from '../../services/scryfall';

interface CardScannerPanelProps {
  onAddCard: (card: CardDefinition, quantity: number, board: DeckBoard) => void;
  recentAdds: Array<{ card: CardDefinition; quantity: number; board: DeckBoard; addedAt: number }>;
}

interface PendingScanResult {
  id: string;
  rawText: string;
  confidence: number;
  titlePreviewUrl: string;
  fullPhotoDataUrl: string;
  selectedCard: CardDefinition | null;
  candidates: CardDefinition[];
  queryText: string;
  quantity: number;
  board: DeckBoard;
  customCardName: string;
}

export const CardScannerPanel: React.FC<CardScannerPanelProps> = ({
  onAddCard,
  recentAdds,
}) => {
  const [mode, setMode] = useState<'camera' | 'upload'>('camera');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [framePreset, setFramePreset] = useState<'tight' | 'desk'>('tight');

  // Upload crop adjustment (when user uploads a photo with margins)
  const [uploadMargin, setUploadMargin] = useState<number>(0); // 0% to 25% inset

  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<string>('');
  const [queue, setQueue] = useState<PendingScanResult[]>([]);
  const [activeScanId, setActiveScanId] = useState<string | null>(null);

  // Quick-fix manual search inside confirmation pane
  const [manualSearching, setManualSearching] = useState(false);
  const [printings, setPrintings] = useState<CardDefinition[]>([]);
  const [loadingPrintings, setLoadingPrintings] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCamInputRef = useRef<HTMLInputElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const activeScan = queue.find((item) => item.id === activeScanId) ?? queue[0] ?? null;

  // Compute the normalized card guide rect inside the 16:9 / 4:3 video frame
  const getCameraCardRect = useCallback((): CropBoxNormalized => {
    const video = videoRef.current;
    const vw = video?.videoWidth || 1280;
    const vh = video?.videoHeight || 720;
    const targetHeightFraction = framePreset === 'tight' ? 0.84 : 0.64;
    const cardH = vh * targetHeightFraction;
    const cardW = cardH * (63 / 88);
    const wNorm = Math.min(0.92, cardW / vw);
    const hNorm = Math.min(0.92, targetHeightFraction);
    return {
      x: (1 - wNorm) / 2,
      y: (1 - hNorm) / 2,
      w: wNorm,
      h: hNorm,
    };
  }, [framePreset]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access is not available in this browser context. Use "Upload Photos" instead!'
      );
      return;
    }
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Permission denied';
      setCameraError(
        `Could not start camera (${msg}). You can grant camera permission or switch to "Upload Photos".`
      );
    }
  }, [facingMode, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Restart camera cleanly when switching front/rear while active
  useEffect(() => {
    if (cameraActive && mode === 'camera') {
      void startCamera();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facingMode]);

  const processOcrAndMatch = async (
    source: HTMLVideoElement | HTMLImageElement,
    cardRect: CropBoxNormalized
  ): Promise<PendingScanResult> => {
    const ocr = await scanCardFromSource(source, {
      cardRect,
      titleStrip: DEFAULT_TITLE_STRIP,
      onStatus: setScanStatus,
    });
    setScanStatus('Matching against Scryfall database...');
    const matched = await matchScannedCard(ocr.rawText, ocr.collectorHint);

    return {
      id: makeId('scan'),
      rawText: ocr.rawText,
      confidence: ocr.confidence,
      titlePreviewUrl: ocr.titlePreviewUrl,
      fullPhotoDataUrl: ocr.fullPhotoDataUrl,
      selectedCard: matched.bestMatch,
      candidates: matched.candidates,
      queryText: matched.queryUsed || ocr.rawText.split('\n')[0] || '',
      quantity: 1,
      board: 'main',
      customCardName: matched.queryUsed || ocr.rawText.split('\n')[0] || 'Custom Card',
    };
  };

  const handleCaptureCamera = async () => {
    const video = videoRef.current;
    if (!video || !cameraActive || scanning) return;
    setScanning(true);
    setPrintings([]);
    try {
      const rect = getCameraCardRect();
      const result = await processOcrAndMatch(video, rect);
      setQueue((prev) => [result, ...prev]);
      setActiveScanId(result.id);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setScanning(false);
      setScanStatus('');
    }
  };

  // Spacebar shortcut while camera is active
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        mode === 'camera' &&
        cameraActive &&
        !scanning &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        void handleCaptureCamera();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, cameraActive, scanning]);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0 || scanning) return;
    setScanning(true);
    setPrintings([]);
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    try {
      const m = uploadMargin / 100;
      const cardRect: CropBoxNormalized = {
        x: m,
        y: m,
        w: Math.max(0.4, 1 - m * 2),
        h: Math.max(0.4, 1 - m * 2),
      };
      for (let i = 0; i < list.length; i++) {
        setScanStatus(`Scanning photo ${i + 1} of ${list.length}...`);
        const img = await loadImageFile(list[i]);
        const result = await processOcrAndMatch(img, cardRect);
        setQueue((prev) => [...prev, result]);
        if (i === 0 && !activeScanId) {
          setActiveScanId(result.id);
        }
      }
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Failed to scan uploaded image');
    } finally {
      setScanning(false);
      setScanStatus('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateActiveScan = (updater: (item: PendingScanResult) => PendingScanResult) => {
    if (!activeScan) return;
    setQueue((prev) => prev.map((it) => (it.id === activeScan.id ? updater(it) : it)));
  };

  const handleManualQuerySearch = async (query: string) => {
    if (!activeScan) return;
    updateActiveScan((it) => ({ ...it, queryText: query }));
    setPrintings([]);

    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setManualSearching(true);
    try {
      const cards = await searchScryfallCards(trimmed, controller.signal);
      if (!controller.signal.aborted) {
        updateActiveScan((it) => ({
          ...it,
          candidates: cards.slice(0, 10),
          selectedCard: cards[0] ?? it.selectedCard,
        }));
      }
    } catch {
      // aborted or not found
    } finally {
      if (!controller.signal.aborted) setManualSearching(false);
    }
  };

  const handleLoadPrintings = async () => {
    if (!activeScan?.selectedCard) return;
    setLoadingPrintings(true);
    try {
      const list = await fetchCardPrintings(activeScan.selectedCard.name);
      setPrintings(list);
    } finally {
      setLoadingPrintings(false);
    }
  };

  const removeActiveFromQueue = () => {
    if (!activeScan) return;
    const remaining = queue.filter((q) => q.id !== activeScan.id);
    setQueue(remaining);
    setActiveScanId(remaining[0]?.id ?? null);
    setPrintings([]);
  };

  const handleConfirmAdd = () => {
    if (!activeScan?.selectedCard) return;
    onAddCard(activeScan.selectedCard, activeScan.quantity, activeScan.board);
    removeActiveFromQueue();
  };

  const handleAddRawPhotoCard = () => {
    if (!activeScan) return;
    const customCard: CardDefinition = {
      id: makeId('photo'),
      name: activeScan.customCardName.trim() || 'Scanned Photo Card',
      manaCost: '',
      cmc: 0,
      typeLine: 'Custom Photo Card',
      oracleText: 'Added directly from scanned card photo.',
      colors: [],
      colorIdentity: [],
      imageUrl: activeScan.fullPhotoDataUrl,
      artCropUrl: activeScan.fullPhotoDataUrl,
      isCustomPhoto: true,
    };
    onAddCard(customCard, activeScan.quantity, activeScan.board);
    removeActiveFromQueue();
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left column: Camera / Photo Upload */}
      <div className="lg:col-span-6 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setMode('camera')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'camera'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Live Camera
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('upload');
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'upload'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Photos
            </button>
          </div>
          <span className="hidden sm:inline text-[11px] text-emerald-400 font-medium pr-2">
            100% Free In-Browser OCR · No API Key
          </span>
        </div>

        {cameraError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{cameraError}</span>
          </div>
        )}

        {mode === 'camera' ? (
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
            <div className="relative aspect-[3/4] max-h-[60dvh] sm:aspect-video sm:max-h-none w-full bg-slate-950 flex items-center justify-center overflow-hidden">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-full w-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
              />

              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <div className="rounded-full bg-amber-500/15 p-4 text-amber-400">
                    <Camera className="h-8 w-8" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-100">
                      Scan Physical Cards With Your Camera
                    </h4>
                    <p className="mt-1 max-w-sm text-xs text-slate-400">
                      Hold a Magic card inside the amber frame so its title bar sits in the top highlight strip, then click Capture (or press Space).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition shadow-lg shadow-amber-500/20"
                  >
                    Start Camera
                  </button>
                </div>
              )}

              {/* Card Alignment Guide Overlay */}
              {cameraActive && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className="relative rounded-xl border-2 border-amber-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.55)]"
                    style={{
                      height: framePreset === 'tight' ? '84%' : '64%',
                      aspectRatio: '63 / 88',
                    }}
                  >
                    {/* Highlighted Title Bar Zone */}
                    <div
                      className="absolute rounded border border-dashed border-emerald-400 bg-emerald-400/15"
                      style={{
                        left: `${DEFAULT_TITLE_STRIP.x * 100}%`,
                        top: `${DEFAULT_TITLE_STRIP.y * 100}%`,
                        width: `${DEFAULT_TITLE_STRIP.w * 100}%`,
                        height: `${DEFAULT_TITLE_STRIP.h * 100}%`,
                      }}
                    >
                      <span className="absolute -top-4 left-0 text-[9px] font-bold uppercase tracking-wider text-emerald-300 drop-shadow">
                        Align Card Name Here
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {scanning && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 backdrop-blur-xs">
                  <RefreshCw className="h-6 w-6 animate-spin text-amber-400" />
                  <span className="text-xs font-semibold text-amber-200">{scanStatus}</span>
                </div>
              )}
            </div>

            {/* Camera toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/90 p-3">
              <div className="flex items-center gap-1.5">
                {cameraActive ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleCaptureCamera()}
                      disabled={scanning}
                      className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Capture & Scan (Space)
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="rounded-lg border border-slate-700 px-2.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Stop
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    Enable Camera
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFramePreset((p) => (p === 'tight' ? 'desk' : 'tight'))
                  }
                  className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                  title="Toggle guide size"
                >
                  Frame: {framePreset === 'tight' ? 'Close-up' : 'Desk'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((f) => (f === 'environment' ? 'user' : 'environment'))
                  }
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                  title="Flip camera"
                >
                  <SwitchCamera className="h-3.5 w-3.5" />
                  Flip
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Photo Upload Dropzone */
          <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFilesSelected(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-700 bg-slate-950/60 p-8 text-center transition hover:border-amber-500/70 hover:bg-slate-900/80"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => void handleFilesSelected(e.target.files)}
              />
              {scanning ? (
                <>
                  <RefreshCw className="h-8 w-8 animate-spin text-amber-400" />
                  <p className="text-sm font-semibold text-amber-200">{scanStatus}</p>
                </>
              ) : (
                <>
                  <div className="rounded-full bg-amber-500/15 p-3.5 text-amber-400">
                    <Upload className="h-7 w-7" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-100">
                      Drop card photos here or click to browse
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Select one or multiple card photos (JPG, PNG, WebP). Best results when the card fills most of the frame upright.
                    </p>
                  </div>
                </>
              )}
            </div>

            {/* Native mobile camera photo fallback button (razor-sharp autofocus on iOS/Android) */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <input
                ref={nativeCamInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void handleFilesSelected(e.target.files)}
              />
              <div className="text-xs">
                <div className="font-semibold text-slate-200">On a phone?</div>
                <div className="text-[11px] text-slate-400">
                  Use your phone's native camera for crisp autofocus on card titles.
                </div>
              </div>
              <button
                type="button"
                disabled={scanning}
                onClick={() => nativeCamInputRef.current?.click()}
                className="shrink-0 flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" />
                Snap Photo
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 text-slate-300">
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
                Photo background margin crop: <strong>{uploadMargin}%</strong>
              </span>
              <input
                type="range"
                min={0}
                max={24}
                step={2}
                value={uploadMargin}
                onChange={(e) => setUploadMargin(Number(e.target.value))}
                className="w-36 accent-amber-500"
              />
            </div>
          </div>
        )}

        {/* Recently scanned strip */}
        {recentAdds.length > 0 && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Added This Session ({recentAdds.reduce((s, r) => s + r.quantity, 0)} cards)
            </h4>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {recentAdds.slice(0, 10).map((item) => (
                <div
                  key={`${item.card.id}-${item.addedAt}`}
                  className="flex shrink-0 items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/80 p-1.5 pr-2.5"
                >
                  <img
                    src={item.card.imageUrl}
                    alt={item.card.name}
                    className="h-10 w-7 rounded object-cover"
                  />
                  <div className="text-[11px]">
                    <div className="font-semibold text-slate-200 max-w-[110px] truncate">
                      {item.quantity}× {item.card.name}
                    </div>
                    <div className="text-[10px] text-slate-500 capitalize">{item.board}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right column: Confirm / Quick-Fix Picker */}
      <div className="lg:col-span-6 flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            Scan Confirmation Picker
            {queue.length > 0 && (
              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                {queue.length} pending
              </span>
            )}
          </h3>
          {queue.length > 1 && (
            <div className="flex gap-1 overflow-x-auto">
              {queue.map((q, idx) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setActiveScanId(q.id);
                    setPrintings([]);
                  }}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    q.id === activeScan?.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  #{idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>

        {!activeScan ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-800 py-14 text-center text-slate-500">
            <ImageIcon className="h-8 w-8 text-slate-600" />
            <p className="text-xs font-medium text-slate-400">
              Take a picture or drop card photos on the left
            </p>
            <p className="max-w-xs text-[11px] text-slate-500">
              We read the card title locally in your browser using OCR and instantly match the crisp high-res card from Scryfall.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* OCR Diagnostic Strip */}
            <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <img
                src={activeScan.titlePreviewUrl}
                alt="Cropped title"
                className="h-9 max-w-[150px] rounded border border-slate-700 bg-white object-contain"
              />
              <div className="min-w-0 flex-1 text-[11px]">
                <div className="text-slate-400">
                  OCR Read ({activeScan.confidence}% conf):{' '}
                  <span className="font-mono text-amber-200">
                    {activeScan.rawText.replace(/\n/g, ' ') || '(none)'}
                  </span>
                </div>
                {/* Quick-fix search input */}
                <div className="relative mt-1.5">
                  <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={activeScan.queryText}
                    onChange={(e) => void handleManualQuerySearch(e.target.value)}
                    placeholder="Quick-fix card name if OCR missed a letter..."
                    className="w-full rounded-md border border-slate-700 bg-slate-900 py-1 pr-2 pl-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                  {manualSearching && (
                    <RefreshCw className="absolute top-1/2 right-2 h-3 w-3 -translate-y-1/2 animate-spin text-amber-400" />
                  )}
                </div>
              </div>
            </div>

            {/* Matched Card + Controls */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5 flex flex-col items-center gap-2">
                {activeScan.selectedCard ? (
                  <img
                    src={activeScan.selectedCard.imageUrl}
                    alt={activeScan.selectedCard.name}
                    className="aspect-[63/88] w-full max-w-[195px] rounded-[5%] border border-amber-500/40 object-cover shadow-xl"
                  />
                ) : (
                  <div className="relative aspect-[63/88] w-full max-w-[195px] overflow-hidden rounded-xl border border-slate-700">
                    <img
                      src={activeScan.fullPhotoDataUrl}
                      alt="Captured photo"
                      className="h-full w-full object-cover opacity-80"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-black/80 p-2 text-center text-[11px] text-amber-200">
                      No exact Scryfall match yet — type above or add raw photo
                    </div>
                  </div>
                )}

                {activeScan.selectedCard && (
                  <button
                    type="button"
                    onClick={() => void handleLoadPrintings()}
                    disabled={loadingPrintings}
                    className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                  >
                    <Layers className="h-3 w-3" />
                    {loadingPrintings ? 'Loading prints...' : 'Switch Art / Edition'}
                  </button>
                )}
              </div>

              <div className="sm:col-span-7 flex flex-col justify-between gap-3">
                <div>
                  {activeScan.selectedCard ? (
                    <>
                      <h4 className="text-base font-bold text-slate-100">
                        {activeScan.selectedCard.name}
                      </h4>
                      <p className="text-xs text-amber-300/90">
                        {activeScan.selectedCard.typeLine}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {activeScan.selectedCard.setCode?.toUpperCase()} #
                        {activeScan.selectedCard.collectorNumber}
                      </p>
                    </>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="text-xs text-slate-300">
                        Couldn't auto-match from the scan. Type the card name in the box above, or save your photo directly as a custom card:
                      </p>
                      <input
                        type="text"
                        value={activeScan.customCardName}
                        onChange={(e) =>
                          updateActiveScan((it) => ({ ...it, customCardName: e.target.value }))
                        }
                        placeholder="Custom card name..."
                        className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                      />
                    </div>
                  )}

                  {/* Quantity & Board controls */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <div className="flex items-center rounded-lg border border-slate-700 bg-slate-950">
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveScan((it) => ({
                            ...it,
                            quantity: Math.max(1, it.quantity - 1),
                          }))
                        }
                        className="p-1.5 text-slate-300 hover:text-white"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-bold text-slate-100">
                        {activeScan.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveScan((it) => ({
                            ...it,
                            quantity: Math.min(20, it.quantity + 1),
                          }))
                        }
                        className="p-1.5 text-slate-300 hover:text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <select
                      value={activeScan.board}
                      onChange={(e) =>
                        updateActiveScan((it) => ({
                          ...it,
                          board: e.target.value as DeckBoard,
                        }))
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                    >
                      <option value="main">Mainboard</option>
                      <option value="commander">Commander</option>
                      <option value="sideboard">Sideboard</option>
                    </select>
                  </div>
                </div>

                {/* Confirm actions */}
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    disabled={!activeScan.selectedCard}
                    onClick={handleConfirmAdd}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                  >
                    <Check className="h-4 w-4" />
                    Add to Deck
                  </button>

                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={handleAddRawPhotoCard}
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-700"
                    >
                      Use Raw Photo Instead
                    </button>
                    <button
                      type="button"
                      onClick={removeActiveFromQueue}
                      className="rounded-lg border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-400 hover:bg-red-950/50 hover:text-red-300"
                    >
                      Skip
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Printings picker (when toggled) */}
            {printings.length > 0 && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2">
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Pick exact edition / artwork ({printings.length}):</span>
                  <button
                    type="button"
                    onClick={() => setPrintings([])}
                    className="text-slate-500 hover:text-slate-200"
                  >
                    Close
                  </button>
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {printings.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        updateActiveScan((it) => ({ ...it, selectedCard: p }));
                        setPrintings([]);
                      }}
                      className={`shrink-0 rounded border p-0.5 transition ${
                        activeScan.selectedCard?.id === p.id
                          ? 'border-amber-400 ring-1 ring-amber-400'
                          : 'border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="h-20 w-14 rounded object-cover"
                      />
                      <div className="mt-0.5 text-center text-[9px] font-semibold uppercase text-slate-300">
                        {p.setCode}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Alternative Scryfall Candidates */}
            {activeScan.candidates.length > 1 && (
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Other Possible Matches (click to select)
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {activeScan.candidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        updateActiveScan((it) => ({ ...it, selectedCard: cand }));
                        setPrintings([]);
                      }}
                      className={`group flex w-20 shrink-0 flex-col items-center rounded-lg border p-1 transition ${
                        activeScan.selectedCard?.id === cand.id
                          ? 'border-amber-400 bg-amber-500/10'
                          : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                      }`}
                    >
                      <img
                        src={cand.imageUrl}
                        alt={cand.name}
                        className="aspect-[63/88] w-full rounded object-cover"
                      />
                      <span className="mt-1 w-full truncate text-center text-[10px] text-slate-300">
                        {cand.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
