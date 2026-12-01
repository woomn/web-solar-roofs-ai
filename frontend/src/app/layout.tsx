import type { Metadata } from "next";
import "@flaticon/flaticon-uicons/css/regular/rounded.css";
import "./globals.css";
import Navbar from "@/components/layout/navbar";

export const metadata: Metadata = {
  title: "Solar Roof AI",
  description: "ตรวจหาแผงโซลาร์เซลล์จากภาพถ่ายทางอากาศ ตรวจทานตำแหน่ง และจัดทำรายงานจากไฟล์ GeoTIFF",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th">
      <body>
        <a href="#main-content" className="no-print skip-link">ข้ามไปเนื้อหาหลัก</a>
        <Navbar />
        <main id="main-content" tabIndex={-1} className="site-shell py-5 sm:py-8 lg:py-10 print:max-w-none print:p-0">
          {children}
        </main>
        <footer className="no-print border-t border-[var(--line)]">
          <div className="site-shell py-4 text-xs text-[var(--muted)]">
            ไอคอน UIcons โดย <a className="rounded underline underline-offset-2" href="https://www.flaticon.com/uicons" target="_blank" rel="noreferrer">Flaticon</a>
          </div>
        </footer>
      </body>
    </html>
  );
}
