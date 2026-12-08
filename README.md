# MediBank

> **Others tell hospitals what to share. We make it safe to say yes.**

MediBank is a simulated medicine redistribution decision-support prototype for district health networks (modeled on a fictional Pune district cluster). It pairs **censored-demand correction** with a **give-back guarantee**—reserved replacement stock at the district warehouse, an automatic recall trigger, and sharing credits—so donor facilities can lend near-expiry or surplus stock without risking their own patients.

All data is simulated and marked with a permanent **Simulated data** badge. No transfer or order is executed without human approval.

## Setup

### Requirements
- Node.js 20+ and npm

### Local development
```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### Tests, lint, and production build
```bash
npm test
npm run lint
npm run build
```

### Optional Gemini explanation route
By default, `/api/explain` returns a deterministic template explanation. To enable optional plain-language summaries via Gemini on the server side (the model never computes or alters numbers):
```bash
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash
```
Set these in `.env.local` (already ignored by `.gitignore`) or in your Vercel project environment variables.

## Decision Logic (`/lib`)

- **`lib/demand.ts`**: Computes `naive` (`totalDispensed / totalDays`), `corrected` (`totalDispensed / inStockDays`), and `p90` (90th percentile of rolling 7-day in-stock means). Widens the window and flags `lowConfidence` when fewer than 7 in-stock days exist.
- **`lib/stockout.ts`**: Simulates day-by-day consumption using FEFO (first expiry, first out), returning `stockoutDay`, `daysOfCover`, and `expiringUnused` per batch.
- **`lib/safety.ts`**: Computes donor reserve (`p90 × lateLeadDays + 3 × corrected`) and `lendable = max(0, usableStock − reserve)`.
- **`lib/match.ts`**: Deterministic greedy matcher sorted by earliest stockout (credits break ties only for equal stockout day). Enforces donor reserve, arrival before stockout, consumption before expiry, and cold-chain lane capability, returning plain-language rejection reasons for every excluded donor.
- **`lib/guarantee.ts`**: Builds the safety receipt (donor cover at 2× demand, normal/late replacement arrival), reserves warehouse stock upon approval, and evaluates recall triggers (`cover < backupTransit + 5d` or `cover < normalLeadDays`) in order: (1) reserved warehouse stock, (2) unused receiver stock above receiver reserve, (3) district officer escalation.
- **`lib/credits.ts`**: Awards `+1` point per approved unit lent.
- **`lib/verify.ts`**: Flags **Verify shelf count** and blocks transfer approval when recorded stock > 0 has 0 dispensed for 5+ consecutive days despite normal demand > 1/day.
- **`lib/procurement.ts`**: Computes `max(0, p90 × leadDays + safetyStock − usableStock − incomingTransfers − openOrders)` with full arithmetic shown.

## Assumptions & Limitations

- **Simulated data only**: Facilities (`Wagholi PHC`, `Hadapsar CHC`, `Loni PHC`, `District Warehouse`), stock batches, lanes, and 60-day dispensing logs are generated deterministically via a seeded PRNG (`lib/prng.ts` and `lib/seed.ts`).
- **Browser persistence**: State persists locally in `localStorage` (`medibank_sim_state_v1`) with no backend database, authentication, or real hospital integration.
- **Language templates**: Marathi and Hindi proposal previews use fixed deterministic templates marked **"Needs review by a fluent speaker"** rather than live translation.
- **Out of scope / future work**: Real patient records, hospital ERP/e-Aushadhi integration, authentication, payments, blockchain ledgers, and vehicle route optimization / shared milk-run logistics.

## Deploy to Vercel

1. Ensure `npm test` and `npm run build` pass locally.
2. Push this repository to GitHub (`.env*` is in `.gitignore`).
3. In Vercel, choose **Add New → Project**, import the repository (Framework Preset: **Next.js**), and click **Deploy**.
4. Optionally add `GEMINI_API_KEY` and `GEMINI_MODEL` in **Project Settings → Environment Variables** and redeploy.
5. Open the deployed URL and run the 6-step **Next step** guided demo on desktop and mobile.
