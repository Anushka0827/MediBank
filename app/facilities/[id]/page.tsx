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

  return <FacilityDetailClient facilityId={validId} />;
}
