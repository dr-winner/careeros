# CareerOS mobile usability pilot

**Goal:** Can five Ghana-based early-career job seekers find the checker, finish a check on their own phone, and name one truthful change they would make before applying? Recruit people who have looked for work recently, across Android and iPhone if possible. Run 15 minutes with each, one at a time.

## Invitation draft

Hi! I’m testing CareerOS, a tool for people applying for jobs. Would you spend 15 minutes trying it on your phone and telling me what feels clear or confusing? No account or real CV needed. I’ll provide a fictional advert and CV. I’m testing the website, not you. Let me know if you’re interested.

## Moderator script

“This is voluntary. You can stop or skip anything. I’ll take anonymous notes about what happens, not record you or collect personal details. Please use only the fictional text. Is it okay to begin?”

1. Start at [careeros.live](https://careeros.live/), not the checker URL. Ask, “What do you think this site helps you do? Where would you start if you found a job you might apply for?”
2. Share the fictional text below. “You want to decide whether this CV is ready for that advert. Show me what you’d do.” Don’t name any buttons. If stuck, ask “What would you try next?” and record assistance separately.
3. Ask, “What does this result tell you? What, if anything, would you change before applying? What would you do next?” If they choose sign-up, note it and stop before personal details. This exercise tests the live signed-out experience only.

**Fictional advert**

> Junior Data Analyst, Accra. Clean weekly sales data, query records with SQL, and prepare Excel summaries. Build Power BI dashboards to track revenue and inventory. Present findings to the operations team and document how reports are produced.

**Fictional CV**

> Early-career analyst with a six-month retail internship. Used SQL to extract and validate weekly sales records. Built Excel summaries with pivot tables and tracked missing stock across three branches. Presented monthly findings to the operations team and documented the reporting steps for the next intern.

## Anonymous scorecard

| Session | Phone/browser | First tap | Reached checker | Finished unaided? | Time to result | One truthful change or gap | Next action / first blocker |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P01 | | | | | | | |
| P02 | | | | | | | |
| P03 | | | | | | | |
| P04 | | | | | | | |
| P05 | | | | | | | |

“Power BI isn’t shown; I wouldn’t claim it” is a valid answer. If four of five finish unaided in three minutes and explain a sensible next step, move to a small opt-in cohort. If two hit the same blocker, fix that step and retest with new volunteers. Treat privacy confusion as a priority. Five sessions are for finding friction, not estimating market-wide conversion.

## Separate release check for signed-in features

Never run this against production or with an existing customer's session. Verify that the Preview uses an isolated Clerk test instance and database. Prepare a fresh disposable user with no completed onboarding; keep the session file private and outside Git. First, manually check that completing sign-up from the fit result in the same tab lands on the dashboard with the summary. Then use a fresh test account to check that ordinary sign-up still opens setup. On both, verify paste save, a retry, and skip. Use the fictional text above and verify no file is written.

The smoke test uses an existing disposable Preview session and a synthetic summary. It checks both CV entry points without submitting either form. It accepts only this branch's protected Preview URL, blocks browser write requests to the app, and disables test traces, screenshots, and video.

```sh
CI=1 BASE_URL='https://careeros-git-fix-careeros-activation-pilot-dr-winners-projects.vercel.app' \
  CAREEROS_TEST_STORAGE_STATE='/safe/path/disposable-preview-session.json' \
  CAREEROS_REQUIRE_FIT_HANDOFF_SMOKE=1 \
  npx playwright test e2e/fit-handoff-smoke.spec.ts --project=chromium --project='Mobile Chrome'
```

The smoke test does not complete OAuth, write a CV or validate provider isolation by itself. Record those checks separately before promoting the signed-in changes.
