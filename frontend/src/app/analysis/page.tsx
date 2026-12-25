import { Suspense } from "react";
import AnalysisResult from "@/components/analysis/analysis-result";
import WorkflowSteps from "@/components/layout/workflow-steps";

export default function AnalysisPage() {
  return (
    <div className="workspace max-w-[84rem] space-y-4 sm:space-y-5">
      <WorkflowSteps current={3} />
      <Suspense fallback={<p role="status">กำลังโหลดผลการวิเคราะห์…</p>}>
        <AnalysisResult />
      </Suspense>
    </div>
  );
}
