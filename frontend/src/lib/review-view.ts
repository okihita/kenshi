// Pure helpers for the review queue's URL-backed tabs.

export type ReviewTab = "drafts" | "posted" | "reversed" | "rejected";

export const REVIEW_TABS: readonly ReviewTab[] = ["drafts", "posted", "reversed", "rejected"] as const;

export function reviewTabFromParam(raw: string | null): ReviewTab | null {
  if (!raw) return null;
  const value = raw.trim();
  return (REVIEW_TABS as readonly string[]).includes(value) ? (value as ReviewTab) : null;
}

/** Default tab (`drafts`) keeps the URL clean; other tabs are deep-linkable. */
export function reviewTabHref(tab: ReviewTab): string {
  return tab === "drafts" ? "/review" : `/review?tab=${tab}`;
}
