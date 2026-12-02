/**
 * Lightweight zero-dependency fetch client for Next.js frontend.
 *
 * Set NEXT_PUBLIC_API_URL in your Next.js `.env.local` (default: http://localhost:8000).
 */

import type {
  AnalyzeTextRequest,
  DocumentAnalysisResult,
} from "../types/clauseguard";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "http://localhost:8000";

export interface DemoContractSummary {
  dataset_id: string;
  document_id: string;
  split: string;
  type: string;
  perspective: string;
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export async function listDemoContracts(): Promise<DemoContractSummary[]> {
  const res = await fetch(`${API_BASE}/api/demo-contracts`, {
    cache: "no-store",
  });
  return handleJson<DemoContractSummary[]>(res);
}

export async function analyzeText(
  payload: AnalyzeTextRequest
): Promise<DocumentAnalysisResult> {
  const res = await fetch(`${API_BASE}/api/analyze-text`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<DocumentAnalysisResult>(res);
}

export async function analyzeFile(
  file: File,
  perspective: string,
  language = "tr"
): Promise<DocumentAnalysisResult> {
  const form = new FormData();
  form.append("file", file);
  form.append("perspective", perspective);
  form.append("language", language);

  const res = await fetch(`${API_BASE}/api/analyze-file`, {
    method: "POST",
    body: form,
  });
  return handleJson<DocumentAnalysisResult>(res);
}

export async function analyzeDemoContract(
  datasetId: string,
  perspective?: string
): Promise<DocumentAnalysisResult> {
  const qs = perspective ? `?perspective=${encodeURIComponent(perspective)}` : "";
  const res = await fetch(`${API_BASE}/api/analyze-demo/${datasetId}${qs}`, {
    method: "POST",
  });
  return handleJson<DocumentAnalysisResult>(res);
}
