"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Database,
  FileText,
  GitCompareArrows,
  Globe,
  KeyRound,
  LayoutDashboard,
  Moon,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  X,
} from "lucide-react";
import type {
  AnalysisMethodId,
  Locale,
  ProcessedDocument,
} from "@/lib/types";
import { cn, DEMO_MATTER_LABELS } from "@/lib/taxonomy";
import { ActionButton, EASE_FRESH } from "./ui/MotionPrimitives";

interface ApiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  apiKey: string;
  onApiKeyChange: (k: string) => void;
  modelName: string;
  onModelNameChange: (m: string) => void;
  forceDemo: boolean;
  onForceDemoChange: (v: boolean) => void;
  hasServerKey: boolean;
}

export function ApiSettingsModal({
  open,
  onClose,
  apiKey,
  onApiKeyChange,
  modelName,
  onModelNameChange,
  forceDemo,
  onForceDemoChange,
  hasServerKey,
}: ApiSettingsModalProps) {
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
            transition={{ duration: 0.2, ease: EASE_FRESH }}
            onClick={(e) => e.stopPropagation()}
            className="surface-elevated w-full max-w-lg rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl badge-brand">
                  <Settings2 className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    Inference Engine & API
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Choose between Simulation Mode and Live OpenAI execution.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onForceDemoChange(true)}
                  className={cn(
                    "rounded-xl border p-3.5 text-left transition cursor-pointer",
                    forceDemo
                      ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-muted-card)] hover:border-[var(--border-strong)]"
                  )}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--brand)]" />
                    <span>Simulation Engine</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    Zero-cost deterministic 3-pipeline demonstration.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onForceDemoChange(false)}
                  className={cn(
                    "rounded-xl border p-3.5 text-left transition cursor-pointer",
                    !forceDemo
                      ? "border-[var(--safe-solid)] bg-[var(--safe-soft)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-muted-card)] hover:border-[var(--border-strong)]"
                  )}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                    <KeyRound className="h-3.5 w-3.5 text-[var(--safe-solid)]" />
                    <span>Live OpenAI API</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {hasServerKey
                      ? "Server .env API key detected."
                      : "Enter an ephemeral session API key below."}
                  </p>
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Target Model
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onModelNameChange(m)}
                      className={cn(
                        "rounded-lg border py-2 font-mono text-xs font-semibold transition cursor-pointer",
                        modelName === m
                          ? "badge-brand"
                          : "border-[var(--border-subtle)] bg-[var(--bg-muted-card)] text-[var(--text-secondary)]"
                      )}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  OpenAI API Key{" "}
                  <span className="normal-case font-normal">
                    (in-memory session only)
                  </span>
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => {
                    onApiKeyChange(e.target.value);
                    if (e.target.value.trim()) onForceDemoChange(false);
                  }}
                  placeholder="sk-..."
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              <div className="surface-inset rounded-xl p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                <ShieldCheck className="mr-1.5 inline h-3.5 w-3.5 text-[var(--safe-solid)]" />
                Keys are never persisted to disk or git. Set{" "}
                <code className="font-mono font-semibold text-[var(--text-primary)]">
                  CLAUSEGUARD_API_URL
                </code>{" "}
                to connect directly to the team&apos;s Python{" "}
                <code className="font-mono font-semibold text-[var(--text-primary)]">
                  src/pipeline.py
                </code>{" "}
                service.
              </div>
            </div>

            <div className="flex justify-end">
              <ActionButton variant="primary" size="sm" onClick={onClose}>
                Save Configuration
              </ActionButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  theme: "dark" | "light";
  referenceDocuments: ProcessedDocument[];
  onSelectDoc: (doc: ProcessedDocument) => void;
  onSwitchView: (v: "overview" | "studio" | "compare" | "governance") => void;
  onSelectMethod: (m: AnalysisMethodId) => void;
  onOpenIntake: () => void;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
}

export function CommandPalette({
  open,
  onClose,
  locale,
  theme,
  referenceDocuments,
  onSelectDoc,
  onSwitchView,
  onSelectMethod,
  onOpenIntake,
  onToggleTheme,
  onToggleLocale,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  const closePalette = () => {
    setQuery("");
    onClose();
  };

  const items = [
    {
      id: "act-upload",
      group: "Actions",
      label: "Upload or Paste New Agreement",
      meta: "PDF / DOCX / TXT",
      icon: Upload,
      action: () => {
        closePalette();
        onOpenIntake();
      },
    },
    ...referenceDocuments.map((doc) => {
      const m = doc.dataset_id ? DEMO_MATTER_LABELS[doc.dataset_id] : undefined;
      return {
        id: `doc-${doc.document_id}`,
        group: "Agreements",
        label: m?.title_en || doc.source_name,
        meta: `${doc.dataset_id || doc.source_name} · ${doc.language.toUpperCase()}`,
        icon: FileText,
        action: () => {
          onSelectDoc(doc);
          onSwitchView("studio");
          closePalette();
        },
      };
    }),
    {
      id: "nav-overview",
      group: "Navigation",
      label: "Executive Overview",
      meta: "Home",
      icon: LayoutDashboard,
      action: () => {
        onSwitchView("overview");
        closePalette();
      },
    },
    {
      id: "nav-compare",
      group: "Navigation",
      label: "Pipeline Benchmark (Method A vs B vs C)",
      meta: "Compare",
      icon: GitCompareArrows,
      action: () => {
        onSwitchView("compare");
        closePalette();
      },
    },
    {
      id: "nav-gov",
      group: "Navigation",
      label: "Corpus, CUAD Explorer & Human Review",
      meta: "Datasets",
      icon: Database,
      action: () => {
        onSwitchView("governance");
        closePalette();
      },
    },
    {
      id: "method-c",
      group: "Pipeline",
      label: "Switch Active Pipeline to Method C (Extractor + Critic)",
      meta: "Recommended",
      icon: Sparkles,
      action: () => {
        onSelectMethod("C");
        onSwitchView("studio");
        closePalette();
      },
    },
    {
      id: "toggle-theme",
      group: "Preferences",
      label:
        theme === "light"
          ? "Switch to Midnight Dark Theme"
          : "Switch to Fresh Light Theme",
      meta: "Theme",
      icon: theme === "light" ? Moon : Sun,
      action: () => {
        onToggleTheme();
        closePalette();
      },
    },
    {
      id: "toggle-locale",
      group: "Preferences",
      label:
        locale === "en"
          ? "Switch UI Language to Turkish (TR)"
          : "Switch UI Language to English (EN)",
      meta: "EN / TR",
      icon: Globe,
      action: () => {
        onToggleLocale();
        closePalette();
      },
    },
  ].filter((it) =>
    `${it.label} ${it.meta} ${it.group}`
      .toLowerCase()
      .includes(query.toLowerCase())
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={closePalette}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 backdrop-blur-sm pt-20 p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.18, ease: EASE_FRESH }}
            onClick={(e) => e.stopPropagation()}
            className="surface-elevated w-full max-w-xl overflow-hidden rounded-2xl"
          >
            <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5">
              <Search className="h-4 w-4 text-[var(--brand)]" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search agreements, views, or actions…"
                className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <kbd className="rounded-md badge-neutral px-1.5 py-0.5 font-mono text-[10px]">
                ESC
              </kbd>
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.action}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0 text-[var(--brand)]" />
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {item.label}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-muted)]">
                      {item.meta}
                    </span>
                  </button>
                );
              })}
              {items.length === 0 && (
                <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No matching agreements or commands.
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
