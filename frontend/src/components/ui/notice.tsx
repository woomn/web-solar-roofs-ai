import type { ReactNode } from "react";
import UIcon from "@/components/ui/uicon";

/** One look for every message that needs attention: a neutral panel where only the icon carries the colour. */
export default function Notice({ title, children, tone = "caution", role, className = "" }: {
  title: ReactNode;
  children?: ReactNode;
  tone?: "caution" | "error";
  role?: "alert" | "status";
  className?: string;
}) {
  return (
    <div role={role} className={`flex items-start gap-3 rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-4 ${className}`}>
      <span className={`grid size-9 shrink-0 place-items-center rounded-full ${tone === "error" ? "bg-red-100 text-red-800" : "bg-[var(--sun)] text-[var(--navy)]"}`}>
        <UIcon name="triangle-warning" size={18} />
      </span>
      <div className="min-w-0 flex-1 space-y-1 pt-1">
        <p className="font-semibold text-[var(--ink)]">{title}</p>
        {children && <div className="space-y-2 text-sm text-[var(--muted)]">{children}</div>}
      </div>
    </div>
  );
}
