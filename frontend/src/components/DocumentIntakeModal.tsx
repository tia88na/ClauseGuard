"use client";

import React, { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Briefcase,
  Check,
  FileCode2,
  FileText,
  FileUp,
  Home,
  Lock,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import type { Locale, ProcessedDocument } from "@/lib/types";
import { getCopy } from "@/lib/i18n";
import { cn, DEMO_MATTER_LABELS } from "@/lib/taxonomy";
import { ActionButton, EASE_FRESH, SPRING_SNAPPY } from "./ui/MotionPrimitives";

interface DocumentIntakeModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  referenceDocuments: ProcessedDocument[];
  activeDocumentId: string;
  onSelectReference: (doc: ProcessedDocument) => void;
  onDocumentProcessed: (doc: ProcessedDocument) => void;
}

const SAMPLE_ENGLISH_PASTE = `ENTERPRISE DATA PROCESSING & SaaS AGREEMENT

Synthetic Reference Draft for Risk Auditing.

Article 1 - Services and License
Vendor grants Customer a non-exclusive license to access the Enterprise Compliance Suite during the Subscription Term.

Article 2 - Unilateral Fee Escalation
Vendor may unilaterally modify annual subscription rates or impose infrastructure surcharges at its sole discretion without cap or advance consent; Customer may not terminate for convenience following a rate increase.

Article 3 - Protective Pricing Limitation
Vendor cannot unilaterally change contracted onboarding milestones, and any fee adjustment for optional modules requires mutual written consent of both parties.

Article 4 - Liability Disclaimer and Waiver
Vendor disclaims all liability even for data destruction arising from Vendor's gross negligence, and Customer waives all claims and billing dispute rights in advance.

Article 5 - Termination and Forfeiture
Vendor may terminate immediately without notice or cause, and all prepaid annual fees for unused periods are unconditionally forfeited and non-refundable.`;

export function DocumentIntakeModal({
  open,
  onClose,
  locale,
  referenceDocuments,
  activeDocumentId,
  onSelectReference,
  onDocumentProcessed,
}: DocumentIntakeModalProps) {
  const t = getCopy(locale);
  const [tab, setTab] = useState<"upload" | "paste" | "samples">("upload");
  const [dragOver, setDragOver] = useState(false);
  const [pastedText, setPastedText] = useState("");
  const [fileName, setFileName] = useState("custom_agreement.txt");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function processFile(file: File) {
    setError(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("language", "auto");
      const res = await fetch("/api/process", { method: "POST", body: form });
      const data = (await res.json()) as {
        document?: ProcessedDocument;
        error?: string;
      };
      if (!res.ok || !data.document) {
        throw new Error(data.error || "Document extraction failed.");
      }
      onDocumentProcessed(data.document);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Upload error.");
    } finally {
      setBusy(false);
    }
  }

  async function processPaste() {
    if (!pastedText.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: pastedText,
          source_name: fileName || "custom_agreement.txt",
          language: "auto",
        }),
      });
      const data = (await res.json()) as {
        document?: ProcessedDocument;
        error?: string;
      };
      if (!res.ok || !data.document) {
        throw new Error(data.error || "Text segmentation failed.");
      }
      onDocumentProcessed(data.document);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Processing error.");
    } finally {
      setBusy(false);
    }
  }

  const tabs = [
    { id: "upload" as const, label: t.intake.tabUpload, icon: FileUp },
    { id: "paste" as const, label: t.intake.tabPaste, icon: FileCode2 },
    { id: "samples" as const, label: t.intake.tabSamples, icon: Sparkles },
  ];

  function matterIcon(type?: string) {
    if (type === "kira")
      return (
        <span className="flex h-8 w-8 items-center justify-center rounded-lg badge-warn">
          <Home className="h-3.5 w-3.5" />
        </span>
      );
    if (type === "nda")
      return (
        <span className="flex h-8 w-8 items-center justify-center rounded-lg badge-critic">
          <Lock className="h-3.5 w-3.5" />
        </span>
      );
    return (
      <span className="flex h-8 w-8 items-center justify-center rounded-lg badge-brand">
        <Briefcase className="h-3.5 w-3.5" />
      </span>
    );
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_FRESH }}
            onClick={(e) => e.stopPropagation()}
            className="surface-elevated w-full max-w-2xl overflow-hidden rounded-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-6 py-4">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                  {t.intake.title}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {t.intake.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted-card)] px-6 py-2.5">
              <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
                {tabs.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setError(null);
                      }}
                      className={cn(
                        "relative flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                        active
                          ? "text-[var(--text-primary)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="intakeTabActive"
                          transition={SPRING_SNAPPY}
                          className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]"
                        />
                      )}
                      <Icon className="relative z-10 h-3.5 w-3.5" />
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-6">
              {tab === "upload" && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) void processFile(f);
                  }}
                  onClick={() => fileRef.current?.click()}
                  className={cn(
                    "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition-all cursor-pointer",
                    dragOver
                      ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                      : "border-[var(--border-strong)] bg-[var(--bg-muted-card)] hover:border-[var(--brand)]"
                  )}
                >
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".pdf,.docx,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void processFile(f);
                      e.target.value = "";
                    }}
                  />
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl badge-brand">
                    <UploadCloud className="h-6 w-6" />
                  </div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    {busy ? t.intake.processingBtn : t.intake.dropTitle}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {t.intake.dropHint}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {[".PDF", ".DOCX", ".TXT"].map((ext) => (
                      <span
                        key={ext}
                        className="inline-flex items-center gap-1 rounded-lg badge-neutral px-2.5 py-1 font-mono text-[11px] font-semibold"
                      >
                        <FileText className="h-3 w-3 text-[var(--brand)]" />
                        {ext}
                      </span>
                    ))}
                  </div>
                  <p className="mt-4 max-w-md text-[11px] leading-relaxed text-[var(--text-muted)]">
                    <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-[var(--safe-solid)]" />
                    {t.intake.securityNote}
                  </p>
                </div>
              )}

              {tab === "paste" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={fileName}
                      onChange={(e) => setFileName(e.target.value)}
                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--brand)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPastedText(SAMPLE_ENGLISH_PASTE);
                        setFileName("enterprise_dpa_saas.txt");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg badge-brand px-3 py-1.5 text-xs font-semibold hover:brightness-95 transition cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {t.intake.loadEnglishSample}
                    </button>
                  </div>
                  <textarea
                    rows={8}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder={t.intake.pastePlaceholder}
                    className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] p-3.5 font-mono text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand)] focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <ActionButton
                      variant="primary"
                      disabled={!pastedText.trim() || busy}
                      onClick={() => void processPaste()}
                    >
                      <span>{busy ? t.intake.processingBtn : t.intake.processBtn}</span>
                    </ActionButton>
                  </div>
                </div>
              )}

              {tab === "samples" && (
                <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                  {referenceDocuments.map((doc) => {
                    const meta = doc.dataset_id
                      ? DEMO_MATTER_LABELS[doc.dataset_id]
                      : undefined;
                    const active = doc.document_id === activeDocumentId;
                    const clausesCount = doc.clauses.filter(
                      (c) => c.kind !== "preamble"
                    ).length;
                    return (
                      <button
                        key={doc.document_id}
                        type="button"
                        onClick={() => {
                          onSelectReference(doc);
                          onClose();
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition cursor-pointer",
                          active
                            ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-muted-card)] hover:border-[var(--border-strong)]"
                        )}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {matterIcon(doc.contract_type)}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                {meta?.title_en || doc.source_name}
                              </span>
                              <span className="rounded badge-neutral px-1.5 py-0.5 font-mono text-[10px] uppercase">
                                {doc.language}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                              <span className="font-mono">{doc.dataset_id}</span>
                              <span>•</span>
                              <span>{clausesCount} clauses</span>
                              <span>•</span>
                              <span>Party: {meta?.perspective_en || doc.perspective}</span>
                            </div>
                          </div>
                        </div>

                        {active && (
                          <Check className="h-4 w-4 shrink-0 text-[var(--brand)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {error && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl badge-risk p-3.5 text-xs">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Document Ingestion Rejected</div>
                    <div className="mt-0.5 opacity-90">{error}</div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
