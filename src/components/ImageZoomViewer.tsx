"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import type { AnalysisItem } from "@/types/triple-jump";

export type ViewerMode = "parallel" | "annotated" | "topdown" | "compare";

interface ImageZoomViewerProps {
  item: AnalysisItem | null;
  mode: ViewerMode;
}

interface ZoomPaneProps {
  title: string;
  src?: string;
  alt: string;
}

function ZoomPane({ title, src, alt }: ZoomPaneProps) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);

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
          if (scale <= 1 || !src) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          dragStart.current = {
            x: event.clientX,
            y: event.clientY,
            offsetX: offset.x,
            offsetY: offset.y,
          };
        }}
        onPointerMove={(event) => {
          if (!dragStart.current) return;
          setOffset({
            x: dragStart.current.offsetX + event.clientX - dragStart.current.x,
            y: dragStart.current.offsetY + event.clientY - dragStart.current.y,
          });
        }}
        onPointerUp={() => {
          dragStart.current = null;
        }}
        onPointerCancel={() => {
          dragStart.current = null;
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
  useEffect(() => () => {
    if (originalUrl) URL.revokeObjectURL(originalUrl);
  }, [originalUrl]);

  if (mode === "annotated") {
    return <div className="viewer-grid single-view"><ZoomPane title="解析結果画像" src={annotatedUrl} alt="Annotated analysis result" /></div>;
  }
  if (mode === "topdown") {
    return <div className="viewer-grid single-view"><ZoomPane title="鳥瞰図" src={topdownUrl} alt="Top-down view" /></div>;
  }
  if (mode === "compare") {
    return (
      <div className="viewer-grid">
        <ZoomPane title="元画像" src={originalUrl} alt="Original uploaded image" />
        <ZoomPane title="解析結果画像" src={annotatedUrl} alt="Annotated analysis result" />
      </div>
    );
  }
  return (
    <div className="viewer-grid">
      <ZoomPane title="解析結果画像" src={annotatedUrl} alt="Annotated analysis result" />
      <ZoomPane title="鳥瞰図" src={topdownUrl} alt="Top-down view" />
    </div>
  );
}
