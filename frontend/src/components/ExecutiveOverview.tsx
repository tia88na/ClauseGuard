"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  FileCheck2,
  FileSearch,
  GitCompareArrows,
  Home,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import type { Locale, ProcessedDocument } from "@/lib/types";
import { getCopy } from "@/lib/i18n";
import { cn, DEMO_MATTER_LABELS, METHODS_META } from "@/lib/taxonomy";
import {
  ActionButton,
  AnimatedNumber,
  EASE_FRESH,
  FreshCard,
} from "./ui/MotionPrimitives";

interface ExecutiveOverviewProps {
  locale: Locale;
  referenceDocuments: ProcessedDocument[];
  activeDocumentId: string;
  onOpenStudio: () => void;
  onOpenIntake: () => void;
  onOpenBenchmark: () => void;
  onSelectMatter: (doc: ProcessedDocument) => void;
}

const LIVE_SPECIMENS: Array<{
  id: string;
  file: string;
  clause: string;
  category: string;
  offset: string;
  status: "flagged" | "critic_cleared";
  quote: string;
  resolutionTitle: string;
  resolution: string;
  footer: string;
}> = [
  {
    id: "kira01-m3",
    file: "kira_01.pdf",
    clause: "Madde 3 — Kira Bedeli ve Artış (doc_e6e48622169b90d119df:c0004)",
    category: "unilateral_change",
    offset: "raw_text[446:567]",
    status: "flagged" as const,
    quote:
      "Kiraya veren, kira bedelini herhangi bir gerekçe göstermeden istediği tarihte ve istediği oranda tek taraflı artırabilir.",
    resolutionTitle: "Safer Counter-Proposal",
    resolution:
      "Kira bedeli artışı yılda bir kez, yasal TÜFE on iki aylık ortalamasını aşmamak kaydıyla ve en az 30 gün önceden yazılı bildirimle yapılabilir.",
    footer: "Repo Corpus: kira_01 · Perspective: kiracı · Offset Grounded",
  },
  {
    id: "kira01-m5",
    file: "kira_01.pdf",
    clause: "Madde 5 — Teminat / Depozito (doc_e6e48622169b90d119df:c0006)",
    category: "unconditional_forfeiture",
    offset: "raw_text[738:877]",
    status: "flagged" as const,
    quote:
      "Kiracı sözleşme sonunda bütün yükümlülüklerini yerine getirmiş olsa bile verilen teminatın tamamı kiraya verene kalır; iade talep edilemez.",
    resolutionTitle: "Safer Counter-Proposal",
    resolution:
      "Kiracının sözleşme kapsamındaki tüm borç ve teslim yükümlülüklerini eksiksiz yerine getirmesi halinde teminat bedeli tahliyeden itibaren 15 gün içinde iade edilir.",
    footer: "Repo Corpus: kira_01 · Perspective: kiracı · Offset Grounded",
  },
  {
    id: "kira01-m7",
    file: "kira_01.pdf",
    clause: "Madde 7 — Zarar Sorumluluğu (doc_e6e48622169b90d119df:c0008)",
    category: "unlimited_liability",
    offset: "raw_text[1040:1161]",
    status: "flagged" as const,
    quote:
      "Kiracı, kendi kusuru bulunmasa bile binada ve çevrede oluşan her türlü zararı tutar sınırı olmaksızın ödemeyi kabul eder.",
    resolutionTitle: "Safer Counter-Proposal",
    resolution:
      "Kiracı yalnızca kendi kusurundan kaynaklanan ve belgelenen doğrudan zararlardan sorumludur; sorumluluk tutarı yıllık kira bedeli ile sınırlıdır.",
    footer: "Repo Corpus: kira_01 · Perspective: kiracı · Offset Grounded",
  },
];

export function ExecutiveOverview({
  locale,
  referenceDocuments,
  activeDocumentId,
  onOpenStudio,
  onOpenIntake,
  onOpenBenchmark,
  onSelectMatter,
}: ExecutiveOverviewProps) {
  const t = getCopy(locale);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setIdx((prev) => (prev + 1) % LIVE_SPECIMENS.length);
    }, 5600);
    return () => clearInterval(id);
  }, []);

  const current = LIVE_SPECIMENS[idx];
  const isCleared = current.status === "critic_cleared";

  const kpis = [
    {
      label: t.overview.kpiMatters,
      value: 48,
      suffix: "",
      sub: t.overview.kpiMattersSub,
      icon: FileCheck2,
      wellClass: "badge-brand",
    },
    {
      label: t.overview.kpiCuad,
      value: 820,
      suffix: "",
      sub: t.overview.kpiCuadSub,
      icon: BookOpen,
      wellClass: "badge-critic",
    },
    {
      label: t.overview.kpiPipelines,
      value: 3,
      suffix: "",
      sub: t.overview.kpiPipelinesSub,
      icon: GitCompareArrows,
      wellClass: "badge-safe",
    },
    {
      label: t.overview.kpiIntegrity,
      value: 39,
      suffix: "/39",
      sub: t.overview.kpiIntegritySub,
      icon: ShieldCheck,
      wellClass: "badge-warn",
    },
  ];

  function contractIcon(type?: string) {
    if (type === "kira")
      return (
        <span className="flex h-10 w-10 items-center justify-center rounded-xl badge-warn">
          <Home className="h-4.5 w-4.5" />
        </span>
      );
    if (type === "nda")
      return (
        <span className="flex h-10 w-10 items-center justify-center rounded-xl badge-critic">
          <Lock className="h-4.5 w-4.5" />
        </span>
      );
    return (
      <span className="flex h-10 w-10 items-center justify-center rounded-xl badge-brand">
        <Briefcase className="h-4.5 w-4.5" />
      </span>
    );
  }

  return (
    <div className="space-y-12">
      {/* Fresh Sunlit Hero Section */}
      <section className="pt-4 sm:pt-6">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Copy */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE_FRESH }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full badge-brand px-3.5 py-1 text-xs font-semibold">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Enterprise Contract Risk Intelligence</span>
            </div>

            <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em] text-[var(--text-primary)] sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]">
              {t.overview.titleStart}{" "}
              <span className="text-[var(--brand)]">
                {t.overview.titleAccent}
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
              {t.overview.subtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <ActionButton variant="primary" size="lg" onClick={onOpenStudio}>
                <FileSearch className="h-4 w-4" />
                <span>{t.overview.ctaStudio}</span>
                <ArrowRight className="h-4 w-4" />
              </ActionButton>
              <ActionButton variant="secondary" size="lg" onClick={onOpenIntake}>
                <Upload className="h-4 w-4 text-[var(--brand)]" />
                <span>{t.overview.ctaUpload}</span>
              </ActionButton>
            </div>

            {/* Clean Trust Capabilities */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-medium text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--safe-solid)]" />
                PDF, DOCX & UTF-8 TXT
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--safe-solid)]" />
                Verbatim Source Offsets
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--safe-solid)]" />
                3-Pipeline Benchmark
              </span>
            </div>
          </motion.div>

          {/* Right Floating Elevated Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: EASE_FRESH }}
            className="lg:col-span-6"
          >
            <div className="surface-elevated relative overflow-hidden rounded-3xl p-6 sm:p-7">
              {/* Fresh translucent scan hairline */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-blue-500/50 to-transparent animate-fresh-scan z-20"
              />

              {/* Preview Chrome */}
              <div className="mb-5 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0" />
                  <span className="truncate font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {current.file}
                  </span>
                  <span className="hidden sm:inline rounded-md badge-neutral px-2 py-0.5 font-mono text-[10.5px]">
                    {current.offset}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {LIVE_SPECIMENS.map((sp, i) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => setIdx(i)}
                      className={cn(
                        "h-2 rounded-full transition-all duration-300 cursor-pointer",
                        i === idx
                          ? "w-6 bg-[var(--brand)]"
                          : "w-2 bg-[var(--border-strong)] hover:bg-[var(--text-muted)]"
                      )}
                      aria-label={`Preview ${i + 1}`}
                    />
                  ))}
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25, ease: EASE_FRESH }}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                      {isCleared ? (
                        <ShieldCheck className="h-4.5 w-4.5 text-[var(--critic-solid)]" />
                      ) : (
                        <ShieldAlert className="h-4.5 w-4.5 text-[var(--risk-solid)]" />
                      )}
                      <span>{current.clause}</span>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-3 py-0.5 text-[11px] font-semibold",
                        isCleared ? "badge-critic" : "badge-risk"
                      )}
                    >
                      {current.category}
                    </span>
                  </div>

                  {/* Source Quote */}
                  <div
                    className={cn(
                      "rounded-2xl p-4 text-[13.5px] leading-relaxed",
                      isCleared ? "badge-critic" : "badge-risk"
                    )}
                  >
                    <p className="font-medium">&ldquo;{current.quote}&rdquo;</p>
                  </div>

                  {/* Counter-Proposal / Critic Verification */}
                  <div className="rounded-2xl badge-safe p-4">
                    <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                      <span>{current.resolutionTitle}</span>
                      <span className="font-mono text-[10.5px] opacity-80">
                        Method C
                      </span>
                    </div>
                    <p className="text-[13px] leading-relaxed opacity-95">
                      {current.resolution}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-1 text-[11.5px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--safe-solid)]" />
                      {current.footer}
                    </span>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 4 Fresh Luminous KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi, i) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: i * 0.05, ease: EASE_FRESH }}
            >
              <FreshCard className="p-5 h-full">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-muted)]">
                    {kpi.label}
                  </span>
                  <span
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-xl",
                      kpi.wellClass
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 font-display text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                  <AnimatedNumber value={kpi.value} suffix={kpi.suffix} />
                </div>
                <div className="mt-1 text-xs text-[var(--text-secondary)]">
                  {kpi.sub}
                </div>
              </FreshCard>
            </motion.div>
          );
        })}
      </section>

      {/* Spacious Legal Matter Portfolio Grid */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {t.overview.portfolioTitle}
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {t.overview.portfolioSubtitle}
            </p>
          </div>
          <ActionButton variant="secondary" onClick={onOpenIntake}>
            <Upload className="h-4 w-4 text-[var(--brand)]" />
            <span>{t.topbar.newContract}</span>
          </ActionButton>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {referenceDocuments.map((doc) => {
            const meta = doc.dataset_id
              ? DEMO_MATTER_LABELS[doc.dataset_id]
              : undefined;
            const clausesCount = doc.clauses.filter(
              (c) => c.kind !== "preamble"
            ).length;
            const isActive = doc.document_id === activeDocumentId;
            return (
              <FreshCard
                key={doc.document_id}
                hoverLift
                onClick={() => onSelectMatter(doc)}
                className={cn(
                  "p-5 flex items-start justify-between gap-4",
                  isActive && "ring-2 ring-[var(--brand)]/35 border-[var(--brand)]"
                )}
              >
                <div className="flex items-start gap-4 min-w-0">
                  {contractIcon(doc.contract_type)}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {meta?.title_en || doc.source_name}
                      </h3>
                      <span className="rounded-md badge-neutral px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase">
                        {doc.language}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                      <span>{meta?.category_en || "Agreement"}</span>
                      <span>•</span>
                      <span>{clausesCount} clauses</span>
                      <span>•</span>
                      <span>Party: {meta?.perspective_en || doc.perspective}</span>
                    </div>
                    {meta?.highlight_note_en && (
                      <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full badge-critic px-2.5 py-0.5 text-[11px] font-semibold">
                        <ShieldCheck className="h-3 w-3" />
                        <span>{meta.highlight_note_en}</span>
                      </div>
                    )}
                  </div>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg badge-brand px-3 py-1.5 text-xs font-semibold">
                  Audit
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </FreshCard>
            );
          })}
        </div>
      </section>

      {/* Three-Tier Pipeline Showcase */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand)]">
              <Layers className="h-3.5 w-3.5" />
              <span>Multi-Pipeline Architecture</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {t.overview.architectureTitle}
            </h2>
          </div>
          <ActionButton variant="ghost" onClick={onOpenBenchmark}>
            <span>Open Full Benchmark</span>
            <ArrowRight className="h-4 w-4" />
          </ActionButton>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {(["A", "B", "C"] as const).map((m) => {
            const meta = METHODS_META[m];
            const isRec = m === "C";
            return (
              <FreshCard
                key={m}
                hoverLift
                onClick={onOpenBenchmark}
                className={cn(
                  "p-6 border-t-4",
                  m === "A"
                    ? "border-t-slate-400"
                    : m === "B"
                      ? "border-t-indigo-500"
                      : "border-t-[var(--brand)]"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--brand)]">
                    {meta.code}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold",
                      isRec ? "badge-brand" : "badge-neutral"
                    )}
                  >
                    {meta.badge}
                  </span>
                </div>
                <h3 className="mt-3 font-display text-base font-bold text-[var(--text-primary)]">
                  {locale === "en" ? meta.short_en : meta.short_tr}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {locale === "en" ? meta.description_en : meta.description_tr}
                </p>
              </FreshCard>
            );
          })}
        </div>
      </section>
    </div>
  );
}
