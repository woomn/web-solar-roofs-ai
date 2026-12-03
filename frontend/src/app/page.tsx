import Image from "next/image";
import Link from "next/link";
import UIcon from "@/components/ui/uicon";

const steps = [
  { icon: "file-upload", title: "เลือกภาพ GeoTIFF", description: "ใช้ภาพถ่ายทางอากาศหรือดาวเทียมที่มีพิกัด ไฟล์ .tif หรือ .tiff" },
  { icon: "check-circle", title: "ตรวจข้อมูลภาพ", description: "เช็กขนาด ระบบพิกัด และความละเอียด ก่อนเริ่มตรวจจับ" },
  { icon: "file-chart-line", title: "ตรวจทานและเปิดรายงาน", description: "เลือกตำแหน่งบนภาพ ดูพื้นที่และประมาณการพลังงาน แล้วพิมพ์รายงาน" },
] as const;

export default function Home() {
  return (
    <div className="space-y-8 sm:space-y-10">
      <section className="overflow-hidden rounded-[1.25rem] bg-[var(--navy)] text-white md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:rounded-[1.75rem]">
        <div className="flex flex-col justify-center px-5 py-8 sm:px-9 sm:py-11 lg:px-12 lg:py-14">
          <h1 className="text-[clamp(1.85rem,3.9vw,3.2rem)] font-bold leading-[1.2] tracking-[-0.025em]">
            ตรวจหาแผงโซลาร์<span className="block text-[var(--highlight)]">จากภาพถ่ายทางอากาศ</span>
          </h1>
          <p className="mt-5 max-w-[30rem] text-sm leading-7 text-[#e4eefb] sm:text-base">
            วิเคราะห์ภาพ GeoTIFF เพื่อหาบริเวณแผงที่ปรากฏในภาพ ตรวจตำแหน่ง และบันทึกรายงานพร้อมประมาณการพลังงาน
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2.5 sm:gap-3">
            <Link href="/upload" className="action action--highlight">
              เลือกภาพเพื่อวิเคราะห์ <UIcon name="arrow-right" />
            </Link>
            <Link href="/analysis" className="action action--on-dark">ดูผลล่าสุด</Link>
          </div>
        </div>

        <figure className="relative isolate min-h-52 overflow-hidden bg-[#345478] sm:min-h-68 md:min-h-full">
          <Image
            src="/solar-roof-aerial.webp"
            alt="ภาพประกอบมุมสูงของแผงโซลาร์เซลล์บนหลังคาอาคาร"
            fill
            unoptimized
            preload
            sizes="(min-width: 768px) 50vw, 100vw"
            className="object-cover object-center"
          />
          <figcaption className="absolute bottom-3 right-3 rounded-md bg-[#0d2039]/85 px-2.5 py-1 text-xs text-white">
            ภาพประกอบ
          </figcaption>
        </figure>
      </section>

      <section aria-labelledby="home-workflow">
        <h2 id="home-workflow" className="text-xl font-bold text-[var(--ink)] sm:text-2xl">จากภาพสู่รายงานใน 3 ขั้นตอน</h2>
        <ol className="mt-4 grid gap-3 md:grid-cols-3">
          {steps.map(({ icon, title, description }, index) => (
            <li key={title} className="surface flex items-start gap-4 p-4 sm:p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--wash)] text-[var(--accent)]">
                <UIcon name={icon} size={20} />
              </span>
              <div className="min-w-0">
                <h3 className="font-bold text-[var(--ink)]">{index + 1}. {title}</h3>
                <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
