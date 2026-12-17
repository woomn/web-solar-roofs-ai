/** "Model score" is the detector's confidence, not measured accuracy; say so wherever it is shown. */
export default function ScoreHelp({ className = "" }: { className?: string }) {
  return (
    <details className={`text-xs text-[var(--muted)] ${className}`}>
      <summary className="cursor-pointer font-medium text-[var(--accent)]">คะแนนโมเดลคืออะไร</summary>
      <p className="mt-1 max-w-md leading-5">ความมั่นใจของโมเดลว่าบริเวณนั้นเป็นแผงโซลาร์ (0–100%) ไม่ใช่ความแม่นยำของระบบ บริเวณที่คะแนนต่ำควรดูภาพด้วยตาก่อนนับรวม</p>
    </details>
  );
}
