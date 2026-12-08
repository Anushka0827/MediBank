import { Suspense } from "react";
import { FacilityDetailClient } from "@/components/FacilityDetailClient";
import type { FacilityId } from "@/lib/types";

export function generateStaticParams() {
  return [{ id: "A" }, { id: "B" }, { id: "C" }, { id: "W" }];
}

export default async function FacilityPage({
  params,
}: PageProps<"/facilities/[id]">) {
  const { id } = await params;
  const upper = id.toUpperCase();
  const validId: FacilityId =
    upper === "A" || upper === "B" || upper === "C" || upper === "W"
      ? upper
      : "A";

  return (
    <Suspense
      fallback={
        <div className="glass-card rounded-3xl p-6 text-sm text-[var(--text-secondary)]">
          Loading facility details…
        </div>
      }
    >
      <FacilityDetailClient facilityId={validId} />
    </Suspense>
  );
}
