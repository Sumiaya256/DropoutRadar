// components/ui.tsx
// Small building blocks used on every page, so all pages share one look.

import type { ReactNode } from "react";
import Link from "next/link";
import { IconAlertOctagon, IconAlertTriangle, IconChevronRight, IconCircleCheck } from "@tabler/icons-react";
import type { Level } from "@/lib/types";

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
      <div>
        <h1 className="font-serif text-2xl md:text-3xl">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-muted">{subtitle}</div>}
      </div>
      {right}
    </div>
  );
}

const LEVEL_STYLE: Record<Level, { pill: string; strip: string; dot: string; title: string; Icon: typeof IconAlertOctagon }> = {
  red: { pill: "bg-red-bg text-red", strip: "bg-red", dot: "bg-red", title: "Red", Icon: IconAlertOctagon },
  amber: { pill: "bg-amber-bg text-amber", strip: "bg-amber", dot: "bg-amber-dot", title: "Amber", Icon: IconAlertTriangle },
  green: { pill: "bg-green-bg text-green", strip: "bg-sage", dot: "bg-green", title: "Green", Icon: IconCircleCheck },
};

export function LevelPill({ level, count }: { level: Level; count?: number }) {
  const s = LEVEL_STYLE[level];
  return (
    <span className={`inline-flex items-center rounded-lg px-2.5 py-0.5 text-sm font-medium ${s.pill}`}>
      {count !== undefined ? `${count} ${s.title}` : s.title}
    </span>
  );
}

// The coloured heading strip of a section, e.g. "RED · 2 OR MORE WARNING SIGNS · 3"
export function Strip({
  level,
  children,
  right,
  onClick,
  expanded,
}: {
  level: Level;
  children: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  expanded?: boolean;
}) {
  const s = LEVEL_STYLE[level];
  const content = (
    <>
      <s.Icon size={16} stroke={2} aria-hidden />
      <span>{children}</span>
      {right && <span className="ml-auto">{right}</span>}
    </>
  );
  const cls = `flex w-full items-center gap-2 rounded-t-lg px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-white ${s.strip}`;
  return onClick ? (
    <button type="button" onClick={onClick} aria-expanded={expanded} className={`${cls} cursor-pointer`}>
      {content}
    </button>
  ) : (
    <div className={cls}>{content}</div>
  );
}

// A slate heading strip for sections that are not a risk level
export function PlainStrip({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-t-lg bg-[#56677d] px-3 py-2 text-xs font-medium uppercase tracking-wider text-white">
      <span>{children}</span>
      {right && <span className="ml-auto normal-case tracking-normal">{right}</span>}
    </div>
  );
}

// The white box under a strip
export function StripBox({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mb-5 rounded-b-lg border border-t-0 border-line bg-white ${className}`}>{children}</div>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-lg border border-line bg-white p-4 ${className}`}>{children}</div>;
}

// A grey reason tag, e.g. "Fees 3 months late"
export function Tag({ children }: { children: ReactNode }) {
  return <span className="mr-1.5 mb-1 inline-block rounded-md bg-side px-2 py-0.5 text-xs text-muted">{children}</span>;
}

export function Dot({ level }: { level: Level }) {
  return <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${LEVEL_STYLE[level].dot}`} aria-hidden />;
}

export function Chevron() {
  return <IconChevronRight size={18} className="text-muted" aria-hidden />;
}

type Variant = "primary" | "secondary" | "danger" | "success";

const VARIANT: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-dark",
  secondary: "border border-brand bg-white text-brand hover:bg-brand-soft",
  danger: "border border-red bg-white text-red hover:bg-red-bg",
  success: "bg-green text-white hover:opacity-90",
};

export function Button({
  children,
  onClick,
  type = "button",
  variant = "primary",
  disabled,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  variant?: Variant;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${VARIANT[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function ButtonLink({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: Variant }) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ${VARIANT[variant]}`}
    >
      {children}
    </Link>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "success" | "warning"; children: ReactNode }) {
  const style = {
    info: "bg-brand-soft text-brand-dark",
    error: "bg-red-bg text-red",
    success: "bg-green-bg text-green",
    warning: "bg-amber-bg text-amber",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`mb-4 rounded-lg px-3 py-2 text-sm ${style}`}>
      {children}
    </div>
  );
}

export function Loading({ what = "Loading" }: { what?: string }) {
  return <p className="py-8 text-center text-sm text-muted">{what}…</p>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "rounded-md border border-[#8a8378] bg-white px-3 py-2 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";

export function Select({
  value,
  onChange,
  children,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
  label: string;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} py-1.5 text-sm`}>
        {children}
      </select>
    </label>
  );
}

export function Footnote({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-xs text-muted">{children}</p>;
}

// Wraps an async page load: shows Loading, or a clear error instead of a blank page
export function LoadState({ error, loading, children }: { error: string; loading: boolean; children: ReactNode }) {
  if (error) return <Notice tone="error">Could not load this page: {error}. Check the internet connection and reload.</Notice>;
  if (loading) return <Loading />;
  return <>{children}</>;
}
