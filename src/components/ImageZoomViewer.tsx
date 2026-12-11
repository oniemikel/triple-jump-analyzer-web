"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Maximize2, Minus, Plus } from "lucide-react";
import type { AnalysisItem } from "@/types/triple-jump";

export type ViewerMode = "parallel" | "annotated" | "topdown" | "original";

interface ImageZoomViewerProps {
  item: AnalysisItem | null;
  mode: ViewerMode;
}

interface ZoomPaneProps {
  title: string;
  src?: string;
  alt: string;
  downloadName?: string;
}

function ZoomPane({ title, src, alt, downloadName }: ZoomPaneProps) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const pinchStart = useRef<{ distance: number; scale: number } | null>(null);

  const reset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const changeScale = (delta: number) => {
    setScale((current) => Math.min(8, Math.max(1, Number((current + delta).toFixed(2)))));
    if (scale + delta <= 1) setOffset({ x: 0, y: 0 });
  };

  return (
    <section className="viewer-pane">
      <div className="viewer-pane-heading">
        <span>{title}</span>
        <div className="zoom-controls">
          <button type="button" aria-label="Zoom out" onClick={() => changeScale(-0.25)} disabled={scale <= 1}>
            <Minus size={14} />
          </button>
          <span>{Math.round(scale * 100)}%</span>
          <button type="button" aria-label="Zoom in" onClick={() => changeScale(0.25)} disabled={scale >= 8}>
            <Plus size={14} />
          </button>
          <button type="button" aria-label="Reset zoom" onClick={reset}>
            <Maximize2 size={13} />
          </button>
          {src && downloadName && (
            <a className="zoom-download" href={src} download={downloadName} aria-label="解析画像をダウンロード">
              <Download size={14} />
            </a>
          )}
        </div>
      </div>
      <div
        className={`image-stage ${src && scale > 1 ? "is-zoomed" : ""}`}
        onWheel={(event) => {
          if (!src) return;
          event.preventDefault();
          changeScale(event.deltaY < 0 ? 0.2 : -0.2);
        }}
        onPointerDown={(event) => {
          if (!src) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pointers.current.size === 1 && scale > 1) {
            dragStart.current = { x: event.clientX, y: event.clientY, offsetX: offset.x, offsetY: offset.y };
          } else if (pointers.current.size === 2) {
            const [first, second] = Array.from(pointers.current.values());
            pinchStart.current = {
              distance: Math.hypot(first.x - second.x, first.y - second.y),
              scale,
            };
            dragStart.current = null;
          }
        }}
        onPointerMove={(event) => {
          if (!pointers.current.has(event.pointerId)) return;
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pointers.current.size >= 2 && pinchStart.current) {
            const [first, second] = Array.from(pointers.current.values());
            const distance = Math.hypot(first.x - second.x, first.y - second.y);
            setScale(Math.min(8, Math.max(1, pinchStart.current.scale * distance / pinchStart.current.distance)));
            return;
          }
          if (!dragStart.current) return;
          setOffset({
            x: dragStart.current.offsetX + event.clientX - dragStart.current.x,
            y: dragStart.current.offsetY + event.clientY - dragStart.current.y,
          });
        }}
        onPointerUp={(event) => {
          pointers.current.delete(event.pointerId);
          dragStart.current = null;
          pinchStart.current = null;
        }}
        onPointerCancel={(event) => {
          pointers.current.delete(event.pointerId);
          dragStart.current = null;
          pinchStart.current = null;
        }}
        onDoubleClick={reset}
      >
        {src ? (
          <img
            src={src}
            alt={alt}
            draggable={false}
            className="zoom-image"
            style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
          />
        ) : (
          <div className="image-placeholder">
            <span className="placeholder-icon">⌁</span>
            <strong>画像を表示できません</strong>
            <span>解析を実行するか、鳥瞰図を有効にしてください</span>
          </div>
        )}
        {src && <span className="stage-hint">ホイールでズーム · ドラッグで移動 · ダブルクリックでリセット</span>}
      </div>
    </section>
  );
}

export default function ImageZoomViewer({ item, mode }: ImageZoomViewerProps) {
  const annotatedUrl = item?.result?.annotated_image?.url ?? undefined;
  const topdownUrl = item?.result?.topdown_image?.url ?? undefined;
  const originalUrl = useMemo(() => item ? URL.createObjectURL(item.file) : undefined, [item?.id, item?.file]);
  const downloadName = item?.file.name.replace(/\.[^.]+$/, ".jpg") ?? "analysis.jpg";
  useEffect(() => () => {
    if (originalUrl) URL.revokeObjectURL(originalUrl);
  }, [originalUrl]);

  if (mode === "annotated") {
    return <div className="viewer-grid single-view"><ZoomPane title="解析結果画像" src={annotatedUrl} alt="Annotated analysis result" /></div>;
  }
  if (mode === "topdown") {
    return <div className="viewer-grid single-view"><ZoomPane title="鳥瞰図" src={topdownUrl} alt="Top-down view" /></div>;
  }
  if (mode === "original") {
    return <div className="viewer-grid single-view"><ZoomPane title="元画像" src={originalUrl} alt="Original uploaded image" /></div>;
  }
  return (
    <div className="viewer-grid">
      <ZoomPane title="解析結果画像" src={annotatedUrl} alt="Annotated analysis result" downloadName={downloadName} />
      <ZoomPane title="鳥瞰図" src={topdownUrl} alt="Top-down view" />
    </div>
  );
}
