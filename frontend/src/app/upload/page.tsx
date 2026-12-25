import UploadBox from "@/components/upload/upload-box";
import WorkflowSteps from "@/components/layout/workflow-steps";

export default function UploadPage() {
  return (
    <div className="workspace space-y-5 sm:space-y-6">
      <WorkflowSteps current={1} />
      <header>
        <h1 className="page-heading">เลือกภาพเพื่อวิเคราะห์</h1>
        <p className="mt-1 text-[var(--muted)]">ใช้ภาพถ่ายทางอากาศหรือดาวเทียมที่เห็นหลังคาชัด</p>
      </header>
      <UploadBox />
    </div>
  );
}
