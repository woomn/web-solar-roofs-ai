import UploadBox from "@/components/upload/upload-box";
import WorkflowSteps from "@/components/layout/workflow-steps";

export default function UploadPage() {
  return (
    <div className="workspace space-y-5 sm:space-y-6">
      <WorkflowSteps current={1} />
      <header>
        <h1 className="page-heading">เลือกภาพเพื่อวิเคราะห์</h1>
        <p className="mt-2 max-w-2xl text-sm leading-7 text-[var(--muted)] sm:text-base">ใช้ภาพถ่ายทางอากาศหรือดาวเทียมแบบ GeoTIFF ที่เห็นพื้นที่ที่ต้องการตรวจจับ</p>
      </header>
      <UploadBox />
    </div>
  );
}
