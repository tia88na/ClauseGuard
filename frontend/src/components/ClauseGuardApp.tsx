"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Command,
  Database,
  FileSearch,
  GitCompareArrows,
  Globe,
  LayoutDashboard,
  Moon,
  Play,
  Settings2,
  Shield,
  Sun,
  Upload,
  UserCheck,
} from "lucide-react";
import type {
  AnalysisMethodId,
  AnalysisResponse,
  CuadDocumentSummary,
  DemoLabelRecord,
  HumanReviewRecord,
  Locale,
  ProcessedDocument,
  RepoMeasuredBenchmarks,
} from "@/lib/types";
import { getCopy } from "@/lib/i18n";
import { cn, DEMO_MATTER_LABELS } from "@/lib/taxonomy";
import {
  ActionButton,
  EASE_FRESH,
  LiveStatusDot,
  SPRING_SNAPPY,
} from "./ui/MotionPrimitives";
import { ExecutiveOverview } from "./ExecutiveOverview";
import { PipelineProgressBanner } from "./PipelineProgressBanner";
import { SourceDocumentViewer } from "./SourceDocumentViewer";
import { ClauseFindingsPanel } from "./ClauseFindingsPanel";
import { MethodComparisonLab } from "./MethodComparisonLab";
import { DatasetCuadExplorer } from "./DatasetCuadExplorer";
import { DocumentIntakeModal } from "./DocumentIntakeModal";
import {
  ApiSettingsModal,
  CommandPalette,
  type EngineMode,
} from "./SettingsAndPalette";

export interface InitialAppData {
  referenceDocuments: ProcessedDocument[];
  initialAnalysis: AnalysisResponse;
  benchmarks: RepoMeasuredBenchmarks | null;
  automatedTestsCount: number;
  runtime: {
    defaultModel: string;
    fastApiUrl: string;
    fastApiReachable: boolean;
    hasGoogleKey: boolean;
    hasOpenAiKey: boolean;
  };
  dataset: {
    demo_manifest: {
      documents: number;
      labeled_clauses: number;
      planted_risky_clauses: number;
      non_target_risk_clauses: number;
      human_reviewed: number;
      split_note: string;
      evaluation_note: string;
    };
    demo_documents: ProcessedDocument[];
    draft_labels: DemoLabelRecord[];
    review_template: HumanReviewRecord[];
    cuad_manifest: {
      documents: number;
      qa_records: number;
      answer_spans: number;
      unanswerable_qa_records: number;
      categories: string[];
      license: string;
      attribution: string;
      note: string;
      seed: number;
    };
    cuad_summaries: CuadDocumentSummary[];
    verification: {
      tests_run?: number;
      failures?: number;
      errors?: number;
      passed?: boolean;
      run_at_utc?: string;
      model_evaluation_performed?: boolean;
    } | null;
  };
}

type ActiveView = "overview" | "studio" | "compare" | "governance";

const PERSPECTIVE_QUICK_TR = [
  "kiracı",
  "müşteri",
  "bilgiyi alan",
  "hizmet sağlayıcı",
];

const PERSPECTIVE_QUICK_EN = [
  "Client",
  "Tenant",
  "Receiving Party",
  "Service Provider",
];

export function ClauseGuardApp({ initial }: { initial: InitialAppData }) {
  const [locale, setLocale] = useState<Locale>("en");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [activeView, setActiveView] = useState<ActiveView>("overview");

  const [activeDocument, setActiveDocument] = useState<ProcessedDocument>(
    initial.referenceDocuments[0]
  );
  const [perspective, setPerspective] = useState<string>(
    initial.referenceDocuments[0]?.perspective || "Client"
  );
  const [analysis, setAnalysis] = useState<AnalysisResponse>(
    initial.initialAnalysis
  );
  const [activeMethod, setActiveMethod] = useState<AnalysisMethodId>("C");
  const [selectedClauseId, setSelectedClauseId] = useState<string | null>(() => {
    const firstRisky = initial.initialAnalysis.methods.C.findings.find(
      (f) => f.is_risky
    );
    return firstRisky?.clause_id ?? null;
  });

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [engineMode, setEngineMode] = useState<EngineMode>("auto");
  const [apiKey, setApiKey] = useState("");
  const [modelName, setModelName] = useState(
    initial.runtime.defaultModel || "gemini-3.5-flash-lite"
  );
  const [fastApiUrl, setFastApiUrl] = useState(
    initial.runtime.fastApiUrl || "http://127.0.0.1:8000"
  );
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const t = getCopy(locale);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setSettingsOpen(false);
        setIntakeOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const runAnalysis = useCallback(
    async (docToAnalyze: ProcessedDocument, party: string) => {
      setIsAnalyzing(true);
      setAnalysisError(null);
      const started = Date.now();
      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (apiKey.trim() && engineMode !== "simulation") {
          headers["x-llm-api-key"] = apiKey.trim();
        }
        const provider =
          engineMode === "openai"
            ? "openai"
            : engineMode === "gemini"
              ? "gemini"
              : undefined;
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers,
          body: JSON.stringify({
            document: docToAnalyze,
            perspective: party,
            engine: engineMode,
            provider,
            model_name: modelName,
            fastapi_url: fastApiUrl,
            force_demo: engineMode === "simulation",
          }),
        });
        const data = (await res.json()) as {
          analysis?: AnalysisResponse;
          error?: string;
        };
        if (!res.ok || !data.analysis) {
          throw new Error(data.error || "Contract audit failed.");
        }

        const elapsed = Date.now() - started;
        if (data.analysis.mode === "demo_simulation" && elapsed < 700) {
          await new Promise((r) => setTimeout(r, 700 - elapsed));
        }

        setAnalysis(data.analysis);
        const firstRisky = data.analysis.methods[activeMethod].findings.find(
          (f) => f.is_risky
        );
        setSelectedClauseId(
          firstRisky?.clause_id ??
            data.analysis.methods[activeMethod].findings[0]?.clause_id ??
            null
        );
      } catch (err: unknown) {
        setAnalysisError(
          err instanceof Error ? err.message : "Analysis failed."
        );
      } finally {
        setIsAnalyzing(false);
      }
    },
    [apiKey, engineMode, modelName, fastApiUrl, activeMethod]
  );

  const handleSelectMatter = useCallback(
    (doc: ProcessedDocument) => {
      const meta = doc.dataset_id ? DEMO_MATTER_LABELS[doc.dataset_id] : undefined;
      // Preserve canonical Turkish party labels for Turkish corpus contracts so
      // FastAPI `/api/analyze-demo/{id}` and simulation templates match seamlessly.
      const nextParty =
        doc.language === "tr"
          ? doc.perspective || perspective
          : meta?.perspective_en || doc.perspective || perspective;
      setActiveDocument(doc);
      setPerspective(nextParty);
      setActiveView("studio");
      void runAnalysis(doc, nextParty);
    },
    [perspective, runAnalysis]
  );

  const handleDocumentProcessed = useCallback(
    (doc: ProcessedDocument) => {
      const trToEn: Record<string, string> = {
        kiracı: "Tenant",
        müşteri: "Client",
        "bilgiyi alan": "Receiving Party",
        "hizmet sağlayıcı": "Service Provider",
      };
      const enToTr: Record<string, string> = {
        tenant: "kiracı",
        client: "müşteri",
        "receiving party": "bilgiyi alan",
        "service provider": "hizmet sağlayıcı",
      };
      const lower = perspective.trim().toLowerCase();
      const nextParty =
        doc.language === "en"
          ? trToEn[lower] ?? perspective
          : doc.language === "tr"
            ? enToTr[lower] ?? perspective
            : perspective;
      setActiveDocument(doc);
      setPerspective(nextParty);
      setActiveView("studio");
      void runAnalysis(doc, nextParty);
    },
    [perspective, runAnalysis]
  );

  const navItems: Array<{
    id: ActiveView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "overview", label: t.nav.overview, icon: LayoutDashboard },
    { id: "studio", label: t.nav.studio, icon: FileSearch },
    { id: "compare", label: t.nav.compare, icon: GitCompareArrows },
    { id: "governance", label: t.nav.dataset, icon: Database },
  ];

  const activeMatterMeta = activeDocument.dataset_id
    ? DEMO_MATTER_LABELS[activeDocument.dataset_id]
    : undefined;
  const isLive =
    analysis.mode === "live_llm" || analysis.mode === "external_backend";
  const engineStatusLabel =
    analysis.mode === "external_backend"
      ? "FastAPI Live"
      : analysis.mode === "live_llm"
        ? "Live LLM"
        : initial.runtime.fastApiReachable
          ? "FastAPI Ready"
          : "Simulation";

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] hero-atmosphere">
      {/* Fresh Luminous Sticky Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-nav)] backdrop-blur-xl no-print">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => setActiveView("overview")}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand)] text-white shadow-[var(--shadow-brand)] transition-transform duration-200 group-hover:scale-105">
              <Shield className="h-5 w-5 stroke-[2.3]" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-[16px] font-extrabold tracking-tight text-[var(--text-primary)]">
                  ClauseGuard
                </span>
                <span className="hidden sm:inline-block rounded-md badge-brand px-1.5 py-0.5 font-mono text-[9.5px] font-bold">
                  AI
                </span>
              </div>
              <span className="hidden sm:block text-[10.5px] font-medium text-[var(--text-muted)]">
                {t.brandSub}
              </span>
            </div>
          </button>

          {/* Center Clean Navigation Pills */}
          <nav className="hidden md:flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={cn(
                    "relative flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                    active
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="freshTopNavPill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]"
                    />
                  )}
                  <Icon
                    className={cn(
                      "relative z-10 h-3.5 w-3.5",
                      active ? "text-[var(--brand)]" : ""
                    )}
                  />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden xl:inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition cursor-pointer shadow-[var(--shadow-xs)]"
              title="Quick Command Search"
            >
              <Command className="h-3.5 w-3.5" />
              <span className="font-mono text-[11px]">⌘K</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={cn(
                "hidden sm:inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                isLive || initial.runtime.fastApiReachable
                  ? "badge-safe"
                  : "badge-neutral hover:border-[var(--border-strong)]"
              )}
              title={
                isLive
                  ? "Live inference active — verified results"
                  : "Engine & FastAPI Settings (Switch to FastAPI Live for verified measurements)"
              }
            >
              <LiveStatusDot
                tone={isLive || initial.runtime.fastApiReachable ? "safe" : "brand"}
                pulse={isLive || initial.runtime.fastApiReachable}
              />
              <span>{engineStatusLabel}</span>
              <Settings2 className="h-3 w-3 opacity-70" />
            </button>

            <button
              type="button"
              onClick={() => setLocale((l) => (l === "en" ? "tr" : "en"))}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition cursor-pointer shadow-[var(--shadow-xs)]"
              title="Switch Language"
            >
              <Globe className="h-3.5 w-3.5 text-[var(--brand)]" />
              <span>{locale.toUpperCase()}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setTheme((th) => (th === "light" ? "dark" : "light"))
              }
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--brand)] transition cursor-pointer shadow-[var(--shadow-xs)]"
              aria-label="Toggle Light / Dark Theme"
              title={theme === "light" ? "Switch to Dark Mode" : "Switch to Fresh Light Mode"}
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            <ActionButton
              variant="primary"
              size="sm"
              onClick={() => setIntakeOpen(true)}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{t.topbar.newContract}</span>
            </ActionButton>
          </div>
        </div>

        {/* Mobile Nav */}
        <div className="flex md:hidden items-center gap-1 overflow-x-auto border-t border-[var(--border-subtle)] px-4 py-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer",
                  active ? "bg-[var(--brand)] text-white" : "text-[var(--text-secondary)]"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Generous Workspace Canvas */}
      <main className="flex-1 mx-auto w-full max-w-[1360px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <AnimatePresence mode="wait">
          {activeView === "overview" && (
            <motion.div
              key="view-overview"
              initial={{ opacity: 0, y: 10, scale: 0.994 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.994 }}
              transition={{ duration: 0.26, ease: EASE_FRESH }}
            >
              <ExecutiveOverview
                locale={locale}
                referenceDocuments={initial.referenceDocuments}
                activeDocumentId={activeDocument.document_id}
                automatedTestsCount={initial.automatedTestsCount}
                benchmarks={initial.benchmarks}
                onOpenStudio={() => setActiveView("studio")}
                onOpenIntake={() => setIntakeOpen(true)}
                onOpenBenchmark={() => setActiveView("compare")}
                onSelectMatter={handleSelectMatter}
              />
            </motion.div>
          )}

          {activeView === "studio" && (
            <motion.div
              key="view-studio"
              initial={{ opacity: 0, y: 10, scale: 0.994 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.994 }}
              transition={{ duration: 0.26, ease: EASE_FRESH }}
              className="space-y-5"
            >
              {/* Clean Single-Row Studio Matter Bar */}
              <div className="surface-card rounded-2xl px-5 py-3.5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  <select
                    value={
                      initial.referenceDocuments.some(
                        (d) => d.document_id === activeDocument.document_id
                      )
                        ? activeDocument.document_id
                        : "__custom__"
                    }
                    onChange={(e) => {
                      const found = initial.referenceDocuments.find(
                        (d) => d.document_id === e.target.value
                      );
                      if (found) handleSelectMatter(found);
                    }}
                    className="max-w-xs sm:max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3.5 py-2 text-xs font-bold text-[var(--text-primary)] focus:border-[var(--brand)] focus:outline-none cursor-pointer"
                  >
                    {!initial.referenceDocuments.some(
                      (d) => d.document_id === activeDocument.document_id
                    ) && (
                      <option value="__custom__">
                        Uploaded: {activeDocument.source_name}
                      </option>
                    )}
                    {initial.referenceDocuments.some(
                      (d) => d.language === "en"
                    ) && (
                      <optgroup
                        label={`English Demo Contracts (${
                          initial.referenceDocuments.filter(
                            (d) => d.language === "en"
                          ).length
                        })`}
                      >
                        {initial.referenceDocuments
                          .filter((d) => d.language === "en")
                          .map((doc) => {
                            const m = doc.dataset_id
                              ? DEMO_MATTER_LABELS[doc.dataset_id]
                              : undefined;
                            return (
                              <option
                                key={doc.document_id}
                                value={doc.document_id}
                              >
                                {m?.title_en || doc.source_name}
                              </option>
                            );
                          })}
                      </optgroup>
                    )}
                    <optgroup
                      label={`Turkish Benchmark Corpus (${
                        initial.referenceDocuments.filter(
                          (d) => d.language !== "en"
                        ).length
                      })`}
                    >
                      {initial.referenceDocuments
                        .filter((d) => d.language !== "en")
                        .map((doc) => {
                          const m = doc.dataset_id
                            ? DEMO_MATTER_LABELS[doc.dataset_id]
                            : undefined;
                          return (
                            <option
                              key={doc.document_id}
                              value={doc.document_id}
                            >
                              {m?.title_en || doc.source_name}
                            </option>
                          );
                        })}
                    </optgroup>
                  </select>

                  <span
                    className={cn(
                      "rounded-md px-2 py-1 font-mono text-[10.5px] font-bold uppercase",
                      activeDocument.language === "en"
                        ? "badge-brand"
                        : "badge-neutral"
                    )}
                  >
                    {activeDocument.language.toUpperCase()}
                  </span>

                  {activeMatterMeta?.highlight_note_en && (
                    <span className="rounded-full badge-critic px-3 py-1 text-[11px] font-semibold">
                      {activeMatterMeta.highlight_note_en}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-[var(--brand)] shrink-0" />
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">
                      {t.studio.perspectiveLabel}:
                    </span>
                    <input
                      type="text"
                      value={perspective}
                      onChange={(e) => setPerspective(e.target.value)}
                      className="w-28 bg-transparent text-xs font-bold text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>

                  <div className="hidden 2xl:flex items-center gap-1">
                    {(activeDocument.language === "tr"
                      ? PERSPECTIVE_QUICK_TR
                      : PERSPECTIVE_QUICK_EN
                    ).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPerspective(p)}
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                          perspective.toLowerCase() === p.toLowerCase()
                            ? "badge-brand"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        {p}
                      </button>
                    ))}
                  </div>

                  <ActionButton
                    variant="primary"
                    size="sm"
                    disabled={isAnalyzing}
                    onClick={() => void runAnalysis(activeDocument, perspective)}
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>
                      {isAnalyzing ? t.studio.analyzing : t.studio.reanalyze}
                    </span>
                  </ActionButton>
                </div>
              </div>

              <AnimatePresence>
                {isAnalyzing && (
                  <PipelineProgressBanner locale={locale} active={isAnalyzing} />
                )}
              </AnimatePresence>

              {analysisError && (
                <div className="rounded-xl badge-risk px-4 py-3 text-xs font-semibold">
                  {analysisError}
                </div>
              )}

              {/* Dual-Pane Synchronized Legal Workspace */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="lg:col-span-6">
                  <SourceDocumentViewer
                    locale={locale}
                    document={activeDocument}
                    findings={analysis.methods[activeMethod].findings}
                    selectedClauseId={selectedClauseId}
                    onSelectClause={setSelectedClauseId}
                  />
                </div>
                <div className="lg:col-span-6">
                  <ClauseFindingsPanel
                    locale={locale}
                    document={activeDocument}
                    analysis={analysis}
                    activeMethod={activeMethod}
                    onMethodChange={setActiveMethod}
                    selectedClauseId={selectedClauseId}
                    onSelectClause={setSelectedClauseId}
                  />
                </div>
              </div>
            </motion.div>
          )}

          {activeView === "compare" && (
            <motion.div
              key="view-compare"
              initial={{ opacity: 0, y: 10, scale: 0.994 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.994 }}
              transition={{ duration: 0.26, ease: EASE_FRESH }}
            >
              <MethodComparisonLab
                locale={locale}
                document={activeDocument}
                analysis={analysis}
                benchmarks={initial.benchmarks}
                onInspectInStudio={(method, clauseId) => {
                  setActiveMethod(method);
                  if (clauseId) setSelectedClauseId(clauseId);
                  setActiveView("studio");
                }}
              />
            </motion.div>
          )}

          {activeView === "governance" && (
            <motion.div
              key="view-governance"
              initial={{ opacity: 0, y: 10, scale: 0.994 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.994 }}
              transition={{ duration: 0.26, ease: EASE_FRESH }}
            >
              <DatasetCuadExplorer locale={locale} dataset={initial.dataset} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-5 text-xs text-[var(--text-muted)] no-print">
        <div className="mx-auto flex max-w-[1360px] flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[var(--brand)]" />
            <span className="font-semibold text-[var(--text-primary)]">
              ClauseGuard
            </span>
            <span>· Enterprise Contract Risk Intelligence · SWE015</span>
          </div>
          <span>
            CUAD (CC BY 4.0) & Synthetic Corpus · Decision Support Only
          </span>
        </div>
      </footer>

      {/* Modals */}
      <DocumentIntakeModal
        open={intakeOpen}
        onClose={() => setIntakeOpen(false)}
        locale={locale}
        referenceDocuments={initial.referenceDocuments}
        activeDocumentId={activeDocument.document_id}
        onSelectReference={handleSelectMatter}
        onDocumentProcessed={handleDocumentProcessed}
      />

      <ApiSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        locale={locale}
        engineMode={engineMode}
        onEngineModeChange={setEngineMode}
        apiKey={apiKey}
        onApiKeyChange={setApiKey}
        modelName={modelName}
        onModelNameChange={setModelName}
        fastApiUrl={fastApiUrl}
        onFastApiUrlChange={setFastApiUrl}
        hasGoogleKey={initial.runtime.hasGoogleKey}
        hasOpenAiKey={initial.runtime.hasOpenAiKey}
        initialFastApiReachable={initial.runtime.fastApiReachable}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        locale={locale}
        theme={theme}
        referenceDocuments={initial.referenceDocuments}
        onSelectDoc={handleSelectMatter}
        onSwitchView={setActiveView}
        onSelectMethod={setActiveMethod}
        onOpenIntake={() => setIntakeOpen(true)}
        onToggleTheme={() => setTheme((th) => (th === "light" ? "dark" : "light"))}
        onToggleLocale={() => setLocale((l) => (l === "en" ? "tr" : "en"))}
      />
    </div>
  );
}
