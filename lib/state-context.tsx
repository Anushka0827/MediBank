"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { generateProposals } from "./match";
import { computeAllProcurements } from "./procurement";
import { createSeedState, MAIN_MEDICINE_ID } from "./seed";
import {
  advanceDay,
  approveProposal,
  clearRejectionForGuarantee,
  placeProcurementOrder,
  rejectProposal,
  setDemandMultiplierB,
  submitShelfCount,
  toggleDemandCorrection,
} from "./simulation";
import type {
  FacilityId,
  ProcurementRecommendation,
  RejectionReason,
  SimulationState,
  TransferProposal,
} from "./types";
import { isValidSimulationState } from "./validate-state";

const STORAGE_KEY = "medibank_sim_state_v1";

export interface DemoStepInfo {
  step: number;
  title: string;
  description: string;
  targetPath: string;
}

export const DEMO_STEPS: DemoStepInfo[] = [
  {
    step: 0,
    title: "Ready to start",
    description:
      "Walk through how MediBank uncovers hidden shortages and makes sharing safe.",
    targetPath: "/",
  },
  {
    step: 1,
    title: "1. Naive view masks shortage",
    description:
      "At Wagholi PHC (A), unadjusted demand looks like 0.58/day (~8.6 days of cover) — above the 7-day lead time, so no alert fires.",
    targetPath: "/facilities/A",
  },
  {
    step: 2,
    title: "2. Censored-demand correction",
    description:
      "Excluding 16 stockout days reveals true demand of 1.25/day. Wagholi PHC (A) actually runs out on day 4.",
    targetPath: "/facilities/A",
  },
  {
    step: 3,
    title: "3. Nearest clinic C is safely rejected",
    description:
      "Loni PHC (C) is closer (0.5d), but has 20 strips vs a 21.25-strip safety reserve. MediBank rejects C to protect it.",
    targetPath: "/proposals",
  },
  {
    step: 4,
    title: "4. Plain request rejected (surge expected)",
    description:
      "Hadapsar CHC (B) declines a plain transfer request because it fears a demand surge.",
    targetPath: "/proposals",
  },
  {
    step: 5,
    title: "5. Give-back guarantee & safety receipt",
    description:
      "Review the 20-day cover at 2× demand, 20 reserved strips at District Warehouse, and auto-recall trigger — then click Approve.",
    targetPath: "/proposals",
  },
  {
    step: 6,
    title: "6. Dengue surge (6×) fires automatic recall",
    description:
      "Demand at B spikes to 6× (12/day). Recall fires automatically from reserved warehouse stock, and B never reaches zero.",
    targetPath: "/loans",
  },
];

const DEMO_STEP_HANDLERS: Record<
  number,
  (prev: SimulationState) => SimulationState
> = {
  1: () => toggleDemandCorrection(createSeedState(), false),
  2: (prev) => toggleDemandCorrection(prev, true),
  3: (prev) => {
    const base = prev.useCorrectedDemand
      ? prev
      : toggleDemandCorrection(prev, true);
    return clearRejectionForGuarantee(base, "A", "B", MAIN_MEDICINE_ID);
  },
  4: (prev) => {
    const clean = clearRejectionForGuarantee(prev, "A", "B", MAIN_MEDICINE_ID);
    const prop = generateProposals(clean).find(
      (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
    );
    return prop ? rejectProposal(clean, prop, "surge_expected") : clean;
  },
  5: (prev) => clearRejectionForGuarantee(prev, "A", "B", MAIN_MEDICINE_ID),
  6: (prev) => {
    let cur = clearRejectionForGuarantee(prev, "A", "B", MAIN_MEDICINE_ID);
    const alreadyApproved = cur.loans.some(
      (l) =>
        l.donorId === "B" &&
        l.receiverId === "A" &&
        l.medicineId === MAIN_MEDICINE_ID &&
        (l.status === "approved" || l.status === "recall_triggered")
    );
    if (!alreadyApproved) {
      const prop = generateProposals(cur).find(
        (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
      );
      if (prop) cur = approveProposal(cur, prop);
    }
    return setDemandMultiplierB(cur, 6);
  },
};

function serializeForStorage(state: SimulationState): string {
  // Pre-day-0 records are deterministic from createSeedState(); only persist day >= 0 deltas.
  return JSON.stringify({
    ...state,
    dailyRecords: state.dailyRecords.filter((r) => r.day >= 0),
  });
}

function hydrateFromStorage(
  parsed: SimulationState,
  seed: SimulationState
): SimulationState {
  const hasHistorical = parsed.dailyRecords.some((r) => r.day < 0);
  if (hasHistorical) return parsed;
  return {
    ...parsed,
    dailyRecords: [
      ...seed.dailyRecords,
      ...parsed.dailyRecords.filter((r) => r.day >= 0),
    ],
  };
}

interface MediBankContextValue {
  state: SimulationState;
  hydrated: boolean;
  selectedMedicineId: string;
  setSelectedMedicineId: (id: string) => void;
  proposals: TransferProposal[];
  procurements: ProcurementRecommendation[];
  demoStep: number;
  announcement: string;
  actionError: string | null;
  clearActionError: () => void;
  approveProposalAction: (proposal: TransferProposal) => void;
  rejectProposalAction: (
    proposal: TransferProposal,
    reason: RejectionReason
  ) => void;
  presentGuaranteeAction: (
    receiverId: FacilityId,
    donorId: FacilityId,
    medicineId: string
  ) => void;
  setMultiplierBAction: (multiplier: number) => void;
  toggleCorrectionAction: (useCorrected: boolean) => void;
  advanceDayAction: () => void;
  resetDemoAction: () => void;
  submitShelfCountAction: (
    facilityId: FacilityId,
    medicineId: string,
    qty: number
  ) => void;
  placeOrderAction: (
    facilityId: FacilityId,
    medicineId: string,
    qty: number
  ) => void;
  nextDemoStepAction: () => string;
}

const MediBankContext = createContext<MediBankContextValue | null>(null);

export function MediBankProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = useState<SimulationState>(() => createSeedState());
  const stateRef = useRef<SimulationState>(state);
  const [hydrated, setHydrated] = useState(false);
  const [selectedMedicineId, setSelectedMedicineId] =
    useState<string>(MAIN_MEDICINE_ID);
  const [demoStep, setDemoStep] = useState<number>(0);
  const [announcement, setAnnouncement] = useState<string>("");
  const [actionError, setActionError] = useState<string | null>(null);

  const commitState = useCallback(
    (
      nextOrUpdater:
        | SimulationState
        | ((prev: SimulationState) => SimulationState)
    ) => {
      const next =
        typeof nextOrUpdater === "function"
          ? nextOrUpdater(stateRef.current)
          : nextOrUpdater;
      stateRef.current = next;
      setState(next);
      return next;
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (isValidSimulationState(parsed)) {
            commitState(hydrateFromStorage(parsed, stateRef.current));
          } else {
            window.localStorage.removeItem(STORAGE_KEY);
          }
        }
      } catch {
        // Ignore storage read errors in restricted environments
      } finally {
        setHydrated(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [commitState]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeForStorage(state));
    } catch {
      // Ignore storage write errors
    }
  }, [state, hydrated]);

  const proposals = useMemo(() => generateProposals(state), [state]);
  const procurements = useMemo(() => computeAllProcurements(state), [state]);

  const clearActionError = useCallback(() => setActionError(null), []);

  const approveProposalAction = useCallback(
    (proposal: TransferProposal) => {
      try {
        commitState((prev) => approveProposal(prev, proposal));
        setActionError(null);
        setAnnouncement(
          `Approved ${proposal.qty} ${proposal.unit} from ${proposal.donorName} to ${proposal.receiverName} with give-back guarantee.`
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Could not approve transfer.";
        setActionError(msg);
        setAnnouncement(msg);
      }
    },
    [commitState]
  );

  const rejectProposalAction = useCallback(
    (proposal: TransferProposal, reason: RejectionReason) => {
      commitState((prev) => rejectProposal(prev, proposal, reason));
      setActionError(null);
      setAnnouncement(
        `Rejected proposal from ${proposal.donorName} (${reason.replace("_", " ")}). Recalculated options.`
      );
    },
    [commitState]
  );

  const presentGuaranteeAction = useCallback(
    (receiverId: FacilityId, donorId: FacilityId, medicineId: string) => {
      commitState((prev) =>
        clearRejectionForGuarantee(prev, receiverId, donorId, medicineId)
      );
      setActionError(null);
      setAnnouncement(
        `Presented give-back guarantee for ${donorId} to ${receiverId}.`
      );
    },
    [commitState]
  );

  const setMultiplierBAction = useCallback(
    (multiplier: number) => {
      const prev = stateRef.current;
      const next = commitState((cur) => setDemandMultiplierB(cur, multiplier));
      const prevRecalls = prev.loans.filter(
        (l) => l.status === "recall_triggered"
      ).length;
      const nextRecalls = next.loans.filter(
        (l) => l.status === "recall_triggered"
      ).length;
      setActionError(null);
      setAnnouncement(
        nextRecalls > prevRecalls
          ? `Demand at Hadapsar CHC set to ${multiplier}×. Give-back guarantee recall triggered.`
          : `Demand at Hadapsar CHC set to ${multiplier}×.`
      );
    },
    [commitState]
  );

  const toggleCorrectionAction = useCallback(
    (useCorrected: boolean) => {
      commitState((prev) => toggleDemandCorrection(prev, useCorrected));
      setActionError(null);
      setAnnouncement(
        useCorrected
          ? "Censored-demand correction enabled."
          : "Switched to naive unadjusted demand view."
      );
    },
    [commitState]
  );

  const advanceDayAction = useCallback(() => {
    const next = commitState((prev) => advanceDay(prev));
    setActionError(null);
    setAnnouncement(`Simulation advanced to Day ${next.currentDay}.`);
  }, [commitState]);

  const resetDemoAction = useCallback(() => {
    commitState(createSeedState());
    setSelectedMedicineId(MAIN_MEDICINE_ID);
    setDemoStep(0);
    setActionError(null);
    setAnnouncement("Simulation reset to Day 0 seed state.");
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, [commitState]);

  const submitShelfCountAction = useCallback(
    (facilityId: FacilityId, medicineId: string, qty: number) => {
      commitState((prev) => submitShelfCount(prev, facilityId, medicineId, qty));
      setActionError(null);
      setAnnouncement(`Verified shelf count of ${qty} for ${facilityId}.`);
    },
    [commitState]
  );

  const placeOrderAction = useCallback(
    (facilityId: FacilityId, medicineId: string, qty: number) => {
      commitState((prev) =>
        placeProcurementOrder(prev, facilityId, medicineId, qty)
      );
      setActionError(null);
      setAnnouncement(
        `Placed replenishment order of ${qty} units for ${facilityId}.`
      );
    },
    [commitState]
  );

  const nextDemoStepAction = useCallback((): string => {
    const nextStep = demoStep >= 6 ? 1 : demoStep + 1;
    setSelectedMedicineId(MAIN_MEDICINE_ID);
    setActionError(null);

    const handler = DEMO_STEP_HANDLERS[nextStep];
    if (handler) {
      commitState(handler);
    }

    setDemoStep(nextStep);
    setAnnouncement(DEMO_STEPS[nextStep].title);
    return DEMO_STEPS[nextStep].targetPath;
  }, [commitState, demoStep]);

  const value = useMemo<MediBankContextValue>(
    () => ({
      state,
      hydrated,
      selectedMedicineId,
      setSelectedMedicineId,
      proposals,
      procurements,
      demoStep,
      announcement,
      actionError,
      clearActionError,
      approveProposalAction,
      rejectProposalAction,
      presentGuaranteeAction,
      setMultiplierBAction,
      toggleCorrectionAction,
      advanceDayAction,
      resetDemoAction,
      submitShelfCountAction,
      placeOrderAction,
      nextDemoStepAction,
    }),
    [
      state,
      hydrated,
      selectedMedicineId,
      proposals,
      procurements,
      demoStep,
      announcement,
      actionError,
      clearActionError,
      approveProposalAction,
      rejectProposalAction,
      presentGuaranteeAction,
      setMultiplierBAction,
      toggleCorrectionAction,
      advanceDayAction,
      resetDemoAction,
      submitShelfCountAction,
      placeOrderAction,
      nextDemoStepAction,
    ]
  );

  return (
    <MediBankContext.Provider value={value}>
      {children}
    </MediBankContext.Provider>
  );
}

export function useMediBank(): MediBankContextValue {
  const ctx = useContext(MediBankContext);
  if (!ctx) {
    throw new Error("useMediBank must be used inside MediBankProvider");
  }
  return ctx;
}
