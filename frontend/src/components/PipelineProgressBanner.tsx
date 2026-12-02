"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Cpu, FileText, Layers, ShieldCheck } from "lucide-react";
import type { Locale } from "@/lib/types";
import { cn } from "@/lib/taxonomy";

interface PipelineProgressBannerProps {
  locale: Locale;
  active: boolean;
}

const STAGES = [
  {
    id: 0,
    icon: FileText,
    label_en: "Document Extraction",
    label_tr: "Belge Çıkarma",
    sub: "raw_text · NFC",
  },
  {
    id: 1,
    icon: Layers,
    label_en: "Clause Segmentation",
    label_tr: "Madde Segmentasyonu",
    sub: "clause_id · Offsets",
  },
  {
    id: 2,
    icon: Cpu,
    label_en: "Methods A & B Scan",
    label_tr: "Yöntem A & B Taraması",
    sub: "Prompt + Checklist",
  },
  {
    id: 3,
    icon: ShieldCheck,
    label_en: "Extractor → Critic (C)",
    label_tr: "Çıkarıcı → Eleştirmen",
    sub: "Grounding & FP Audit",
  },
];

export function PipelineProgressBanner({
  locale,
  active,
}: PipelineProgressBannerProps) {
  const [step, setStep] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!active) return;
    const start = Date.now();
    const tick = setInterval(() => {
      const ms = Date.now() - start;
      setElapsed(ms);
      setStep(Math.min(3, Math.floor(ms / 220)));
    }, 55);
    return () => {
      clearInterval(tick);
      setStep(0);
      setElapsed(0);
    };
  }, [active]);

  if (!active) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      className="surface-card rounded-2xl p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--brand)]">
          <span className="h-2 w-2 rounded-full bg-[var(--brand)] animate-ping" />
          <span>
            {locale === "en"
              ? "Running Three-Method Risk Audit Pipeline"
              : "Üç Yöntemli Risk Denetim Hattı Çalışıyor"}
          </span>
        </div>
        <span className="font-mono text-xs text-[var(--text-muted)]">
          {(elapsed / 1000).toFixed(2)}s
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {STAGES.map((st, idx) => {
          const Icon = st.icon;
          const isDone = idx < step;
          const isCurrent = idx === step;
          return (
            <div
              key={st.id}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-3 py-2.5 transition-all",
                isCurrent
                  ? "badge-brand"
                  : isDone
                    ? "badge-safe"
                    : "surface-inset opacity-60"
              )}
            >
              {isDone ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <Icon className="h-4 w-4 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">
                  {locale === "en" ? st.label_en : st.label_tr}
                </div>
                <div className="truncate font-mono text-[10px] opacity-80">
                  {st.sub}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        <motion.div
          className="h-full rounded-full bg-[var(--brand)]"
          initial={{ width: "12%" }}
          animate={{ width: `${Math.min(96, (step + 1) * 24)}%` }}
          transition={{ duration: 0.3, ease: "easeOut" }}
        />
      </div>
    </motion.div>
  );
}
