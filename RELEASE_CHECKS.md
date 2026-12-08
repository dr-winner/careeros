# CareerOS preview release checks

1. Run lint, typecheck, unit tests, and a production build. Do not promote a failed check.
2. Use a preview wired to isolated test services, including its own Clerk configuration and database. In a clean browser, choose **Continue with Google** using a dedicated preview test account. Confirm the callback returns to that preview, not production. No production account data, CVs, or payment credentials are needed.
3. Verify first-run onboarding and the returning dashboard. The smoke test can use a temporary Playwright session file from the same preview. Keep that file in an ignored directory such as `playwright/.auth/`; do not attach it to a report, commit it, or share it. Run:

   ```sh
   BASE_URL=https://<verified-preview-host> \
     CAREEROS_TEST_STORAGE_STATE=playwright/.auth/test-user.json \
     CAREEROS_REQUIRE_AUTH_SMOKE=1 CI=1 \
     npx playwright test e2e/account-smoke.spec.ts --project=chromium --reporter=line
   ```

   The check uses the authenticated session to confirm the CareerOS database user exists (or is provisioned), finishes a fresh test account via **Skip setup**, and verifies the dashboard survives reload. Repeat with an existing test account. The automated step does not itself test Google's OAuth interaction.
4. Do not promote before the signed-in smoke passes. Independently verify both a failed and successful onboarding save with synthetic input. Re-check the production domain maps to the expected release after promotion.

Do not use real charges, carry production state into preview, or enable 1:1 video broadly until a separate two-device pilot passes.

## Video pilot

Leave `NEXT_PUBLIC_CAREEROS_VIDEO_PILOT` unset in production. On a dedicated
preview, set it to `1` and redeploy with test services. Confirm text interview
practice and the Question Bank still work without camera access. For video:

- Create a room as a test host and join as a guest on a second device on another
  network (for example Wi-Fi and mobile data). Confirm both people can hear and
  see each other without screen sharing or recording.
- Repeat on iOS Safari and Android Chrome. Try declining camera access, toggling
  the microphone, leaving, and reconnecting. Confirm tracks stop on leave.
- Try a restricted network. The current implementation uses discovery servers
  only: if the peers cannot connect directly, validate a TURN relay before any
  wider rollout.
- Do not include real candidates or personal information in the pilot.
