import type { FitEdit } from "./fit-preview";

export type FitReportCopySource = {
  fitScore: number;
  verdict: string;
  missingCount?: number;
  teaser?: string | null;
  edit?: FitEdit | null;
  suggestion?: string | null;
};

export function shouldShowFitGap(result: {
  missingCount: number;
  teaser?: string | null;
  edit?: FitEdit | null;
  suggestion?: string | null;
}): boolean {
  const teaser = result.teaser?.trim() ?? "";
  const hasEdit = Boolean(result.edit?.target?.trim() && result.edit?.rewrite?.trim());
  const hasSuggestion = Boolean(result.suggestion?.trim());
  return result.missingCount > 0 || teaser.length > 0 || hasEdit || hasSuggestion;
}

function usableEdit(result: FitReportCopySource): { target: string; rewrite: string } | null {
  const target = result.edit?.target?.trim() ?? "";
  const rewrite = result.edit?.rewrite?.trim() ?? "";
  return target && rewrite ? { target, rewrite } : null;
}

/** Text the visitor can paste into a CV or notes. Prefers the rewrite, then the next step, then the summary. */
export function fitReportCopyText(result: FitReportCopySource): string {
  const edit = usableEdit(result);
  if (edit) return edit.rewrite;
  const suggestion = result.suggestion?.trim() ?? "";
  if (suggestion) return suggestion;
  const score = Number.isFinite(result.fitScore) ? `${Math.round(result.fitScore)}% estimated fit` : "";
  const verdict = result.verdict?.trim() ?? "";
  const teaser = result.teaser?.trim() ?? "";
  return [score, verdict, teaser].filter(Boolean).join(". ");
}

export function fitReportCopyLabel(result: FitReportCopySource): string {
  if (usableEdit(result)) return "Copy rewrite";
  if (result.suggestion?.trim()) return "Copy next step";
  return "Copy summary";
}
