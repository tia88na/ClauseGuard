"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  Database,
  FileText,
  GitCompareArrows,
  Globe,
  KeyRound,
  LayoutDashboard,
  Moon,
  RefreshCw,
  Search,
  Server,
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

export type EngineMode =
  | "auto"
  | "fastapi"
  | "gemini"
  | "openai"
  | "simulation";

interface ApiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  engineMode: EngineMode;
  onEngineModeChange: (m: EngineMode) => void;
  apiKey: string;
  onApiKeyChange: (k: string) => void;
  modelName: string;
  onModelNameChange: (m: string) => void;
  fastApiUrl: string;
  onFastApiUrlChange: (url: string) => void;
  hasGoogleKey: boolean;
  hasOpenAiKey: boolean;
  initialFastApiReachable: boolean;
}

const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
];

const OPENAI_MODELS = ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"];

export function ApiSettingsModal({
  open,
  onClose,
  engineMode,
  onEngineModeChange,
  apiKey,
  onApiKeyChange,
  modelName,
  onModelNameChange,
  fastApiUrl,
  onFastApiUrlChange,
  hasGoogleKey,
  hasOpenAiKey,
  initialFastApiReachable,
}: ApiSettingsModalProps) {
  const [fastApiStatus, setFastApiStatus] = useState<
    "idle" | "checking" | "online" | "offline"
  >(initialFastApiReachable ? "online" : "idle");

  async function probeFastApi() {
    setFastApiStatus("checking");
    try {
      const res = await fetch(
        `/api/health?url=${encodeURIComponent(fastApiUrl)}`
      );
      const data = (await res.json()) as {
        fastapi?: { reachable?: boolean };
      };
      setFastApiStatus(data.fastapi?.reachable ? "online" : "offline");
    } catch {
      setFastApiStatus("offline");
    }
  }

  const showGeminiModels = engineMode === "gemini" || engineMode === "auto";
  const showOpenAiModels = engineMode === "openai";
  const modelChoices = showOpenAiModels ? OPENAI_MODELS : GEMINI_MODELS;

  const modes: Array<{
    id: EngineMode;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "auto",
      title: "Auto (Recommended)",
      desc: "Uses FastAPI src/api.py if live, else Gemini/OpenAI .env key, else Simulation.",
      icon: Sparkles,
    },
    {
      id: "fastapi",
      title: "FastAPI Bridge (:8000)",
      desc: "Connects directly to Python uvicorn src.api:app TwoStageAnalyzer.",
      icon: Server,
    },
    {
      id: "gemini",
      title: "Google Gemini Direct",
      desc: hasGoogleKey
        ? "GOOGLE_API_KEY detected from .env."
        : "Calls Gemini free-tier API directly via session key.",
      icon: KeyRound,
    },
    {
      id: "openai",
      title: "OpenAI Direct",
      desc: hasOpenAiKey
        ? "OPENAI_API_KEY detected from .env."
        : "Optional OpenAI execution via session key.",
      icon: KeyRound,
    },
    {
      id: "simulation",
      title: "Simulation Engine",
      desc: "Zero-cost instant demonstration across Methods A, B, and C.",
      icon: ShieldCheck,
    },
  ];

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
            className="surface-elevated w-full max-w-xl rounded-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl badge-brand">
                  <Settings2 className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    Inference Engine & Backend Integration
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Connect to Python FastAPI (`src/api.py`), Google Gemini, OpenAI, or Simulation.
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

            {/* Engine Mode Selector */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {modes.map((m) => {
                const Icon = m.icon;
                const active = engineMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onEngineModeChange(m.id);
                      if (m.id === "gemini" && !modelName.startsWith("gemini")) {
                        onModelNameChange("gemini-3.5-flash-lite");
                      } else if (m.id === "openai" && !modelName.startsWith("gpt")) {
                        onModelNameChange("gpt-4o-mini");
                      }
                    }}
                    className={cn(
                      "rounded-xl border p-3 text-left transition cursor-pointer",
                      active
                        ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-muted-card)] hover:border-[var(--border-strong)]",
                      m.id === "auto" && "sm:col-span-2"
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                      <Icon className="h-3.5 w-3.5 text-[var(--brand)]" />
                      <span>{m.title}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                      {m.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* FastAPI Bridge URL & Live Health Probe */}
            {(engineMode === "auto" || engineMode === "fastapi") && (
              <div className="surface-inset rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Python FastAPI Bridge URL (`src/api.py`)
                  </label>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
                      fastApiStatus === "online"
                        ? "badge-safe"
                        : fastApiStatus === "offline"
                          ? "badge-warn"
                          : "badge-neutral"
                    )}
                  >
                    {fastApiStatus === "online" && (
                      <CheckCircle2 className="h-3 w-3" />
                    )}
                    {fastApiStatus === "online"
                      ? "Connected"
                      : fastApiStatus === "offline"
                        ? "Not Running"
                        : fastApiStatus === "checking"
                          ? "Checking…"
                          : "Ready to Probe"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={fastApiUrl}
                    onChange={(e) => onFastApiUrlChange(e.target.value)}
                    placeholder="http://127.0.0.1:8000"
                    className="flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--brand)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void probeFastApi()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand)] transition cursor-pointer"
                  >
                    <RefreshCw
                      className={cn(
                        "h-3.5 w-3.5",
                        fastApiStatus === "checking" && "animate-spin"
                      )}
                    />
                    Test
                  </button>
                </div>
                <p className="font-mono text-[10.5px] text-[var(--text-muted)]">
                  Start backend: uvicorn src.api:app --reload --port 8000
                </p>
              </div>
            )}

            {/* Direct LLM Model & Ephemeral Key */}
            {(showGeminiModels || showOpenAiModels) && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Target Model ({showOpenAiModels ? "OpenAI" : "Google Gemini"})
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {modelChoices.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onModelNameChange(m)}
                        className={cn(
                          "rounded-lg border py-2 font-mono text-[11px] font-semibold transition cursor-pointer",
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
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {showOpenAiModels
                      ? "OpenAI API Key"
                      : "Google Gemini API Key"}{" "}
                    <span className="normal-case font-normal">
                      (optional override; root .env auto-loaded)
                    </span>
                  </label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => onApiKeyChange(e.target.value)}
                    placeholder={showOpenAiModels ? "sk-..." : "AIza..."}
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand)] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="surface-inset rounded-xl p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              <ShieldCheck className="mr-1.5 inline h-3.5 w-3.5 text-[var(--safe-solid)]" />
              Credentials stay strictly in memory and are never committed. Root{" "}
              <code className="font-mono font-semibold text-[var(--text-primary)]">
                .env
              </code>{" "}
              values (<code className="font-mono">GOOGLE_API_KEY</code>,{" "}
              <code className="font-mono">GEMINI_API_KEY</code>,{" "}
              <code className="font-mono">MODEL_NAME</code>) are inherited automatically.
            </div>

            <div className="flex justify-end">
              <ActionButton variant="primary" size="sm" onClick={onClose}>
                Save & Apply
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
