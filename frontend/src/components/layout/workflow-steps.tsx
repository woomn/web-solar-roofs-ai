import UIcon from "@/components/ui/uicon";

const steps = ["เลือกไฟล์", "ตรวจข้อมูลภาพ", "ดูผลตรวจจับ"];

export default function WorkflowSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol aria-label="ขั้นตอนการวิเคราะห์" className="no-print grid grid-cols-3 divide-x divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-white">
      {steps.map((label, index) => {
        const step = index + 1;
        return (
          <li key={label} aria-current={step === current ? "step" : undefined}
            className={`flex min-h-14 min-w-0 items-center gap-2 px-2 py-2.5 text-xs sm:gap-3 sm:px-4 sm:text-sm ${step === current ? "font-bold text-[var(--accent)]" : "font-medium text-[var(--muted)]"}`}>
            <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full text-xs sm:size-7 ${step === current ? "bg-[var(--navy)] text-white" : step < current ? "bg-[var(--wash)] text-[var(--accent)]" : "bg-[var(--canvas)] text-[var(--muted)]"}`}>
              {step < current ? <UIcon name="check" /> : step}
            </span>
            <span className="leading-snug">{label}</span>
            {step < steps.length && <UIcon name="angle-right" className="ml-auto text-[var(--muted)] max-lg:hidden" />}
          </li>
        );
      })}
    </ol>
  );
}
