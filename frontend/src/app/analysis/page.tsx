import { Suspense } from "react";
import AnalysisResult from "@/components/analysis/analysis-result";
import WorkflowSteps from "@/components/layout/workflow-steps";

export default function AnalysisPage() {
  return (
    <div className="workspace space-y-5 sm:space-y-6">
      <WorkflowSteps current={3} />
      <header>
        <h1 className="page-heading">ผลตรวจจับแผงโซลาร์เซลล์</h1>
      </header>
      <Suspense fallback={<p role="status">กำลังโหลดผลการวิเคราะห์…</p>}>
        <AnalysisResult />
      </Suspense>
    </div>
  );
}
