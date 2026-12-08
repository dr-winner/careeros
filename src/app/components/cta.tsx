import Link from "next/link";

export default function CTA() {
  return (
    <section className="border-t border-white/5 px-6 py-20 text-center">
      <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">Have a job in mind?</h2>
      <p className="mx-auto mt-4 max-w-md leading-relaxed text-zinc-400">
        Check an advert from a job board, employer website, or WhatsApp before you spend time tailoring your application.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
        <Link href="/#fit-check" className="agent-button agent-button-primary press-scale">Check my fit</Link>
        <Link href="/sign-in" className="px-3 py-2 text-sm text-zinc-300 hover:text-white">Already use CareerOS? Sign in</Link>
      </div>
    </section>
  );
}
