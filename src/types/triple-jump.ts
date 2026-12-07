export type RunDirection = "auto" | "ltr" | "rtl";
export type ResultDirection = "L->R" | "R->L" | string;

export interface AnalyzeRequestOptions {
  direction: RunDirection;
  include_topdown: boolean;
}

export interface AnalysisMetrics {
  distance_cm: number | null;
  is_foul: boolean | null;
  direction: ResultDirection | null;
  used_zoom: boolean | null;
}

export interface ImageResource {
  url: string;
}

export interface AnalyzeResponse {
  detected: boolean;
  partial: boolean;
  metrics: AnalysisMetrics | null;
  annotated_image: ImageResource | null;
  topdown_image: ImageResource | null;
}

export interface ApiErrorResponse {
  error?: {
    code?: string;
    message?: string;
  };
}

export type ResultStatus = "queued" | "processing" | "complete" | "error";
export type DecisionFilter = "all" | "valid" | "foul" | "undetected" | "flagged";

export interface AnalysisItem {
  id: string;
  storageKey: string;
  file: File;
  status: ResultStatus;
  result: AnalyzeResponse | null;
  durationMs: number | null;
  error: string | null;
  flagged: boolean;
  note: string;
}
