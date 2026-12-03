"use client";

import React, { useEffect, useState } from "react";
import { motion, useSpring, useTransform } from "framer-motion";
import { cn } from "@/lib/taxonomy";

export const EASE_FRESH = [0.22, 1, 0.36, 1] as const;

export const SPRING_SNAPPY = {
  type: "spring" as const,
  stiffness: 460,
  damping: 34,
  mass: 0.7,
};

export const SPRING_GENTLE = {
  type: "spring" as const,
  stiffness: 280,
  damping: 26,
  mass: 0.85,
};

interface FreshCardProps {
  children: React.ReactNode;
  className?: string;
  hoverLift?: boolean;
  spotlight?: boolean;
  onClick?: () => void;
}

/**
 * Airy, luminous elevated surface card with crisp spring lift and optional cursor-tracking spotlight.
 */
export function FreshCard({
  children,
  className,
  hoverLift = false,
  spotlight = false,
  onClick,
}: FreshCardProps) {
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!spotlight) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setCoords({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  }

  return (
    <motion.div
      whileHover={
        hoverLift
          ? { y: -3.5, transition: SPRING_GENTLE }
          : undefined
      }
      whileTap={onClick ? { scale: 0.992, transition: { duration: 0.1 } } : undefined}
      onClick={onClick}
      onMouseMove={spotlight ? handleMouseMove : undefined}
      onMouseLeave={spotlight ? () => setCoords(null) : undefined}
      className={cn(
        "surface-card relative overflow-hidden rounded-2xl transition-colors duration-200",
        hoverLift &&
          "hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-elevated)]",
        onClick && "cursor-pointer",
        className
      )}
    >
      {spotlight && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-300"
          style={{
            opacity: coords ? 1 : 0,
            background: coords
              ? `radial-gradient(280px circle at ${coords.x}px ${coords.y}px, var(--spotlight-color), transparent 72%)`
              : "none",
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}

interface StaggerContainerProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  stagger?: number;
}

export function StaggerContainer({
  children,
  className,
  delay = 0.04,
  stagger = 0.055,
}: StaggerContainerProps) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            delayChildren: delay,
            staggerChildren: stagger,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 14 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.42, ease: EASE_FRESH },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function LiveStatusDot({
  tone = "brand",
  pulse = false,
}: {
  tone?: "safe" | "brand" | "warn" | "risk";
  pulse?: boolean;
}) {
  const color =
    tone === "safe"
      ? "bg-[var(--safe-solid)]"
      : tone === "warn"
        ? "bg-[var(--warn-solid)]"
        : tone === "risk"
          ? "bg-[var(--risk-solid)]"
          : "bg-[var(--brand)]";

  return (
    <span className="relative inline-flex h-2 w-2 shrink-0 items-center justify-center">
      {pulse && (
        <span
          className={cn(
            "absolute inline-flex h-full w-full rounded-full opacity-70 animate-status-ring",
            color
          )}
        />
      )}
      <span className={cn("relative inline-flex h-2 w-2 rounded-full", color)} />
    </span>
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
  const spring = useSpring(value, { stiffness: 120, damping: 20, mass: 0.72 });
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
 * Crisp modern radial risk meter with luminous stroke semantics and soft halo glow.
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
          style={{ filter: `drop-shadow(0 0 6px color-mix(in srgb, ${color} 40%, transparent))` }}
          initial={{ strokeDashoffset: arcLength }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.95, ease: EASE_FRESH }}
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
      ? "btn-primary-sheen bg-[var(--brand)] text-white font-semibold hover:bg-[var(--brand-hover)] shadow-[var(--shadow-brand)]"
      : variant === "secondary"
        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:border-[var(--brand)]/45 font-medium shadow-[var(--shadow-xs)]"
        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] font-medium";

  const sizing =
    size === "sm"
      ? "px-3.5 py-1.5 text-xs rounded-lg"
      : size === "lg"
        ? "px-5 py-2.5 text-sm rounded-xl"
        : "px-4 py-2 text-[13px] rounded-xl";

  return (
    <motion.button
      whileHover={disabled ? undefined : { y: -1, scale: 1.015 }}
      whileTap={disabled ? undefined : { scale: 0.975 }}
      transition={SPRING_SNAPPY}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap",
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
