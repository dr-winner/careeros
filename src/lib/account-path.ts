/** Public copy for what a free CareerOS account can do after the fit check. */

export const ACCOUNT_CONTINUE_LABEL = "Save this check on a free account";

export const ACCOUNT_PATH_STEPS = [
  {
    title: "Save this CV",
    body: "Keep the CV from the check on your account. The paste is stored only if you choose an account and save it.",
  },
  {
    title: "Watch scored jobs",
    body: "Set a daily alert for a role. When a CV is saved, later alerts can score new matches against it.",
  },
  {
    title: "Review an application pack",
    body: "Prepare a pack for a job, then edit, approve, or discard it. A free account prepares the cover letter. A tailored CV is Premium. CareerOS never submits the application.",
  },
  {
    title: "Follow up after you apply",
    body: "Track the application and get a reminder with a draft. You send it yourself. CareerOS never emails the employer.",
  },
] as const;
