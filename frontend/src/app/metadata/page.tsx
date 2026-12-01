import MetadataResult from "@/components/metadata/metadata-result";
import WorkflowSteps from "@/components/layout/workflow-steps";

export default function MetadataPage() {
  return (
    <div className="workspace space-y-5 sm:space-y-6">
      <WorkflowSteps current={2} />
      <header>
        <h1 className="page-heading">ตรวจข้อมูลภาพ</h1>
        <p className="mt-2 max-w-2xl text-sm leading-7 text-[var(--muted)] sm:text-base">ดูว่าไฟล์พร้อมสำหรับการตรวจจับและตรวจสอบคำเตือนก่อนเริ่ม</p>
      </header>
      <MetadataResult />
    </div>
  );
}
