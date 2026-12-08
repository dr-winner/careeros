const steps = [
  ["01", "Paste the job advert", "Copy the role description and requirements, whether you found the vacancy on a job board or in a group chat."],
  ["02", "Paste your CV text", "Add your relevant experience, skills, and education. You don’t need to include your address or contact details."],
  ["03", "Make one useful edit", "See what already matches and what the CV doesn’t make clear. Add factual evidence where you have it, then check again."],
] as const;

export default function HowItWorks() {
  return (
    <section className="border-y border-white/5 px-6 py-16 sm:py-20" aria-labelledby="fit-how-heading">
      <div className="mx-auto max-w-5xl">
        <h2 id="fit-how-heading" className="font-display text-center text-3xl font-bold text-white sm:text-4xl">From job advert to next step</h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-3">
          {steps.map(([number, title, description]) => (
            <li key={number} className="rounded-2xl border border-white/10 bg-white/[0.025] p-6">
              <span aria-hidden="true" className="mono text-sm text-cyan-300">{number}</span>
              <h3 className="mt-3 text-lg font-semibold text-white">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
