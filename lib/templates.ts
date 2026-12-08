import type { TransferProposal } from "./types";

export type PreviewLanguage = "en" | "mr" | "hi";

export interface ProposalTemplatePreview {
  language: PreviewLanguage;
  languageLabel: string;
  needsReviewBadge?: string;
  headline: string;
  body: string;
  guaranteeLine: string;
}

export function formatProposalTemplate(
  proposal: TransferProposal,
  lang: PreviewLanguage
): ProposalTemplatePreview {
  const donor = proposal.donorName ?? "No donor";
  const receiver = proposal.receiverName;
  const qty = proposal.qty;
  const unit = proposal.unit;
  const med = proposal.medicineName;
  const transit = proposal.transitDays ?? 0;
  const coverAt2x = proposal.safetyReceipt?.donorDaysOfCoverAt2x ?? 0;
  const wTransit = proposal.safetyReceipt?.replacementArrivalNormalDays ?? 2;

  if (lang === "mr") {
    return {
      language: "mr",
      languageLabel: "मराठी (Marathi)",
      needsReviewBadge: "Needs review by a fluent speaker",
      headline: `${donor} कडून ${receiver} साठी ${qty} ${unit} ${med} हस्तांतरण प्रस्ताव`,
      body: `${receiver} येथे दिवस ${proposal.receiverStockoutDay} ला साठा संपणार आहे. ${donor} कडून ${qty} ${unit} पाठवल्यास साठा ${transit} दिवसांत पोहोचेल आणि ${receiver} ला ${proposal.receiverCoverAfterDays} दिवसांचा साठा मिळेल.`,
      guaranteeLine: `परतफेड हमी: २× मागणी असतानाही ${donor} कडे ${coverAt2x} दिवसांचा साठा राहील. जिल्हा गोदामात ${qty} ${unit} राखीव आहेत (${wTransit} दिवसांत परतफेड).`,
    };
  }

  if (lang === "hi") {
    return {
      language: "hi",
      languageLabel: "हिन्दी (Hindi)",
      needsReviewBadge: "Needs review by a fluent speaker",
      headline: `${donor} से ${receiver} के लिए ${qty} ${unit} ${med} हस्तांतरण प्रस्ताव`,
      body: `${receiver} में दिन ${proposal.receiverStockoutDay} को स्टॉक समाप्त होने का अनुमान है। ${donor} से ${qty} ${unit} भेजने पर यह ${transit} दिन में पहुँचेगा और ${receiver} को ${proposal.receiverCoverAfterDays} दिन की आपूर्ति मिलेगी।`,
      guaranteeLine: `वापसी गारंटी: २× मांग होने पर भी ${donor} के पास ${coverAt2x} दिन का स्टॉक सुरक्षित रहेगा। जिला गोदाम में ${qty} ${unit} आरक्षित हैं (${wTransit} दिन में आपूर्ति)।`,
    };
  }

  return {
    language: "en",
    languageLabel: "English",
    headline: `Transfer ${qty} ${unit} of ${med} from ${donor} to ${receiver}`,
    body: `${receiver} is projected to run out on day ${proposal.receiverStockoutDay}. Sending ${qty} ${unit} from ${donor} arrives in ${transit} day(s) and gives ${receiver} ${proposal.receiverCoverAfterDays} days of cover from today.`,
    guaranteeLine: `Give-back guarantee: ${donor} retains ${coverAt2x} days of cover even at 2× demand, with ${qty} ${unit} reserved at District Warehouse (${wTransit}-day backup transit) and automatic recall protection.`,
  };
}
