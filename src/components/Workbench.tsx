"use client";

import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  Camera,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Circle,
  Clock3,
  Download,
  FileImage,
  Flag,
  FolderOpen,
  ImagePlus,
  LoaderCircle,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
  Zap,
  CloudUpload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import ImageZoomViewer, { type ViewerMode } from "@/components/ImageZoomViewer";
import { compressImage } from "@/utils/imageCompress";
import type {
  AnalysisItem,
  AnalyzeResponse,
  ApiErrorResponse,
  DecisionFilter,
  RunDirection,
} from "@/types/triple-jump";

const STORAGE_KEY = "triple-jump-workbench:v1";
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);
const FILTERS: { id: DecisionFilter; label: string }[] = [
  { id: "all", label: "すべて" },
  { id: "valid", label: "VALID" },
  { id: "foul", label: "FOUL" },
  { id: "undetected", label: "未検出" },
  { id: "flagged", label: "要確認" },
];

type SavedReview = Record<string, { flagged: boolean; note: string }>;
type BackendState = "checking" | "online" | "offline";

function getStorageKey(file: File) {
  return file.name;
}

function getDecision(result: AnalyzeResponse | null): "VALID" | "FOUL" | "PARTIAL" | "NOT DETECTED" | null {
  if (!result) return null;
  if (result.metrics?.is_foul === true) return "FOUL";
  if (result.partial) return "PARTIAL";
  if (!result.detected) return "NOT DETECTED";
  return "VALID";
}

function decisionClass(decision: string | null) {
  switch (decision) {
    case "VALID": return "decision-valid";
    case "FOUL": return "decision-foul";
    case "PARTIAL": return "decision-partial";
    case "NOT DETECTED": return "decision-neutral";
    default: return "decision-neutral";
  }
}

function formatDistance(distance: number | null | undefined) {
  return typeof distance === "number" && Number.isFinite(distance) ? `${distance.toFixed(1)} cm` : "—";
}

function editableTarget(target: EventTarget | null) {
  return target instanceof HTMLElement
    && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

function readSavedReview(): SavedReview {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as SavedReview : {};
  } catch {
    return {};
  }
}

function saveReview(items: AnalysisItem[]) {
  const review = Object.fromEntries(items.map((item) => [
    item.storageKey,
    { flagged: item.flagged, note: item.note },
  ]));
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(review));
}

function collectDroppedFiles(items: DataTransferItemList): Promise<File[]> {
  const entries = Array.from(items)
    .map((item) => item.webkitGetAsEntry())
    .filter((entry): entry is FileSystemEntry => entry !== null);

  const getEntryFiles = async (entry: FileSystemEntry): Promise<File[]> => {
    if (entry.isFile) {
      return new Promise((resolve) => (entry as FileSystemFileEntry).file((file) => resolve([file]), () => resolve([])));
    }
    if (!entry.isDirectory) return [];
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const children: FileSystemEntry[] = [];
    while (true) {
      const batch = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries(resolve, () => resolve([])));
      if (batch.length === 0) break;
      children.push(...batch);
    }
    return (await Promise.all(children.map(getEntryFiles))).flat();
  };

  if (entries.length === 0) {
    return Promise.resolve(Array.from(items).map((item) => item.getAsFile()).filter((file): file is File => file !== null));
  }
  return Promise.all(entries.map(getEntryFiles)).then((files) => files.flat());
}

export default function Workbench() {
  const [items, setItems] = useState<AnalysisItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [direction, setDirection] = useState<RunDirection>("auto");
  const [includeTopdown, setIncludeTopdown] = useState(true);
  const [viewerMode, setViewerMode] = useState<ViewerMode>("parallel");
  const [filter, setFilter] = useState<DecisionFilter>("all");
  const [backendState, setBackendState] = useState<BackendState>("checking");
  const [backendMessage, setBackendMessage] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [concurrency, setConcurrency] = useState(2);
  const [isDragging, setIsDragging] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [clipboardMessage, setClipboardMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef(items);
  const runningRef = useRef(false);

  useEffect(() => { itemRefs.current = items; }, [items]);
  useEffect(() => {
    if (typeof window !== "undefined" && items.length) saveReview(items);
  }, [items]);
  useEffect(() => {
    if (folderInputRef.current) {
      (folderInputRef.current as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
      folderInputRef.current.setAttribute("webkitdirectory", "");
    }
  }, []);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const resultsCount = items.filter((item) => item.status === "complete" || item.status === "error").length;
  const completedCount = items.filter((item) => item.status === "complete").length;
  const progress = items.length ? Math.round((resultsCount / items.length) * 100) : 0;
  const hasRunnableItems = items.some((item) => item.status === "queued" || item.status === "error");
  const hasExportableResults = completedCount > 0;

  const checkHealth = useCallback(async () => {
    setBackendState("checking");
    setBackendMessage("");
    try {
      const response = await fetch("/api/health", { cache: "no-store" });
      if (!response.ok) throw new Error(`Backend returned ${response.status}`);
      setBackendState("online");
    } catch (error) {
      setBackendState("offline");
      setBackendMessage(error instanceof Error ? error.message : "Health check failed");
    }
  }, []);

  useEffect(() => { void checkHealth(); }, [checkHealth]);

  const addFiles = useCallback((files: File[]) => {
    const errors: string[] = [];
    const accepted: File[] = [];
    for (const file of files) {
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (!extension || !ACCEPTED_EXTENSIONS.has(extension)) {
        errors.push(`${file.name}: JPG / PNG / WEBP 以外の形式です`);
      } else if (file.size > MAX_FILE_BYTES) {
        errors.push(`${file.name}: 10 MB を超えています`);
      } else {
        accepted.push(file);
      }
    }
    const saved = typeof window !== "undefined" ? readSavedReview() : {};
    const additions: AnalysisItem[] = accepted.map((file) => {
      const storageKey = getStorageKey(file);
      const review = saved[storageKey];
      return {
        id: crypto.randomUUID(),
        storageKey,
        file,
        status: "queued",
        result: null,
        durationMs: null,
        error: null,
        flagged: review?.flagged ?? false,
        note: review?.note ?? "",
      };
    });
    if (additions.length) {
      setItems((current) => [...current, ...additions]);
      setSelectedId((current) => current ?? additions[0].id);
      setValidationErrors(errors);
    } else if (errors.length) {
      setValidationErrors(errors);
    }
  }, []);

  const addClipboardFiles = useCallback((files: File[]) => {
    const supportedFiles = files.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type));
    if (!supportedFiles.length) return false;

    const timestamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
    addFiles(supportedFiles.map((file, index) => {
      const extension = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
      return new File([file], `clipboard-${timestamp}-${crypto.randomUUID()}-${index + 1}.${extension}`, {
        type: file.type,
        lastModified: Date.now(),
      });
    }));
    setClipboardMessage(null);
    return true;
  }, [addFiles]);

  const pasteFromClipboard = useCallback(async () => {
    setClipboardMessage(null);
    if (!navigator.clipboard?.read) {
      setClipboardMessage("このブラウザーではボタンからの読み取りに対応していません。画像をコピーして Ctrl+V をお試しください。");
      return;
    }

    try {
      const clipboardItems = await navigator.clipboard.read();
      const imageFiles: File[] = [];
      for (const clipboardItem of clipboardItems) {
        for (const type of clipboardItem.types.filter((value) => value.startsWith("image/"))) {
          const blob = await clipboardItem.getType(type);
          imageFiles.push(new File([blob], `clipboard-image.${type.split("/")[1]}`, {
            type,
            lastModified: Date.now(),
          }));
        }
      }

      if (!addClipboardFiles(imageFiles)) {
        setClipboardMessage("対応画像（JPG / PNG / WEBP）がありません。画像をコピーしてからお試しください。");
      }
    } catch (error) {
      setClipboardMessage(error instanceof Error && error.name === "NotAllowedError"
        ? "クリップボードへのアクセスが許可されませんでした。画像をコピーして Ctrl+V で貼り付けてください。"
        : "クリップボードから画像を読み込めませんでした。画像をコピーして Ctrl+V でお試しください。");
    }
  }, [addClipboardFiles]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const clipboardItems = Array.from(event.clipboardData?.items ?? []);
      const imageFiles = clipboardItems
        .filter((item) => item.type.startsWith("image/"))
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null);
      if (!imageFiles.length) return;

      event.preventDefault();
      addClipboardFiles(imageFiles);
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addClipboardFiles]);

  const handleDrop = async (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDragging(false);
    addFiles(await collectDroppedFiles(event.dataTransfer.items));
  };

  const updateReview = (id: string, values: Partial<Pick<AnalysisItem, "flagged" | "note">>) => {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...values } : item));
  };

  const analyzeOne = useCallback(async (id: string, options: { direction: RunDirection; includeTopdown: boolean }) => {
    const item = itemRefs.current.find((entry) => entry.id === id);
    if (!item) return;
    setItems((current) => current.map((entry) => entry.id === id
      ? { ...entry, status: "processing", error: null }
      : entry));
    const startedAt = performance.now();
    try {
      const uploadFile = await compressImage(item.file);
      const formData = new FormData();
      formData.append("image", uploadFile);
      formData.append("direction", options.direction);
      formData.append("include_topdown", String(options.includeTopdown));
      const response = await fetch("/api/analyze", { method: "POST", body: formData });
      const body = await response.json() as AnalyzeResponse & ApiErrorResponse;
      if (!response.ok) {
        throw new Error(body.error?.message ?? `Analysis failed (${response.status})`);
      }
      setItems((current) => current.map((entry) => entry.id === id
        ? { ...entry, status: "complete", result: body, durationMs: Math.round(performance.now() - startedAt), error: null }
        : entry));
    } catch (error) {
      setItems((current) => current.map((entry) => entry.id === id
        ? { ...entry, status: "error", durationMs: Math.round(performance.now() - startedAt), error: error instanceof Error ? error.message : "解析に失敗しました" }
        : entry));
    }
  }, []);

  const runBatch = useCallback(async () => {
    if (runningRef.current || items.length === 0) return;
    runningRef.current = true;
    setIsRunning(true);
    const ids = itemRefs.current
      .filter((item) => item.status === "queued" || item.status === "error")
      .map((item) => item.id);
    let cursor = 0;
    const options = { direction, includeTopdown };
    const worker = async () => {
      while (cursor < ids.length) {
        const id = ids[cursor++];
        await analyzeOne(id, options);
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
    } finally {
      runningRef.current = false;
      setIsRunning(false);
    }
  }, [analyzeOne, concurrency, direction, includeTopdown, items.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (editableTarget(event.target) || items.length === 0) return;
      const previous = event.key === "ArrowUp" || event.key.toLowerCase() === "k";
      const next = event.key === "ArrowDown" || event.key.toLowerCase() === "j";
      if (!previous && !next) return;
      const visible = items.filter((item) => passesFilter(item, filter, search));
      if (!visible.length) return;
      event.preventDefault();
      const index = visible.findIndex((item) => item.id === selectedId);
      const nextIndex = index < 0 ? 0 : (index + (previous ? -1 : 1) + visible.length) % visible.length;
      setSelectedId(visible[nextIndex].id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filter, items, search, selectedId]);

  const visibleItems = useMemo(
    () => items.filter((item) => passesFilter(item, filter, search)),
    [filter, items, search],
  );

  const exportCsv = () => {
    const exportableItems = items.filter((item) => item.status === "complete");
    if (!exportableItems.length) return;
    const rows = [
      ["filename", "decision", "distance_cm", "direction", "used_zoom", "processing_time_ms", "flagged", "note"],
      ...exportableItems.map((item) => [
        item.file.name,
        getDecision(item.result) ?? item.status.toUpperCase(),
        item.result?.metrics?.distance_cm ?? "",
        item.result?.metrics?.direction ?? "",
        item.result?.metrics?.used_zoom ?? "",
        item.durationMs ?? "",
        item.flagged,
        item.note,
      ]),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `triple-jump-results-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="workbench-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><Activity size={21} strokeWidth={2.2} /></div>
          <div>
            <div className="brand-title">Triple Jump Tracker</div>
            <div className="brand-caption">FIELD ANALYTICS <span>·</span> TAKE-OFF REVIEW</div>
          </div>
        </div>
        <div className="header-actions">
          <div className={`connection-pill connection-${backendState}`} title={backendMessage || "Analysis API health"}>
            <span className="connection-dot" />
            <span>{backendState === "checking" ? "Connecting" : backendState === "online" ? "Online" : "Offline"}</span>
          </div>
          <button type="button" className="icon-button health-button" onClick={() => void checkHealth()} title="接続を再確認">
            <RefreshCw size={15} className={backendState === "checking" ? "spin" : ""} />
          </button>
          <button type="button" className="button button-add" onClick={() => fileInputRef.current?.click()}>
            <Plus size={16} /> <span>画像を追加</span>
          </button>
          <button type="button" className="button button-export" onClick={exportCsv} disabled={!hasExportableResults}>
            <Download size={15} /> <span>CSV出力</span>
          </button>
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden-input"
        onChange={(event) => {
          addFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden-input"
        onChange={(event) => {
          addFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />

      {items.length === 0 ? (
        <section
          className="welcome-screen"
          onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragging(false); }}
          onDrop={handleDrop}
        >
          <div className="welcome-copy">
            <span className="welcome-kicker"><span className="live-dot" /> SMART TAKE-OFF ANALYSIS</span>
            <h1>Every attempt.<br /><span>Measured with precision.</span></h1>
            <p>踏切板と足元が写った写真から、踏切距離とファウルをすばやく確認。<br />画像を追加して、次の一歩につながるレビューを始めましょう。</p>
            <div className="welcome-proof">
              <span><CheckCircle2 size={15} /> 複数枚をまとめて解析</span>
              <span><CheckCircle2 size={15} /> 距離・ファウルを自動判定</span>
              <span><CheckCircle2 size={15} /> CSVで記録をエクスポート</span>
            </div>
          </div>
          <div className={`welcome-drop-card ${isDragging ? "dropzone-active" : ""}`} onClick={() => fileInputRef.current?.click()}>
            <div className="welcome-drop-icon"><CloudUpload size={27} strokeWidth={1.6} /></div>
            <h2>試技写真を追加</h2>
            <p>踏切板と足元がはっきり写る写真がおすすめです</p>
            <div className="welcome-actions">
              <button type="button" className="button button-primary" onClick={(event) => { event.stopPropagation(); fileInputRef.current?.click(); }}>
                <ImagePlus size={16} /> 写真を選択
              </button>
              <button type="button" className="button button-secondary" onClick={(event) => { event.stopPropagation(); folderInputRef.current?.click(); }}>
                <FolderOpen size={15} /> フォルダから追加
              </button>
              <button type="button" className="button button-secondary clipboard-button" onClick={(event) => { event.stopPropagation(); void pasteFromClipboard(); }}>
                <ClipboardPaste size={15} /> クリップボードから貼り付け
              </button>
            </div>
            <span className="welcome-formats">ここにドラッグ＆ドロップ · JPG / PNG / WEBP · 最大 10 MB / 枚</span>
            <span className="paste-hint">画像をコピーして Ctrl+V でも追加できます</span>
          </div>
          {clipboardMessage && <p className="clipboard-message" role="status">{clipboardMessage}</p>}
          {validationErrors.length > 0 && (
            <div className="validation-list welcome-validation" role="alert">
              <div className="validation-heading"><AlertCircle size={14} /> 追加できないファイル</div>
              {validationErrors.slice(0, 4).map((error) => <p key={error}>{error}</p>)}
              {validationErrors.length > 4 && <p>ほか {validationErrors.length - 4} 件</p>}
              <button type="button" onClick={() => setValidationErrors([])} aria-label="Dismiss errors"><X size={13} /></button>
            </div>
          )}
          <span className="welcome-footnote"><Camera size={13} /> スマートフォンではカメラから直接撮影できます</span>
        </section>
      ) : (
      <div className="workspace-grid">
        <aside className="left-panel panel">
          <div className="panel-title-row">
            <div><span className="eyebrow">01 / INPUT</span><h2>画像と設定</h2></div>
            <SlidersHorizontal size={17} className="subtle-icon" />
          </div>
          <div
            className={`dropzone ${isDragging ? "dropzone-active" : ""}`}
            onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragging(false); }}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="drop-icon"><ImagePlus size={21} /></div>
            <strong>画像をドロップ</strong>
            <span>またはクリックして複数選択</span>
            <span className="file-spec">JPG · PNG · WEBP <i /> 最大 10 MB / 枚</span>
            <button type="button" className="folder-select" onClick={(event) => { event.stopPropagation(); folderInputRef.current?.click(); }}>
              <FolderOpen size={14} /> フォルダを選択
            </button>
          </div>

          {validationErrors.length > 0 && (
            <div className="validation-list" role="alert">
              <div className="validation-heading"><AlertCircle size={14} /> 追加できないファイル</div>
              {validationErrors.slice(0, 4).map((error) => <p key={error}>{error}</p>)}
              {validationErrors.length > 4 && <p>ほか {validationErrors.length - 4} 件</p>}
              <button type="button" onClick={() => setValidationErrors([])} aria-label="Dismiss errors"><X size={13} /></button>
            </div>
          )}

          <div className="section-rule" />
          <div className="settings-heading"><span className="eyebrow">ANALYSIS SETUP</span></div>
          <span className="field-label">助走方向</span>
          <div className="direction-segments" role="group" aria-label="助走方向">
            {([
              ["auto", "自動", "AUTO"],
              ["ltr", "左 → 右", "L → R"],
              ["rtl", "右 → 左", "R → L"],
            ] as const).map(([value, label, detail]) => (
              <button
                type="button"
                key={value}
                className={direction === value ? "direction-active" : ""}
                aria-pressed={direction === value}
                onClick={() => setDirection(value)}
              >
                <span>{label}</span><small>{detail}</small>
              </button>
            ))}
          </div>
          <div className="setting-toggle">
            <div className="toggle-copy">
              <span className="toggle-icon"><ArrowLeftRight size={15} /></span>
              <div><strong>鳥瞰図を生成</strong><small>踏切位置を上から確認</small></div>
            </div>
            <button
              type="button"
              className={`toggle ${includeTopdown ? "toggle-on" : ""}`}
              role="switch"
              aria-checked={includeTopdown}
              onClick={() => setIncludeTopdown((value) => !value)}
            ><span /></button>
          </div>
          <div className="setting-concurrency">
            <div><span>同時解析数</span><small>API 負荷を調整</small></div>
            <div className="segmented-control">
              {[2, 3].map((value) => (
                <button key={value} type="button" className={concurrency === value ? "segment-active" : ""} onClick={() => setConcurrency(value)}>{value}</button>
              ))}
            </div>
          </div>
          <button type="button" className="button button-run" onClick={() => void runBatch()} disabled={!hasRunnableItems || isRunning}>
            {isRunning ? <LoaderCircle size={17} className="spin" /> : <Play size={16} fill="currentColor" />}
            {isRunning ? "解析中..." : "一括解析を実行"}
          </button>
          <div className="batch-progress">
            <div className="progress-caption"><span>バッチ進捗</span><strong>{resultsCount} <i>/</i> {items.length}</strong></div>
            <div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
            <div className="progress-foot"><span>{completedCount} 件完了</span><span>{progress}%</span></div>
          </div>
          <div className="left-spacer" />
          <div className="keyboard-hint"><Zap size={13} /><span>キューの移動</span><kbd>↑</kbd><kbd>↓</kbd><span>or</span><kbd>J</kbd><kbd>K</kbd></div>
        </aside>

        <section className="center-panel">
          <div className="center-toolbar">
            <div className="panel-title-row center-title">
              <div><span className="eyebrow">02 / REVIEW</span><h2>解析ビュー</h2></div>
              {selected && <span className="selected-filename" title={selected.file.name}><FileImage size={14} />{selected.file.name}</span>}
            </div>
            <div className="view-mode-tabs" role="tablist" aria-label="画像表示モード">
              {([
                ["parallel", "並列"],
                ["annotated", "注釈"],
                ["topdown", "鳥瞰図"],
                ["original", "元画像"],
              ] as const).map(([id, label]) => (
                <button type="button" key={id} role="tab" aria-selected={viewerMode === id} className={viewerMode === id ? "mode-active" : ""} onClick={() => setViewerMode(id)}>{label}</button>
              ))}
            </div>
          </div>

          <div className="summary-bar">
            <div className="decision-summary">
              <span className="summary-label">判定</span>
              <DecisionBadge item={selected} />
            </div>
            <div className="distance-summary">
              <span className="summary-label">踏切距離</span>
              <strong>{formatDistance(selected?.result?.metrics?.distance_cm)}</strong>
            </div>
            <div className="summary-metrics">
              <Metric icon={<ArrowLeftRight size={14} />} label="方向" value={selected?.result?.metrics?.direction ?? "—"} />
              <Metric icon={<Sparkles size={14} />} label="ズーム推論" value={selected?.result?.metrics?.used_zoom == null ? "—" : selected.result.metrics.used_zoom ? "使用" : "なし"} highlight={selected?.result?.metrics?.used_zoom === true} />
              <Metric icon={<Clock3 size={14} />} label="処理時間" value={selected?.durationMs == null ? "—" : `${selected.durationMs} ms`} />
            </div>
            <div className="review-controls">
              <button
                type="button"
                className={`flag-toggle ${selected?.flagged ? "flag-active" : ""}`}
                disabled={!selected}
                aria-pressed={selected?.flagged ?? false}
                onClick={() => selected && updateReview(selected.id, { flagged: !selected.flagged })}
              ><Flag size={14} fill={selected?.flagged ? "currentColor" : "none"} /> 要確認</button>
              <input
                type="text"
                value={selected?.note ?? ""}
                disabled={!selected}
                maxLength={160}
                placeholder="一言メモ..."
                aria-label="解析メモ"
                onChange={(event) => selected && updateReview(selected.id, { note: event.target.value })}
              />
            </div>
          </div>

          <div className="viewer-container">
            {selected ? (
              <ImageZoomViewer item={selected} mode={viewerMode} />
            ) : (
              <div className="empty-workspace">
                <div className="empty-orbit"><ImagePlus size={27} /></div>
                <h3>解析する画像を追加</h3>
                <p>左のパネルから複数画像を追加し、<br />一括解析を開始してください。</p>
                <span>JPG · PNG · WEBP · 最大 10 MB</span>
              </div>
            )}
          </div>

          <div className="viewer-footer">
            <div className="legend"><span><i className="legend-dot green" /> VALID</span><span><i className="legend-dot red" /> FOUL</span><span><i className="legend-dot amber" /> PARTIAL</span><span><i className="legend-dot gray" /> 未検出</span></div>
            {selected?.status === "error" && <span className="inline-error"><AlertCircle size={13} />{selected.error}</span>}
            {selected && (
              <button
                type="button"
                className="reanalyze-button"
                onClick={() => void analyzeOne(selected.id, { direction, includeTopdown })}
                disabled={isRunning || selected.status === "processing"}
              ><RefreshCw size={13} /> 再解析</button>
            )}
          </div>
        </section>

        <aside className="right-panel panel">
          <div className="panel-title-row queue-title-row">
            <div><span className="eyebrow">03 / QUEUE</span><h2>画像キュー <span className="queue-count">{items.length}</span></h2></div>
            <button type="button" className="icon-button add-queue-button" onClick={() => fileInputRef.current?.click()} title="画像を追加"><Upload size={15} /></button>
          </div>
          <label className="queue-search">
            <Search size={15} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ファイル名で検索" />
            {search && <button type="button" onClick={() => setSearch("")} aria-label="検索をクリア"><X size={13} /></button>}
          </label>
          <div className="filter-tabs" role="tablist" aria-label="結果フィルター">
            {FILTERS.map((entry) => (
              <button key={entry.id} type="button" role="tab" aria-selected={filter === entry.id} className={filter === entry.id ? "filter-active" : ""} onClick={() => setFilter(entry.id)}>{entry.label}</button>
            ))}
          </div>
          <div className="queue-list" role="list">
            {visibleItems.length ? visibleItems.map((item) => (
              <QueueItem key={item.id} item={item} selected={item.id === selectedId} onClick={() => setSelectedId(item.id)} />
            )) : (
              <div className="queue-empty">
                {items.length ? <><Search size={20} /><span>条件に一致する画像がありません</span></> : <><FolderOpen size={21} /><span>画像キューは空です</span><small>ファイルを追加して開始</small></>}
              </div>
            )}
          </div>
          <div className="queue-footer">
            <span><CheckCircle2 size={13} /> {completedCount} 件完了</span>
            <span><Circle size={12} /> {items.filter((item) => item.status === "queued").length} 件待機中</span>
          </div>
        </aside>
      </div>
      )}
    </main>
  );
}

function passesFilter(item: AnalysisItem, filter: DecisionFilter, search: string) {
  if (search && !item.file.name.toLowerCase().includes(search.toLowerCase())) return false;
  const decision = getDecision(item.result);
  if (filter === "valid") return decision === "VALID";
  if (filter === "foul") return decision === "FOUL";
  if (filter === "undetected") return decision === "NOT DETECTED" || decision === "PARTIAL";
  if (filter === "flagged") return item.flagged;
  return true;
}

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${text.replaceAll('"', '""')}"`;
}

function DecisionBadge({ item }: { item: AnalysisItem | null }) {
  if (!item) return <span className="decision-badge decision-neutral"><Circle size={12} /> NO IMAGE</span>;
  const decision = getDecision(item.result);
  if (item.status === "processing") return <span className="decision-badge decision-processing"><LoaderCircle size={12} className="spin" /> ANALYZING</span>;
  if (item.status === "queued") return <span className="decision-badge decision-neutral"><Circle size={12} /> QUEUED</span>;
  if (item.status === "error") return <span className="decision-badge decision-foul"><AlertCircle size={12} /> ERROR</span>;
  const Icon = decision === "VALID" ? Check : decision === "FOUL" ? X : AlertCircle;
  return <span className={`decision-badge ${decisionClass(decision)}`}><Icon size={12} />{decision}</span>;
}

function Metric({ icon, label, value, highlight = false }: { icon: ReactNode; label: string; value: string; highlight?: boolean }) {
  return <div className={`metric-chip ${highlight ? "metric-highlight" : ""}`}><span className="metric-icon">{icon}</span><div><small>{label}</small><strong>{value}</strong></div></div>;
}

function QueueItem({ item, selected, onClick }: { item: AnalysisItem; selected: boolean; onClick: () => void }) {
  const decision = getDecision(item.result);
  const previewUrl = item.result?.annotated_image?.url;
  return (
    <button type="button" className={`queue-item ${selected ? "queue-item-selected" : ""}`} onClick={onClick} role="listitem">
      <span className="queue-thumb">
        {previewUrl ? <img src={previewUrl} alt="" /> : <FileImage size={17} />}
        {item.status === "processing" && <span className="thumb-loading"><LoaderCircle size={12} className="spin" /></span>}
      </span>
      <span className="queue-item-copy">
        <span className="queue-filename" title={item.file.name}>{item.file.name}</span>
        <span className="queue-item-meta">
          <span className={`mini-status ${decisionClass(decision)}`}>
            {item.status === "processing" ? "RUNNING" : item.status === "error" ? "ERROR" : item.status === "queued" ? "QUEUED" : decision}
          </span>
          <span>{formatDistance(item.result?.metrics?.distance_cm)}</span>
        </span>
      </span>
      {item.flagged && <Flag size={13} className="queue-flag" fill="currentColor" />}
      {selected && <span className="queue-selected-mark" />}
    </button>
  );
}
