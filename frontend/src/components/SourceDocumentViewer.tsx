"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Braces,
  CheckCircle2,
  Cpu,
  FileText,
  Layers,
  ShieldCheck,
} from "lucide-react";
import type {
  ClauseRiskFinding,
  Locale,
  ProcessedDocument,
} from "@/lib/types";
import { getCopy } from "@/lib/i18n";
import { cn, RISK_TAXONOMY, sliceByCodePoints } from "@/lib/taxonomy";
import { SPRING_SNAPPY } from "./ui/MotionPrimitives";

interface SourceDocumentViewerProps {
  locale: Locale;
  document: ProcessedDocument;
  findings: ClauseRiskFinding[];
  selectedClauseId: string | null;
  onSelectClause: (clauseId: string) => void;
}

interface HighlightSegment {
  start: number;
  end: number;
  text: string;
  clauseId: string | null;
  finding?: ClauseRiskFinding;
  isEvidence?: boolean;
  isPreamble?: boolean;
}

export function SourceDocumentViewer({
  locale,
  document,
  findings,
  selectedClauseId,
  onSelectClause,
}: SourceDocumentViewerProps) {
  const t = getCopy(locale);
  const [viewMode, setViewMode] = useState<"raw" | "chunks" | "json">("raw");
  const containerRef = useRef<HTMLDivElement>(null);

  const findingMap = useMemo(() => {
    const map = new Map<string, ClauseRiskFinding>();
    for (const f of findings) map.set(f.clause_id, f);
    return map;
  }, [findings]);

  // Exact Python Unicode code-point slicing (`raw_text[char_start:char_end]`)
  const rawSegments = useMemo<HighlightSegment[]>(() => {
    const totalLen = Array.from(document.raw_text).length;
    const chunks = [...document.clauses].sort(
      (a, b) => a.char_start - b.char_start
    );
    const segments: HighlightSegment[] = [];
    let cursor = 0;

    for (const chunk of chunks) {
      if (chunk.char_start > cursor) {
        segments.push({
          start: cursor,
          end: chunk.char_start,
          text: sliceByCodePoints(document.raw_text, cursor, chunk.char_start),
          clauseId: null,
        });
      }

      const finding = findingMap.get(chunk.clause_id);
      const ev = finding?.evidence_span;

      if (
        ev &&
        ev.start >= chunk.char_start &&
        ev.end <= chunk.char_end &&
        ev.end > ev.start
      ) {
        if (ev.start > chunk.char_start) {
          segments.push({
            start: chunk.char_start,
            end: ev.start,
            text: sliceByCodePoints(document.raw_text, chunk.char_start, ev.start),
            clauseId: chunk.clause_id,
            finding,
            isEvidence: false,
            isPreamble: chunk.kind === "preamble",
          });
        }
        segments.push({
          start: ev.start,
          end: ev.end,
          text: sliceByCodePoints(document.raw_text, ev.start, ev.end),
          clauseId: chunk.clause_id,
          finding,
          isEvidence: true,
        });
        if (ev.end < chunk.char_end) {
          segments.push({
            start: ev.end,
            end: chunk.char_end,
            text: sliceByCodePoints(document.raw_text, ev.end, chunk.char_end),
            clauseId: chunk.clause_id,
            finding,
            isEvidence: false,
          });
        }
      } else {
        segments.push({
          start: chunk.char_start,
          end: chunk.char_end,
          text: sliceByCodePoints(document.raw_text, chunk.char_start, chunk.char_end),
          clauseId: chunk.clause_id,
          finding,
          isEvidence: Boolean(finding?.is_risky),
          isPreamble: chunk.kind === "preamble",
        });
      }

      cursor = Math.max(cursor, chunk.char_end);
    }

    if (cursor < totalLen) {
      segments.push({
        start: cursor,
        end: totalLen,
        text: sliceByCodePoints(document.raw_text, cursor, totalLen),
        clauseId: null,
      });
    }
    return segments;
  }, [document, findingMap]);

  const minimapClauses = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      clauseId: string;
      heading: string;
      status: "risky" | "critic" | "safe";
    }> = [];
    for (const c of document.clauses) {
      if (c.kind === "preamble" || seen.has(c.clause_id)) continue;
      seen.add(c.clause_id);
      const f = findingMap.get(c.clause_id);
      const status = f?.is_risky
        ? "risky"
        : f?.critic_status === "rejected_false_positive"
          ? "critic"
          : "safe";
      list.push({
        clauseId: c.clause_id,
        heading: c.heading || `C${c.clause_index}`,
        status,
      });
    }
    return list;
  }, [document, findingMap]);

  useEffect(() => {
    if (!selectedClauseId || !containerRef.current) return;
    const el = containerRef.current.querySelector(
      `[data-clause-id="${CSS.escape(selectedClauseId)}"]`
    );
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [selectedClauseId, viewMode]);

  const engineLabel =
    document.extractor_engine === "python_data_py"
      ? "Python data.py"
      : document.extractor_engine === "precomputed_dataset"
        ? "Canonical JSON"
        : "Schema v1.0 Engine";

  return (
    <div className="surface-card flex flex-col rounded-2xl overflow-hidden lg:h-[780px]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-6 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[var(--brand)] shrink-0" />
            <h2 className="font-display truncate text-sm font-bold text-[var(--text-primary)]">
              {t.studio.sourceTitle}
            </h2>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
            <span>{document.source_name}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Cpu className="h-3 w-3" />
              {engineLabel}
            </span>
          </div>
        </div>

        {/* Clean Segmented View Mode */}
        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
          {[
            { id: "raw" as const, label: "Document", icon: FileText },
            { id: "chunks" as const, label: "Clauses", icon: Layers },
            { id: "json" as const, label: "Schema", icon: Braces },
          ].map((m) => {
            const Icon = m.icon;
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={cn(
                  "relative flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                  active
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                {active && (
                  <motion.span
                    layoutId="sourceViewModePill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]"
                  />
                )}
                <Icon className="relative z-10 h-3 w-3" />
                <span className="relative z-10">{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Extraction Warnings */}
      {document.warnings.length > 0 && (
        <div className="border-b border-[var(--warn-border)] bg-[var(--warn-soft)] px-6 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--warn-ink)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              {t.studio.warningsTitle} ({document.warnings.length})
            </span>
          </div>
          <ul className="mt-1 space-y-0.5 text-[11.5px] text-[var(--warn-ink)]/90">
            {document.warnings.map((w, idx) => (
              <li key={idx}>• {w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Clause Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-muted-card)] px-6 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Clauses:
          </span>
          {minimapClauses.map((mc) => {
            const active = mc.clauseId === selectedClauseId;
            return (
              <button
                key={mc.clauseId}
                type="button"
                onClick={() => onSelectClause(mc.clauseId)}
                className={cn(
                  "h-6 min-w-7 rounded-md px-2 font-mono text-[10.5px] font-semibold transition cursor-pointer",
                  mc.status === "risky"
                    ? "badge-risk"
                    : mc.status === "critic"
                      ? "badge-critic"
                      : "badge-neutral",
                  active && "ring-2 ring-[var(--brand)]"
                )}
              >
                {mc.heading.replace(/^(Madde|Article|Section)\s+/i, "")}
              </button>
            );
          })}
        </div>
        <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
          v{document.schema_version}
        </span>
      </div>

      {/* Clean Paper-Like Document Body */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto px-7 py-6"
      >
        {viewMode === "raw" && (
          <div className="whitespace-pre-wrap text-[14.5px] leading-[1.95] text-[var(--text-secondary)]">
            {rawSegments.map((seg, idx) => {
              const isSelected =
                seg.clauseId !== null && seg.clauseId === selectedClauseId;
              const isRiskyEvidence = Boolean(
                seg.finding?.is_risky && seg.isEvidence
              );
              const isCriticCleared =
                seg.finding?.critic_status === "rejected_false_positive" &&
                seg.isEvidence;

              if (seg.isPreamble) {
                return (
                  <span
                    key={idx}
                    className="block mb-4 rounded-xl surface-inset px-4 py-3.5"
                  >
                    <span className="mb-1 inline-block font-mono text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
                      PREAMBLE
                    </span>
                    <span className="block text-sm font-semibold text-[var(--text-primary)]">
                      {seg.text}
                    </span>
                  </span>
                );
              }

              if (isRiskyEvidence && seg.clauseId) {
                const catId = seg.finding?.risk_categories[0];
                const catMeta = catId ? RISK_TAXONOMY[catId] : null;
                return (
                  <mark
                    key={idx}
                    data-clause-id={seg.clauseId}
                    onClick={() => onSelectClause(seg.clauseId!)}
                    className={cn(
                      "mark-risk inline cursor-pointer rounded-md px-1.5 py-0.5 transition-all",
                      isSelected && "ring-2 ring-[var(--risk-solid)]"
                    )}
                    title={`${catMeta ? catMeta.label_en : "Flagged Risk"} · [${seg.start}:${seg.end}]`}
                  >
                    {seg.text}
                    <span className="ml-1.5 inline-flex align-middle items-center rounded-md bg-[var(--risk-solid)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                      [{seg.start}:{seg.end}]
                    </span>
                  </mark>
                );
              }

              if (isCriticCleared && seg.clauseId) {
                return (
                  <mark
                    key={idx}
                    data-clause-id={seg.clauseId}
                    onClick={() => onSelectClause(seg.clauseId!)}
                    className={cn(
                      "mark-critic inline cursor-pointer rounded-md px-1.5 py-0.5 transition-all",
                      isSelected && "ring-2 ring-[var(--critic-solid)]"
                    )}
                  >
                    {seg.text}
                    <span className="ml-1.5 inline-flex align-middle items-center gap-1 rounded-md bg-[var(--critic-solid)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                      <ShieldCheck className="h-2.5 w-2.5" />
                      Critic Cleared
                    </span>
                  </mark>
                );
              }

              if (seg.clauseId) {
                return (
                  <span
                    key={idx}
                    data-clause-id={seg.clauseId}
                    onClick={() => onSelectClause(seg.clauseId!)}
                    className={cn(
                      "cursor-pointer rounded transition-colors",
                      isSelected
                        ? "bg-[var(--brand-soft)] text-[var(--text-primary)] px-1"
                        : "hover:text-[var(--text-primary)]"
                    )}
                  >
                    {seg.text}
                  </span>
                );
              }

              return <span key={idx}>{seg.text}</span>;
            })}
          </div>
        )}

        {viewMode === "chunks" && (
          <div className="space-y-3">
            {document.clauses.map((chunk) => {
              const finding = findingMap.get(chunk.clause_id);
              const selected = chunk.clause_id === selectedClauseId;
              return (
                <div
                  key={chunk.chunk_id}
                  data-clause-id={chunk.clause_id}
                  onClick={() =>
                    chunk.kind !== "preamble" && onSelectClause(chunk.clause_id)
                  }
                  className={cn(
                    "rounded-xl border p-4 transition-all",
                    chunk.kind !== "preamble" && "cursor-pointer",
                    selected
                      ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                      : finding?.is_risky
                        ? "border-[var(--risk-border)] bg-[var(--risk-soft)]"
                        : "surface-inset"
                  )}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md badge-neutral px-2 py-0.5 font-mono text-[10.5px] font-semibold">
                        {chunk.chunk_id}
                      </span>
                      <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                        {chunk.kind}
                      </span>
                      {chunk.pages.length > 0 && (
                        <span className="rounded-md badge-brand px-1.5 py-0.5 font-mono text-[10px]">
                          Page {chunk.pages.join(", ")}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                      [{chunk.char_start}:{chunk.char_end}]
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {chunk.raw_text}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {viewMode === "json" && (
          <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 font-mono text-[11.5px] leading-relaxed text-emerald-300">
            {JSON.stringify(
              {
                schema_version: document.schema_version,
                document_id: document.document_id,
                source_name: document.source_name,
                language: document.language,
                segmentation_strategy: document.segmentation_strategy,
                offset_unit: document.offset_unit,
                raw_sha256: document.raw_sha256,
                warnings: document.warnings,
                clauses_count: document.clauses.length,
                clauses_sample: document.clauses.slice(0, 4),
              },
              null,
              2
            )}
          </pre>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-muted-card)] px-6 py-2.5 font-mono text-[10.5px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5 truncate">
          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--safe-solid)] shrink-0" />
          SHA-256: {document.raw_sha256.slice(0, 24)}…
        </span>
        <span>
          {Array.from(document.raw_text).length.toLocaleString("en-US")} chars
        </span>
      </div>
    </div>
  );
}
