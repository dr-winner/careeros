import type { FitEdit } from "./fit-preview";

export function shouldShowFitGap(result: {
  missingCount: number;
  teaser?: string | null;
  edit?: FitEdit | null;
}): boolean {
  const teaser = result.teaser?.trim() ?? "";
  const hasEdit = Boolean(result.edit?.target?.trim() && result.edit?.rewrite?.trim());
  return result.missingCount > 0 || teaser.length > 0 || hasEdit;
}
