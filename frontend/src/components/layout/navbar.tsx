"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import UIcon from "@/components/ui/uicon";

const links = [
  { href: "/", label: "หน้าแรก", icon: "home" },
  { href: "/upload", label: "อัปโหลด", icon: "cloud-upload" },
  { href: "/analysis", label: "ผลล่าสุด", icon: "chart-histogram" },
  { href: "/history", label: "ประวัติ", icon: "time-past" },
  { href: "/settings", label: "ตั้งค่า", icon: "settings" },
] as const;

export default function Navbar() {
  const pathname = usePathname();

  return (
    <header className="no-print border-b border-[var(--line)] bg-white">
      <div className="site-shell grid gap-1 py-2 sm:flex sm:min-h-[4.5rem] sm:items-center sm:justify-between sm:gap-4">
        <Link href="/" className="inline-flex min-h-11 w-fit items-center gap-2.5 rounded-lg font-bold text-[var(--ink)]">
          <span className="grid size-8 place-items-center rounded-[0.65rem] bg-[var(--navy)] text-[var(--highlight)]" aria-hidden="true">
            <UIcon name="solar-panel" size={18} />
          </span>
          <span className="text-base tracking-tight">Solar Roof <span className="text-[var(--accent)]">AI</span></span>
        </Link>
        <nav aria-label="เมนูหลัก" className="grid grid-cols-5 gap-1 sm:flex sm:items-center">
          {links.map(({ href, label, icon }) => {
            const active = pathname === href || (href === "/upload" && pathname === "/metadata");
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-1.5 text-xs font-semibold text-[var(--muted)] hover:bg-[var(--wash)] hover:text-[var(--ink)] aria-[current=page]:bg-[var(--wash)] aria-[current=page]:text-[var(--accent)] sm:min-h-11 sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm"
              >
                <UIcon name={icon} />
                <span className="whitespace-nowrap">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
