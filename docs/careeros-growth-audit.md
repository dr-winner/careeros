# CareerOS growth and UX audit

## Decision

Start with Ghana-based graduates and early-career applicants who already have an advert for a local or Ghana-eligible remote role. The job they hire CareerOS to do is simple: **tell me what my CV already proves, what the advert asks for that it doesn’t show, and what I should do next.**

Do not lead with “AI career agent” or compete as a broad jobs marketplace. [Teal’s Job Matcher](https://www.tealhq.com/tool/resume-job-description-match) already markets matching scores and keywords; [Jobberman Ghana](https://www.jobberman.com.gh/job-seeker) already offers local vacancies, alerts, and AI tools. CareerOS can stand out by delivering one useful decision on mobile, for an advert from any source, before signup. This is a hypothesis to test, not a proven acquisition channel.

## Evidence and priority

| Priority | What we found | Change and acceptance check |
| --- | --- | --- |
| P0 · first visit | The main CTA asked for an account while the live no-account checker was lower on the page. Landing copy promised PDF uploads while hosted file uploads were paused. The locked jobs destination and signed-out premium CTA were misleading. | Lead with the free checker. Make the sample clearly fictional and useful without calling AI. Explain paste-text in one line. Keep employer navigation secondary and explain which actions require an account. |
| P0 · after result | A live fictional data analyst check identified Power BI as a gap and named relevant matching skills. But “Unlock my full analysis” promised more than the same-tab summary delivered; mandatory onboarding could show before the summary. The onboarding CV step still submitted files to the disabled endpoint. | Explain what is carried forward; show the dashboard summary before optional setup. Allow pasted CV text and skip. Test first sign-in through first meaningful action with synthetic identities. |
| P0 · trust | Employer submissions are pending approval, while UI implied immediate publishing and inconsistent contact visibility. The score could be shared publicly by default through the original share text. | Describe approval and public contact before submit; do not promise turnaround. Share the free tool, not someone’s score. |
| P1 · discovery | Protected jobs aren’t a public entry point. The sitemap lacked a focused, indexable fit-check page. No verified traffic/conversion baseline was available. | Publish a dedicated fit-check page and useful examples. Audit search indexing; recruit a small opt-in cohort. Don’t publish protected or stale jobs data. |
| P1 · repeat use | Dashboard fetches several resources before useful recommendations, including full CV payloads to count records. Follow-up logic misses some capitalized statuses. Weekly digest counts searches as matches; re-engagement schedule and handler disagree. | Show one next application step; use metadata-only counts and isolated loading/error states. Fix status normalization, then send only opted-in alerts with actual matches, working unsubscribe and deduplication. |
| P2 · marketplace and revenue | Public and checkout price sources can drift. Billing and live video require independent verification. | Separate public pricing and FAQs from signed-in checkout. Verify quoted and charged prices in the sandbox. Keep video gated, and don't buy traffic until activation is measurable. |

## How to learn in 30 days

- Week 1: Inspect source-to-activation events for funnel completeness. Observe five people on phones using a real advert and a de-identified CV. Watch where they hesitate; don’t narrate the solution to them.
- Week 2: Recruit 15–25 opt-in people through Ghana job communities, career offices, and a founder LinkedIn post. Share the tool with tagged links; do not ask communities to distribute until the founder approves the outreach.
- Weeks 3–4: Test practical content for three roles. Pilot relevant job alerts only after consent, accuracy and unsubscribe are verified. Compare results by channel instead of pooling unlike audiences.

**Primary metric:** completed first checks per 100 qualified visits. Track hero click / sample viewed → job step completed → check started → check completed → signup → first useful saved action → seven-day return. Use only necessary, non-content event properties. Do not send CV text, job text, names, emails or private scores in new events. Audit existing analytics defaults separately. No validated traffic, signup, or retention totals were accessed; low adoption could be reach, conversion, retention, or a mix.

## Verification boundary

Public journeys were checked using fictional data. Signed-in behavior was inspected in source. This is not a claim that live Google OAuth, paid checkout, emails, CV storage migration, or two-device video were verified.
