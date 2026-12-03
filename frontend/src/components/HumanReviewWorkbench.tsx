"use client";

import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type {
  DemoLabelRecord,
  HumanReviewRecord,
  Locale,
  ProcessedDocument,
  RiskCategoryId,
} from "@/lib/types";
import {
  cn,
  DEMO_MATTER_LABELS,
  RISK_CATEGORY_LIST,
  RISK_TAXONOMY,
} from "@/lib/taxonomy";
import { ActionButton } from "./ui/MotionPrimitives";

interface HumanReviewWorkbenchProps {
  locale: Locale;
  documents: ProcessedDocument[];
  draftLabels: DemoLabelRecord[];
  initialTemplate: HumanReviewRecord[];
}

export function HumanReviewWorkbench({
  locale,
  documents,
  draftLabels,
  initialTemplate,
}: HumanReviewWorkbenchProps) {
  const [blindMode, setBlindMode] = useState(true);
  const [selectedDocId, setSelectedDocId] = useState<string>(
    documents[0]?.dataset_id || "kira_01"
  );
  const [reviewer1, setReviewer1] = useState("Reviewer 1 (Lead)");
  const [reviewer2, setReviewer2] = useState("Reviewer 2 (Counsel)");
  const [reviews, setReviews] = useState<Record<string, HumanReviewRecord>>(
    () => {
      const map: Record<string, HumanReviewRecord> = {};
      for (const r of initialTemplate) map[r.clause_id] = { ...r };
      return map;
    }
  );

  const activeDoc = useMemo(
    () => documents.find((d) => d.dataset_id === selectedDocId) ?? documents[0],
    [documents, selectedDocId]
  );

  const draftByClause = useMemo(() => {
    const map = new Map<string, DemoLabelRecord>();
    for (const l of draftLabels) map.set(l.clause_id, l);
    return map;
  }, [draftLabels]);

  const stats = useMemo(() => {
    const all = Object.values(reviews);
    const adjudicated = all.filter((r) => r.adjudicated_is_risky !== null).length;
    const bothRated = all.filter(
      (r) => r.reviewer_1_is_risky !== null && r.reviewer_2_is_risky !== null
    );
    const agreed = bothRated.filter(
      (r) => r.reviewer_1_is_risky === r.reviewer_2_is_risky
    ).length;
    const iaa =
      bothRated.length > 0 ? Math.round((agreed / bothRated.length) * 100) : null;
    return { adjudicated, total: Math.max(1, initialTemplate.length), iaa };
  }, [reviews, initialTemplate.length]);

  function updateReview(clauseId: string, patch: Partial<HumanReviewRecord>) {
    setReviews((prev) => {
      const current = prev[clauseId] ?? {
        clause_id: clauseId,
        reviewer_1: reviewer1,
        reviewer_1_is_risky: null,
        reviewer_2: reviewer2,
        reviewer_2_is_risky: null,
        adjudicated_is_risky: null,
        adjudicated_categories: [],
        notes: "",
      };
      return {
        ...prev,
        [clauseId]: {
          ...current,
          reviewer_1: reviewer1 || null,
          reviewer_2: reviewer2 || null,
          ...patch,
        },
      };
    });
  }

  function toggleCategory(clauseId: string, catId: RiskCategoryId) {
    const current = reviews[clauseId]?.adjudicated_categories ?? [];
    const next = current.includes(catId)
      ? current.filter((x) => x !== catId)
      : [...current, catId];
    updateReview(clauseId, { adjudicated_categories: next });
  }

  function handleExportJsonl() {
    const lines = initialTemplate.map((tpl) => {
      const rec = reviews[tpl.clause_id] ?? tpl;
      return JSON.stringify({
        ...rec,
        reviewed_at: new Date().toISOString().slice(0, 10),
        review_status:
          rec.adjudicated_is_risky !== null
            ? "human_reviewed"
            : "needs_independent_human_review",
      });
    });
    const blob = new Blob([lines.join("\n") + "\n"], {
      type: "application/x-ndjson",
    });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement("a");
    a.href = url;
    a.download = "demo_risk_reviewed.jsonl";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!activeDoc) return null;
  const clauses = activeDoc.clauses.filter((c) => c.kind !== "preamble");

  return (
    <div className="space-y-5">
      {/* Control Strip */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-1.5">
            <UserCheck className="h-3.5 w-3.5 text-[var(--brand)]" />
            <span className="font-mono text-[11px] text-[var(--text-muted)]">R1:</span>
            <input
              value={reviewer1}
              onChange={(e) => setReviewer1(e.target.value)}
              className="w-36 bg-transparent text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-1.5">
            <UserCheck className="h-3.5 w-3.5 text-[var(--safe-solid)]" />
            <span className="font-mono text-[11px] text-[var(--text-muted)]">R2:</span>
            <input
              value={reviewer2}
              onChange={(e) => setReviewer2(e.target.value)}
              className="w-36 bg-transparent text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setBlindMode((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer",
              blindMode ? "badge-critic" : "badge-warn"
            )}
          >
            {blindMode ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span>Blind Mode ON</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span>AI Drafts Visible</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="text-xs">
            <span className="text-[var(--text-muted)]">IAA: </span>
            <span className="font-mono font-bold text-[var(--text-primary)]">
              {stats.iaa === null ? "—" : `${stats.iaa}%`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-28 h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <motion.div
                className="h-full bg-[var(--safe-solid)]"
                animate={{
                  width: `${Math.round((stats.adjudicated / stats.total) * 100)}%`,
                }}
              />
            </div>
            <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
              {stats.adjudicated}/{stats.total}
            </span>
          </div>
          <ActionButton variant="primary" size="sm" onClick={handleExportJsonl}>
            <Download className="h-3.5 w-3.5" />
            <span>Export JSONL</span>
          </ActionButton>
        </div>
      </div>

      {/* Matter Selector Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {documents.map((doc) => {
          const active = doc.dataset_id === activeDoc.dataset_id;
          const meta = doc.dataset_id
            ? DEMO_MATTER_LABELS[doc.dataset_id]
            : undefined;
          return (
            <button
              key={doc.document_id}
              type="button"
              onClick={() => setSelectedDocId(doc.dataset_id || doc.document_id)}
              className={cn(
                "rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer",
                active
                  ? "badge-brand"
                  : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
              )}
            >
              <span className="font-mono">{doc.dataset_id}</span>
              <span className="ml-1.5 text-[11px] opacity-75">
                ({meta?.perspective_en || doc.perspective})
              </span>
            </button>
          );
        })}
      </div>

      {/* Clause Review Cards */}
      <div className="space-y-3.5">
        {clauses.map((clause) => {
          const rec = reviews[clause.clause_id];
          const draft = draftByClause.get(clause.clause_id);
          const adj = rec?.adjudicated_is_risky ?? null;
          const selectedCats = rec?.adjudicated_categories ?? [];

          return (
            <div
              key={clause.clause_id}
              className="surface-card rounded-2xl p-5 space-y-3.5"
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--brand)]">
                      {clause.heading || clause.clause_id}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {clause.clause_id}
                    </span>
                    <span className="rounded-md badge-neutral px-2 py-0.5 text-[10.5px] font-medium">
                      {locale === "en" ? "Party" : "Taraf"}:{" "}
                      {locale === "en"
                        ? (activeDoc.dataset_id
                            ? DEMO_MATTER_LABELS[activeDoc.dataset_id]
                                ?.perspective_en
                            : undefined) || activeDoc.perspective
                        : activeDoc.perspective}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-primary)]">
                    {clause.raw_text}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(["R1", "R2"] as const).map((rev) => {
                    const key =
                      rev === "R1"
                        ? "reviewer_1_is_risky"
                        : "reviewer_2_is_risky";
                    const val = rec?.[key] ?? null;
                    return (
                      <button
                        key={rev}
                        type="button"
                        onClick={() =>
                          updateReview(clause.clause_id, {
                            [key]: val === null ? true : val ? false : null,
                          })
                        }
                        className={cn(
                          "rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-bold transition cursor-pointer",
                          val === true
                            ? "badge-risk"
                            : val === false
                              ? "badge-safe"
                              : "badge-neutral"
                        )}
                      >
                        {rev}: {val === null ? "—" : val ? "Risk" : "Clear"}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      updateReview(clause.clause_id, {
                        adjudicated_is_risky: true,
                      })
                    }
                    className={cn(
                      "inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
                      adj === true
                        ? "bg-[var(--risk-solid)] border-[var(--risk-solid)] text-white"
                        : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--risk-solid)]"
                    )}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Final: Risky</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateReview(clause.clause_id, {
                        adjudicated_is_risky: false,
                        adjudicated_categories: [],
                      })
                    }
                    className={cn(
                      "inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
                      adj === false
                        ? "bg-[var(--safe-solid)] border-[var(--safe-solid)] text-white"
                        : "bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--safe-solid)]"
                    )}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Final: Clear</span>
                  </button>
                </div>
              </div>

              {adj === true && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {RISK_CATEGORY_LIST.map((cat) => {
                    const picked = selectedCats.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => toggleCategory(clause.clause_id, cat.id)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                          picked ? "badge-brand" : "badge-neutral"
                        )}
                      >
                        {locale === "en" ? cat.short_en : cat.short_tr}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={rec?.notes ?? ""}
                  onChange={(e) =>
                    updateReview(clause.clause_id, { notes: e.target.value })
                  }
                  placeholder="Enter legal adjudication rationale or dispute notes…"
                  className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand)] focus:outline-none"
                />
                {!blindMode && draft && (
                  <div className="inline-flex items-center gap-1.5 rounded-xl badge-warn px-3 py-2 text-xs font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      AI Draft:{" "}
                      {draft.is_risky
                        ? draft.risk_categories
                            .map((c) => RISK_TAXONOMY[c]?.short_en ?? c)
                            .join(", ")
                        : "Clear"}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
