import SettingsForm from "@/components/settings/settings-form";

export default function SettingsPage() {
  return (
    <div className="workspace space-y-5 sm:space-y-6">
      <header>
        <h1 className="page-heading">ตั้งค่าการประมาณการ</h1>
        <p className="mt-1 text-[var(--muted)]">ใช้กับทุกรายงานในเบราว์เซอร์นี้ บันทึกแล้วตัวเลขจะคำนวณใหม่ทันที</p>
      </header>
      <SettingsForm />
    </div>
  );
}
