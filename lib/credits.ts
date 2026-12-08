import type { Credit, FacilityId } from "./types";

export function getFacilityCredits(
  credits: Credit[],
  facilityId: FacilityId
): number {
  return credits.find((c) => c.facilityId === facilityId)?.points ?? 0;
}

export function awardLoanCredits(
  credits: Credit[],
  facilityId: FacilityId,
  qty: number
): Credit[] {
  const pointsToAdd = Math.max(0, Math.round(qty));
  const exists = credits.some((c) => c.facilityId === facilityId);
  if (!exists) {
    return [...credits, { facilityId, points: pointsToAdd }];
  }
  return credits.map((c) =>
    c.facilityId === facilityId
      ? { ...c, points: c.points + pointsToAdd }
      : c
  );
}
