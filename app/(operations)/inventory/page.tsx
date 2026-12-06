import React, { Suspense } from "react";
import { InventoryView } from "@/features/inventory/InventoryView";

export default function InventoryPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-slate-600">Đang tải...</div>}>
      <InventoryView />
    </Suspense>
  );
}

