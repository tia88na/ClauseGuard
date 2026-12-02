"use client";

import React, { useEffect, useState } from "react";
import { motion, useSpring, useTransform } from "framer-motion";
import { cn } from "@/lib/taxonomy";

export const EASE_FRESH = [0.22, 1, 0.36, 1] as const;

export const SPRING_SNAPPY = {
  type: "spring" as const,
  stiffness: 440,
  damping: 34,
  mass: 0.7,
};

interface FreshCardProps {
  children: React.ReactNode;
  className?: string;
  hoverLift?: boolean;
  onClick?: () => void;
}

/**
 * Airy, luminous elevated surface card with crisp hover lift and subtle shadow bloom.
 */
export function FreshCard({
  children,
  className,
  hoverLift = false,
  onClick,
}: FreshCardProps) {
  return (
    <motion.div
      whileHover={
        hoverLift
          ? { y: -3, transition: { duration: 0.2, ease: EASE_FRESH } }
          : undefined
      }
      onClick={onClick}
      className={cn(
        "surface-card rounded-2xl transition-all duration-200",
        hoverLift &&
          "hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-elevated)]",
        onClick && "cursor-pointer",
        className
      )}
    >
      {children}
    </motion.div>
  );
}

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  className,
}: AnimatedNumberProps) {
  const spring = useSpring(value, { stiffness: 130, damping: 22, mass: 0.75 });
  const display = useTransform(spring, (latest) => {
    const formatted =
      decimals > 0
        ? latest.toFixed(decimals)
        : Math.round(latest).toLocaleString("en-US");
    return `${prefix}${formatted}${suffix}`;
  });

  const [rendered, setRendered] = useState(() =>
    decimals > 0
      ? `${prefix}${value.toFixed(decimals)}${suffix}`
      : `${prefix}${Math.round(value).toLocaleString("en-US")}${suffix}`
  );

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  useEffect(() => {
    return display.on("change", (v) => setRendered(v));
  }, [display]);

  return <span className={cn("tabular-nums", className)}>{rendered}</span>;
}

interface RiskGaugeProps {
  score: number;
  label: string;
  size?: number;
}

/**
 * Crisp modern radial risk meter with luminous stroke semantics.
 */
export function RiskGauge({ score, label, size = 92 }: RiskGaugeProps) {
  const clamped = Math.max(0, Math.min(100, score));
  const strokeWidth = 7.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 0.78;
  const arcLength = circumference * arcFraction;
  const dashOffset = arcLength - (arcLength * clamped) / 100;

  const color =
    clamped >= 65
      ? "var(--risk-solid)"
      : clamped >= 30
        ? "var(--warn-solid)"
        : "var(--safe-solid)";

  return (
    <div
      className="relative inline-flex items-center justify-center select-none shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        className="-rotate-[230deg] overflow-visible"
        viewBox={`0 0 ${size} ${size}`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={strokeWidth}
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeLinecap="round"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeLinecap="round"
          initial={{ strokeDashoffset: arcLength }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.9, ease: EASE_FRESH }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
        <span
          className="text-xl font-bold tracking-tight font-mono"
          style={{ color }}
        >
          <AnimatedNumber value={clamped} />
        </span>
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[var(--text-muted)]">
          {label}
        </span>
      </div>
    </div>
  );
}

interface ActionButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md" | "lg";
}

export function ActionButton({
  children,
  className,
  variant = "primary",
  size = "md",
  disabled,
  ...rest
}: ActionButtonProps) {
  const styles =
    variant === "primary"
      ? "bg-[var(--brand)] text-white font-semibold hover:bg-[var(--brand-hover)] shadow-[var(--shadow-brand)]"
      : variant === "secondary"
        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] font-medium shadow-[var(--shadow-xs)]"
        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-medium";

  const sizing =
    size === "sm"
      ? "px-3.5 py-1.5 text-xs rounded-lg"
      : size === "lg"
        ? "px-5 py-2.5 text-sm rounded-xl"
        : "px-4 py-2 text-[13px] rounded-xl";

  return (
    <motion.button
      whileTap={disabled ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.12 }}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap",
        styles,
        sizing,
        className
      )}
      {...(rest as React.ComponentProps<typeof motion.button>)}
    >
      {children}
    </motion.button>
  );
}
