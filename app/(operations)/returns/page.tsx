import React, { Suspense } from "react";
import { ChecklistWorkspace } from "@/features/checklists/ChecklistWorkspace";

export default function ReturnsPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-slate-600">Đang tải...</div>}>
      <ChecklistWorkspace direction="RETURN" />
    </Suspense>
  );
}

