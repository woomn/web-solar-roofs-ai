import SettingsForm from "@/components/settings/settings-form";

export default function SettingsPage() {
  return (
    <div className="workspace space-y-5 sm:space-y-6">
      <header>
        <h1 className="page-heading">ตั้งค่าการประมาณการ</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-[var(--muted)] sm:text-base">
          ค่าเหล่านี้ใช้คำนวณกำลังติดตั้ง ผลผลิตจาก PVGIS ความคุ้มค่า และ CO₂ ในทุกรายงาน เก็บไว้ในเบราว์เซอร์นี้ เปลี่ยนแล้วรายงานจะคำนวณใหม่ทันที
        </p>
      </header>
      <SettingsForm />
    </div>
  );
}
