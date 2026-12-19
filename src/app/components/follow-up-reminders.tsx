"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  buildFollowUpDraft,
  isFollowUpDue,
  type FollowUpAction,
  type FollowUpApplication,
} from "@/lib/application-follow-up";
import { copyTextToClipboard } from "@/lib/clipboard";

export interface FollowUpReminderApplication extends FollowUpApplication {
  jobTitle: string | null;
  companyName: string | null;
}

interface FollowUpRemindersProps {
  applications: FollowUpReminderApplication[];
  onChanged: () => Promise<void> | void;
}

function toDateInputValue(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

export default function FollowUpReminders({ applications, onChanged }: FollowUpRemindersProps) {
  const dueApplications = useMemo(
    () => applications.filter((application) => isFollowUpDue(application)),
    [applications],
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (dueApplications.length === 0) return null;

  const copyDraft = async (application: FollowUpReminderApplication) => {
    const draft = buildFollowUpDraft(application);
    const copied = await copyTextToClipboard(draft);
    if (!copied) {
      toast.error("Could not copy. Select the draft and copy it yourself.");
      return;
    }
    setCopiedId(application.id);
    toast.success("Copied");
    window.setTimeout(() => {
      setCopiedId((current) => (current === application.id ? null : current));
    }, 2000);
  };

  const patchApplication = async (
    application: FollowUpReminderApplication,
    body: Record<string, unknown>,
    successMessage: string,
  ) => {
    setBusyId(application.id);
    try {
      const response = await fetch(`/api/applications/${application.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        toast.error(data?.error || "Could not update this follow-up.");
        return;
      }
      toast.success(successMessage);
      await onChanged();
    } catch {
      toast.error("Could not update this follow-up.");
    } finally {
      setBusyId(null);
    }
  };

  const runAction = (application: FollowUpReminderApplication, action: FollowUpAction) => {
    const message = action === "mark_followed_up"
      ? "Marked as followed up"
      : "Snoozed for 7 days";
    return patchApplication(application, { followUpAction: action }, message);
  };

  return (
    <section
      className="animate-fade-up rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-5"
      aria-labelledby="follow-up-reminders-heading"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div>
          <h2 id="follow-up-reminders-heading" className="text-base font-semibold text-white">
            Follow up on {dueApplications.length} application{dueApplications.length === 1 ? "" : "s"}
          </h2>
          <p className="text-sm text-zinc-400 mt-1 leading-relaxed max-w-2xl">
            These roles have been waiting a week. Copy the draft and send it yourself — CareerOS never emails employers.
          </p>
        </div>
        <span className="mono text-[10px] px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-300 uppercase tracking-widest">
          Due now
        </span>
      </div>

      <div className="space-y-3">
        {dueApplications.map((application) => {
          const draft = buildFollowUpDraft(application);
          const busy = busyId === application.id;
          return (
            <article
              key={application.id}
              className="rounded-xl border border-white/[0.08] bg-[#0d0d18] p-4"
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-white truncate">
                    {application.jobTitle || "Untitled role"}
                  </h3>
                  {application.companyName && (
                    <p className="mono text-xs text-cyan-400 mt-0.5">{application.companyName}</p>
                  )}
                </div>
                <label className="mono text-[10px] text-zinc-500 flex items-center gap-2">
                  Follow-up date
                  <input
                    type="date"
                    defaultValue={toDateInputValue(application.followUpDueAt)}
                    disabled={busy}
                    onChange={(event) => {
                      const value = event.target.value;
                      void patchApplication(
                        application,
                        { followUpDueAt: value ? new Date(`${value}T09:00:00.000Z`).toISOString() : null },
                        value ? "Follow-up date saved" : "Follow-up date cleared",
                      );
                    }}
                    className="mono text-xs px-2 py-1.5 rounded-lg border border-white/[0.08] bg-[#131320] text-zinc-300 focus:border-purple-500/50 focus:outline-none"
                  />
                </label>
              </div>

              <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-xs text-zinc-300 leading-relaxed font-sans">
                {draft}
              </pre>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyDraft(application)}
                  className="agent-button-primary press-scale px-3 py-2 text-xs"
                >
                  {copiedId === application.id ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction(application, "mark_followed_up")}
                  className="mono text-xs px-3 py-2 rounded-lg border border-green-500/30 text-green-400 hover:bg-green-500/10 transition-colors disabled:opacity-50"
                >
                  Mark followed up
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction(application, "snooze")}
                  className="mono text-xs px-3 py-2 rounded-lg border border-white/[0.08] text-zinc-400 hover:text-white hover:border-purple-500/40 transition-colors disabled:opacity-50"
                >
                  Snooze 7 days
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
