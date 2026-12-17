import type { ReactNode } from "react";
import UIcon, { type UIconName } from "@/components/ui/uicon";

export default function DetailPanel({
  title,
  description,
  icon,
  children,
  defaultOpen = true,
}: {
  title: string;
  description: string;
  icon: UIconName;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details open={defaultOpen} className="group/detail surface">
      <summary className="flex min-h-20 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3.5 hover:bg-[var(--canvas)] focus-visible:outline-offset-[-3px] group-open/detail:rounded-b-none group-open/detail:bg-[var(--canvas)] sm:gap-4 sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--wash)] text-[var(--accent)]">
          <UIcon name={icon} size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-[var(--ink)]">{title}</span>
          <span className="mt-0.5 block break-words text-sm leading-5 text-[var(--muted)]">{description}</span>
        </span>
        <UIcon name="angle-down" size={20} className="text-[var(--accent)] group-open/detail:rotate-180" />
      </summary>
      <div className="border-t border-[var(--line)] p-4 sm:p-6">{children}</div>
    </details>
  );
}
