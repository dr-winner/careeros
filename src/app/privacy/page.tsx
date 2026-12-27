import Link from "next/link";

export const metadata = {
  title: "Privacy Policy – CareerOS",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0f] text-zinc-300 px-6 py-16 max-w-3xl mx-auto">
      <Link href="/" className="text-purple-400 text-sm hover:text-purple-300 mb-8 inline-block">← Back</Link>
      <h1 className="text-3xl font-bold text-white mb-2">Privacy Policy</h1>
      <p className="text-zinc-500 text-sm mb-10">Last updated: 18 December 2026</p>

      <div className="space-y-8 text-sm leading-relaxed">
        <section>
          <h2 className="text-white font-semibold text-base mb-3">The free fit check</h2>
          <p>On the home page and at the CV fit check you can paste a job advert and your CV without creating an account. We send that text to an AI company so it can compare the two. We try Groq first. If Groq does not return a usable answer, we send the same text to TokenRouter. If TokenRouter also fails, we send it to OpenAI. We stop at the first one that answers, so the later companies do not receive the text when an earlier one succeeds. This free check does not send your paste to Anthropic.</p>
          <p className="mt-3">We do not save the advert or the CV in our database when you run the check. The log line for this check records only the kind of error, not the words you pasted. The rate limit counts your IP address, not the text. This browser tab keeps the score and how many requirements were missing, for 30 minutes, so the next page can show that summary. The pasted words are not in that summary. When you open the page we also delete an older browser key that used to hold more of a previous preview.</p>
          <p className="mt-3">If you choose Save this check on a free account or Sign in from the result, this same tab also keeps the advert and the CV for 30 minutes so you can save them after you are signed in. That copy stays in the browser. It is not written to our database, the page address, our logs, analytics, or error reports. We delete it when you save, when you choose not to keep it, when you start another check, when the 30 minutes end, or when you close the tab. If you do not choose an account, we do not keep that copy. Saving the CV then stores it with your account, the same way as any CV you paste while signed in. Saving an alert stores a short role title you can edit, not the full advert.</p>
          <p className="mt-3">If every AI company fails, the site can say the checker is down for about 10 minutes. For that we keep only the company name, the error type, and the HTTP status code, in the server&apos;s memory and in Upstash when that cache is configured. We do not keep the company&apos;s error message, and we do not send that message to our error monitor.</p>
          <p className="mt-3">How long Groq, TokenRouter, or OpenAI keep a copy of what we send is decided by those companies and by the settings on our accounts with them. This app does not set a retention period, and it does not send a flag that asks them to delete the text immediately. From the code alone we cannot promise that they delete the paste straight away, or that they never use API inputs to train models.</p>
        </section>
        <section>
          <h2 className="text-white font-semibold text-base mb-3">What we collect</h2>
          <p>When you create an account through Clerk we receive your name and email address. Inside CareerOS you may add a professional headline, experience summary, target role, country and phone number; upload CVs; save jobs; track applications; set up job alerts; and, if you use referrals, a mobile money number for payouts. We also record which features you use (for example that an analysis was run) so we can operate quotas and improve the product.</p>
        </section>

        <section>
          <h2 className="text-white font-semibold text-base mb-3">How we use it</h2>
          <p>Your data is used to provide CareerOS: extracting skills from your CV, scoring your fit against jobs, generating cover letters and interview practice, sending the alerts you asked for, processing payments and referral payouts, and supporting you. We do not sell your personal data and we do not share it with advertisers.</p>
        </section>

        <section>
          <h2 className="text-white font-semibold text-base mb-3">Service providers we rely on</h2>
          <p>We share only the data each provider needs to do its job:</p>
          <ul className="list-disc pl-5 mt-2 space-y-1 text-zinc-400">
            <li><span className="text-zinc-300">Clerk</span> — authentication and account management.</li>
            <li><span className="text-zinc-300">Vercel</span> (hosting) and <span className="text-zinc-300">Neon</span> (database) — running the app and storing your account data. Uploaded CV files are stored in Vercel Blob.</li>
            <li><span className="text-zinc-300">Upstash</span> — rate limiting and short-lived caching of public job listings.</li>
            <li><span className="text-zinc-300">AI providers</span> — The free fit check is described above. When you are signed in, CV text and job text you submit for an analysis, a cover letter, or interview practice go through the same order: Groq, then TokenRouter, then OpenAI. The paid CV rewrite tries Anthropic first, then OpenAI, then that same order. Uploaded CV files are stored in Vercel Blob, and the text we extract is stored in our Neon database with your account, until you delete the CV or ask us to delete the account. A paste into the free fit check is not stored that way unless you later choose to save the CV on your account.</li>
            <li><span className="text-zinc-300">Moolre</span> — payments and mobile-money payouts. Moolre receives your email, the amount and, for payouts, the wallet number you provide.</li>
            <li><span className="text-zinc-300">Resend</span> — transactional email and job alerts.</li>
            <li><span className="text-zinc-300">PostHog</span> — product analytics (see below).</li>
            <li><span className="text-zinc-300">Sentry</span> — error monitoring so we can fix crashes (see below).</li>
          </ul>
        </section>

        <section>
          <h2 className="text-white font-semibold text-base mb-3">Analytics and error monitoring</h2>
          <p>PostHog tells us which pages are opened and whether a fit check started, finished, or failed. Those events do not include the advert or the CV. We do not turn on autocapture for text boxes, and we tell PostHog to mask every input. If a session recording is on, the words in text boxes are masked and the request and response bodies are removed before they are saved, so a paste cannot travel with the recording. When you are signed in, PostHog also receives your user ID, name, and email so we can see where signed-in people get stuck. We do not use this for advertising.</p>
          <p className="mt-3">Sentry receives error reports so we can fix crashes. We do not ask it to attach your IP address, cookies, or other default personal details. On the live site, about one in ten requests is included in a performance trace. We do not record a replay of a normal visit. If an error happens, Sentry may record one replay, with all text, all inputs, and all media masked, so the words in the boxes cannot be read. Before anything is sent, we remove request bodies and any job or CV fields, including from the trail of events that led to the error. The browser sends these reports to CareerOS at /monitoring, and we pass them on to Sentry. If you would like your analytics data deleted, email us and we will remove it.</p>
        </section>

        <section>
          <h2 className="text-white font-semibold text-base mb-3">Cookies and local storage</h2>
          <p>Clerk sets cookies to keep you signed in. PostHog sets a first-party cookie to recognise repeat visits. If you arrive through a referral link we store a short-lived cookie so the person who referred you gets credit when you sign up. The browser can remember onboarding progress in local storage. When you run a public fit check, the same tab can keep the score and a requirement count for up to 30 minutes. The job advert and CV text are not included in that saved summary. If you choose to create an account or sign in from that result, the same tab keeps the advert and CV as well, for the same 30 minutes, until you save them, dismiss them, or close the tab. We do not use advertising cookies.</p>
          <p className="mt-3">On a job page, an application pack you prepare stays in this browser tab, and only for that job. A free account&apos;s pack is the cover letter. A Premium pack also includes the tailored CV. You can leave the page and come back to the same job in this tab without losing it. Refreshing the page keeps it. A new tab does not have it. We do not write that draft to your account, and we do not put it in the page address, our logs, analytics, or error reports. We delete it when you discard the pack, when you sign out, or when you close the tab.</p>
        </section>

        <section>
          <h2 className="text-white font-semibold text-base mb-3">Job listings</h2>
          <p>Jobs you see are fetched from public job boards and company career pages. Searching does not send your personal data to those sources. When you click Apply you leave CareerOS and the destination site&apos;s privacy policy applies.</p>
        </section>

        <section>
          <h2 className="text-white font-semibold text-base mb-3">Retention and deletion</h2>
          <p>We keep your data while your account is active. You can delete individual CVs from the CVs page at any time. To delete your whole account and all associated data, email <a href="mailto:support@careeros.live" className="text-purple-400 hover:underline">support@careeros.live</a> from your account address; we complete deletion requests within 30 days, subject to records we must keep for payment reconciliation.</p>
        </section>

        <section>
          <h2 className="text-white font-semibold text-base mb-3">Your rights</h2>
          <p>You can ask us for a copy of the personal data we hold about you, ask us to correct it, or ask us to delete it. We respond within 30 days. Ghana&apos;s Data Protection Act, 2012 (Act 843) applies to our processing.</p>
        </section>

        <section>
          <h2 className="text-white font-semibold text-base mb-3">Contact</h2>
          <p>Questions? Email <a href="mailto:support@careeros.live" className="text-purple-400 hover:underline">support@careeros.live</a>.</p>
        </section>
      </div>
    </div>
  );
}
