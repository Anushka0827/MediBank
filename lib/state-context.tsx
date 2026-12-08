"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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

interface MediBankContextValue {
  state: SimulationState;
  hydrated: boolean;
  selectedMedicineId: string;
  setSelectedMedicineId: (id: string) => void;
  proposals: TransferProposal[];
  procurements: ProcurementRecommendation[];
  demoStep: number;
  announcement: string;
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
  const [hydrated, setHydrated] = useState(false);
  const [selectedMedicineId, setSelectedMedicineId] =
    useState<string>(MAIN_MEDICINE_ID);
  const [demoStep, setDemoStep] = useState<number>(0);
  const [announcement, setAnnouncement] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (isValidSimulationState(parsed)) {
            setState(parsed);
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
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage write errors
    }
  }, [state, hydrated]);

  const proposals = useMemo(() => generateProposals(state), [state]);
  const procurements = useMemo(() => computeAllProcurements(state), [state]);

  const approveProposalAction = useCallback((proposal: TransferProposal) => {
    setState((prev) => approveProposal(prev, proposal));
    setAnnouncement(
      `Approved ${proposal.qty} ${proposal.unit} from ${proposal.donorName} to ${proposal.receiverName} with give-back guarantee.`
    );
  }, []);

  const rejectProposalAction = useCallback(
    (proposal: TransferProposal, reason: RejectionReason) => {
      setState((prev) => rejectProposal(prev, proposal, reason));
      setAnnouncement(
        `Rejected proposal from ${proposal.donorName} (${reason.replace("_", " ")}). Recalculated options.`
      );
    },
    []
  );

  const presentGuaranteeAction = useCallback(
    (receiverId: FacilityId, donorId: FacilityId, medicineId: string) => {
      setState((prev) =>
        clearRejectionForGuarantee(prev, receiverId, donorId, medicineId)
      );
      setAnnouncement(
        `Presented give-back guarantee for ${donorId} to ${receiverId}.`
      );
    },
    []
  );

  const setMultiplierBAction = useCallback((multiplier: number) => {
    setState((prev) => {
      const next = setDemandMultiplierB(prev, multiplier);
      const recallCount = next.loans.filter(
        (l) => l.status === "recall_triggered"
      ).length;
      setAnnouncement(
        recallCount >
          prev.loans.filter((l) => l.status === "recall_triggered").length
          ? `Demand at Hadapsar CHC set to ${multiplier}×. Give-back guarantee recall triggered.`
          : `Demand at Hadapsar CHC set to ${multiplier}×.`
      );
      return next;
    });
  }, []);

  const toggleCorrectionAction = useCallback((useCorrected: boolean) => {
    setState((prev) => toggleDemandCorrection(prev, useCorrected));
    setAnnouncement(
      useCorrected
        ? "Censored-demand correction enabled."
        : "Switched to naive unadjusted demand view."
    );
  }, []);

  const advanceDayAction = useCallback(() => {
    setState((prev) => {
      const next = advanceDay(prev);
      setAnnouncement(`Simulation advanced to Day ${next.currentDay}.`);
      return next;
    });
  }, []);

  const resetDemoAction = useCallback(() => {
    const fresh = createSeedState();
    setState(fresh);
    setSelectedMedicineId(MAIN_MEDICINE_ID);
    setDemoStep(0);
    setAnnouncement("Simulation reset to Day 0 seed state.");
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const submitShelfCountAction = useCallback(
    (facilityId: FacilityId, medicineId: string, qty: number) => {
      setState((prev) => submitShelfCount(prev, facilityId, medicineId, qty));
      setAnnouncement(
        `Verified shelf count of ${qty} for ${facilityId}.`
      );
    },
    []
  );

  const placeOrderAction = useCallback(
    (facilityId: FacilityId, medicineId: string, qty: number) => {
      setState((prev) => placeProcurementOrder(prev, facilityId, medicineId, qty));
      setAnnouncement(
        `Placed replenishment order of ${qty} units for ${facilityId}.`
      );
    },
    []
  );

  const nextDemoStepAction = useCallback((): string => {
    const next = demoStep >= 6 ? 1 : demoStep + 1;
    setSelectedMedicineId(MAIN_MEDICINE_ID);

    if (next === 1) {
      const fresh = toggleDemandCorrection(createSeedState(), false);
      setState(fresh);
    } else if (next === 2) {
      setState((prev) => toggleDemandCorrection(prev, true));
    } else if (next === 3) {
      setState((prev) => {
        const base = prev.useCorrectedDemand
          ? prev
          : toggleDemandCorrection(prev, true);
        return clearRejectionForGuarantee(base, "A", "B", MAIN_MEDICINE_ID);
      });
    } else if (next === 4) {
      setState((prev) => {
        const clean = clearRejectionForGuarantee(
          prev,
          "A",
          "B",
          MAIN_MEDICINE_ID
        );
        const prop = generateProposals(clean).find(
          (p) => p.receiverId === "A" && p.medicineId === MAIN_MEDICINE_ID
        );
        return prop ? rejectProposal(clean, prop, "surge_expected") : clean;
      });
    } else if (next === 5) {
      setState((prev) =>
        clearRejectionForGuarantee(prev, "A", "B", MAIN_MEDICINE_ID)
      );
    } else if (next === 6) {
      setState((prev) => {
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
      });
    }

    setDemoStep(next);
    setAnnouncement(DEMO_STEPS[next].title);
    return DEMO_STEPS[next].targetPath;
  }, [demoStep]);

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
