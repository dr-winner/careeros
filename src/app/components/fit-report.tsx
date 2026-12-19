import type { Ref } from "react";
import { shouldShowFitGap } from "@/lib/fit-preview-view";
import styles from "./public-ui.module.css";

export type FitReportResult = {
  fitScore: number;
  verdict: string;
  matchedSkills: readonly string[];
  missingCount: number;
  teaser?: string | null;
  edit?: { target: string; rewrite: string } | null;
  suggestion?: string | null;
};

export default function FitReport({
  result,
  eyebrow,
  title,
  titleTabIndex,
  titleRef,
}: {
  result: FitReportResult;
  eyebrow: string;
  title: string;
  titleTabIndex?: number;
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  const gapVisible = shouldShowFitGap({
    missingCount: result.missingCount,
    teaser: result.teaser,
    edit: result.edit,
    suggestion: result.suggestion,
  });
  const teaser = (result.teaser ?? "").trim();
  const editTarget = result.edit?.target?.trim() ?? "";
  const editRewrite = result.edit?.rewrite?.trim() ?? "";
  const suggestion = result.suggestion?.trim() ?? "";

  return (
    <>
      <div className={styles.resultHeader}>
        <span className={styles.resultScore} role="img" aria-label={`${result.fitScore}% estimated fit`}>{result.fitScore}%</span>
        <div>
          <p className={styles.eyebrow}>{eyebrow}</p>
          <h3 tabIndex={titleTabIndex} ref={titleRef} className={styles.resultTitle}>{title}</h3>
        </div>
      </div>
      {result.matchedSkills.length > 0 && (
        <div>
          <strong>Evidence of a match</strong>
          <ul className={styles.chips}>
            {result.matchedSkills.map((skill, index) => <li key={`${index}-${skill}`}>{skill}</li>)}
          </ul>
        </div>
      )}
      {gapVisible && (
        <div className={styles.evidence}>
          {result.missingCount > 0 && (
            <strong>{result.missingCount} requirement{result.missingCount !== 1 ? "s" : ""} not clearly evidenced</strong>
          )}
          {teaser && <p>{teaser}</p>}
          {editTarget && editRewrite ? (
            <p><strong>Next step:</strong> Change {editTarget}. {editRewrite}</p>
          ) : suggestion ? (
            <p><strong>Next step:</strong> {suggestion}</p>
          ) : null}
        </div>
      )}
    </>
  );
}
