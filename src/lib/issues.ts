import type { Issue } from "@/db/schema";

/**
 * What stops a filing. Errors stop everyone. Warnings also stop a licensee, until each is corrected or, where the
 * figure can be true (the warning carries an explain code), explained in writing for the Commission to review.
 * Commission staff may file warnings after reviewing them. Notices never stop a filing: they say what the Hub will
 * do with the data and need no correction.
 */
export const blockingIssues = (issues: Issue[], byLicensee: boolean) =>
  issues.filter((i) => i.level === "error" || (byLicensee && i.level === "warning" && !(i.explain && i.explanation)));

/** Flags a licensee can only clear by correcting the figures. */
export const mustCorrect = (issues: Issue[]) => blockingIssues(issues, true).filter((i) => !i.explain);
/** Flags a licensee may explain instead, still without an explanation. */
export const toExplain = (issues: Issue[]) => blockingIssues(issues, true).filter((i) => i.explain);
export const explained = (issues: Issue[]) => issues.filter((i) => i.explanation);

export const MIN_EXPLANATION = 15;
export const MAX_EXPLANATION = 1000;

/** Adds the licensee's explanations, keyed by explain code. Only flags that may be explained take one; too-short text is ignored. */
export function applyExplanations(issues: Issue[], given: Record<string, unknown>): Issue[] {
  return issues.map((i) => {
    if (!i.explain || !Object.hasOwn(given, i.explain)) return i;
    const text = String(given[i.explain] ?? "").trim().slice(0, MAX_EXPLANATION);
    return text.length >= MIN_EXPLANATION ? { ...i, explanation: text } : i;
  });
}

/** Message without its figures, so the same flag on many rows reads as one kind. */
export const issueKind = (message: string) =>
  message.replace(/\([^)]*\)/g, "").replace(/[\d.,]+ MWh/g, "").replace(/^Heat rate \d+ kJ\/kWh/, "Heat rate").replace(/\s+/g, " ").replace(/\s+([.,;])/g, "$1").trim();

export const countIssues = (issues: Issue[]) => ({
  errors: issues.filter((i) => i.level === "error").length,
  warnings: issues.filter((i) => i.level === "warning").length,
});

export const flags = (n: number) => `${n.toLocaleString("en-GB")} flag${n === 1 ? "" : "s"}`;

/** Why a licensee's return is held back, e.g. "2 flags to correct and 1 flag to correct or explain". */
export function heldBack(issues: Issue[]): string {
  const c = mustCorrect(issues).length, e = toExplain(issues).length;
  return [c ? `${flags(c)} to correct` : "", e ? `${flags(e)} to correct or explain` : ""].filter(Boolean).join(" and ");
}
