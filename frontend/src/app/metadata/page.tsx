import MetadataResult from "@/components/metadata/metadata-result";
import WorkflowSteps from "@/components/layout/workflow-steps";

export default function MetadataPage() {
  return (
    <div className="workspace space-y-5 sm:space-y-6">
      <WorkflowSteps current={2} />
      <header>
        <h1 className="page-heading">ตรวจข้อมูลภาพ</h1>
        <p className="mt-1 text-[var(--muted)]">ดูว่าภาพพร้อมก่อนเริ่มตรวจจับ</p>
      </header>
      <MetadataResult />
    </div>
  );
}
