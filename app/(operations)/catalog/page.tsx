import React, { Suspense } from "react";
import { CatalogView } from "@/features/catalog/CatalogView";

export default function CatalogPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-slate-600">Đang tải...</div>}>
      <CatalogView />
    </Suspense>
  );
}
