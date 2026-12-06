import React, { Suspense } from "react";
import { TasksView } from "@/features/tasks/TasksView";

export default function TasksPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-slate-600">Đang tải...</div>}>
      <TasksView />
    </Suspense>
  );
}

