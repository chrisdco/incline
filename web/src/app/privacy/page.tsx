import type { Metadata } from "next";
import Link from "next/link";

import { InclineMark } from "@/components/incline-mark";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Incline collects, where it goes, and how to get it back or deleted.",
};

/** The public contact for privacy and deletion requests. */
const CONTACT = "chrisdcosta.work@gmail.com";
const UPDATED = "30 December 2026";

const LINK = "font-medium text-teal-700 underline underline-offset-2 dark:text-teal-300";

/**
 * Privacy policy, plain words. Facts come from the code, not from habit:
 * Health Connect types from app.json, AI routing from src/ai, processors
 * from the stack (Clerk, Supabase, Vercel, Sentry, Groq, Google Gemini, Cloudflare Workers AI). Account deletion
 * is still flagged off (docs/decisions/ACCOUNT-DELETION.md), so deletion is
 * by email until it goes live; update the "Delete" section when it does.
 * Play Console needs this page's URL, and its #delete anchor for deletion.
 */
export default function PrivacyPage() {
  return (
    <article className="mx-auto w-full max-w-2xl px-5 py-12 md:py-20">
      <Link href="/" className="inline-flex items-end gap-1.5 text-sm font-semibold" aria-label="Incline home">
        <InclineMark size={15} className="mb-[2px]" /> Incline
      </Link>
      <h1 className="font-display mt-8 text-5xl">Privacy</h1>
      <p className="mt-3 text-sm text-muted">Last updated {UPDATED}</p>

      <div className="mt-10 space-y-10 leading-relaxed [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        <section>
          <h2>The short version</h2>
          <ul>
            <li>Your training log is yours. We store it so it syncs between your phone and the web, and to show it to people you choose.</li>
            <li>No ads, and we don&apos;t sell or share your data for advertising.</li>
            <li>AI features send only what a request needs, and the app keeps a list of every request that left your phone.</li>
            <li>You can download everything, and ask us to delete everything.</li>
          </ul>
        </section>

        <section>
          <h2>What we collect</h2>
          <ul>
            <li><strong>Your account:</strong> your email address and name, through our sign-in provider.</li>
            <li>
              <strong>Your training:</strong> workouts, sets, routines, programs, body weight, measurements and the notes
              you write. Your phone keeps the full log; a copy syncs to our database so the web app and your other
              devices see the same thing.
            </li>
            <li><strong>Your profile:</strong> your username, bio, goal and who may see what. If you use Friends, also who you follow, block or report.</li>
            <li><strong>What you write to us:</strong> messages, and which app version they came from.</li>
            <li><strong>Settings</strong> you choose in the app, such as units and the character&apos;s look.</li>
            <li>
              <strong>Crash and error reports:</strong> what broke, on which screen and device, so we can fix it.
            </li>
            <li>
              <strong>Website visits:</strong> page views counted without cookies, and how fast pages load. Nothing that
              identifies you.
            </li>
          </ul>
        </section>

        <section>
          <h2>If someone coaches you</h2>
          <p>
            A person can ask to coach you in Incline. They see nothing until you accept, and then only what you switch on: your
            workouts, stalled lifts and plan progress, and separately the searches and discarded workouts where you got stuck. Your
            body weight, photos, notes and Ask chats are never shared. You can change it or stop at any time, and their access ends
            right away.
          </p>
        </section>

        <section>
          <h2>If you use Friends</h2>
          <p>
            Friends is off until you turn it on. Then other people who use it can find you by username, and by name unless you
            switch that off, and see your name, username and bio. Followers can see your goal and your workouts: the exercises,
            sets, weights, time and date. On a private account, which is the default, you approve every follower. On a public
            account anyone can follow you. You choose per section who sees it.
          </p>
          <p>
            Your notes, photos, gym, body weight, measurements and Ask chats are never shown to friends. If you unfollow, remove
            or block someone, or turn Friends off, it takes effect right away. We read reports to act on them, and the person
            reported isn&apos;t told who sent one.
          </p>
        </section>

        <section id="health-connect" className="scroll-mt-8">
          <h2>Health Connect (Android)</h2>
          <p>Only if you turn it on, and only the types you allow. You can take any of them back in Health Connect at any time.</p>
          <ul>
            <li><strong>Sleep, resting heart rate and heart rate variability:</strong> to suggest how ready you are to train. They stay on your phone.</li>
            <li><strong>Steps and nutrition</strong> (daily calories and protein): to inform the same readiness suggestion. They stay on your phone.</li>
            <li><strong>Weight:</strong> your weigh-ins from the last 30 days are added to your body-weight log, which syncs like the rest of your log.</li>
            <li><strong>Exercise (write):</strong> we save your finished workouts to Health Connect, so other apps can see them.</li>
            <li><strong>Nutrition (write):</strong> if you turn on &ldquo;Save meals&rdquo;, we save the meals you log from Claude there too.</li>
          </ul>
          <p>
            If you also turn on &ldquo;Use in Ask&rdquo;, Ask can read daily totals of these (never the individual
            readings) to answer a question about your recovery.
          </p>
        </section>

        <section>
          <h2>AI features</h2>
          <p>
            Ask, coach notes and plan building send the parts of your log a request needs to an AI model, and nothing
            else. By default that&apos;s Incline AI, which runs on Groq, Google Gemini and Cloudflare Workers AI. If you add your own key for another provider,
            requests go to that provider under your account with them. The app lists every request that left your phone:
            when, to whom, and which kinds of data (Settings, AI data use).
          </p>
          <p>
            If you connect Incline to Claude, Claude can read your training and suggest changes to your routines. Nothing
            changes until you approve it, every change is listed in Settings, Connected AI, and you can disconnect at any
            time.
          </p>
          <p>
            You can also tell Claude what you ate. Claude estimates the calories, protein, carbs and fat, and Incline keeps
            the foods, amounts and time with your account so they reach your phone. Claude can read those meals back. Ask
            can&apos;t read them, and food you logged in other apps never leaves your phone this way.
          </p>
        </section>

        <section>
          <h2>Who handles it for us</h2>
          <ul>
            <li><strong>Clerk:</strong> sign-in and your account.</li>
            <li><strong>Supabase:</strong> the database your log syncs to.</li>
            <li><strong>Vercel:</strong> hosts the website and web app, and counts visits.</li>
            <li><strong>Sentry:</strong> crash and error reports.</li>
            <li><strong>Groq, Google Gemini and Cloudflare Workers AI:</strong> run Incline AI&apos;s models.</li>
          </ul>
          <p>Each handles data only to provide that service to us.</p>
        </section>

        <section>
          <h2>Getting your data</h2>
          <p>
            Download it from the app or the web app (<Link href="/export" className={LINK}>Export</Link>) whenever you want:
            your workouts, routines, plans, body log and Friends lists in one file, or every set as a table.
          </p>
        </section>

        <section id="delete" className="scroll-mt-8">
          <h2>Deleting your account</h2>
          <p>
            Email <a href={`mailto:${CONTACT}?subject=Delete%20my%20Incline%20account`} className={LINK}>{CONTACT}</a>{" "}
            from the address you sign in with and ask us to delete your account. We delete your account and your training
            data from our database within 30 days and confirm by email. Data that lives only on your phone goes when you
            uninstall the app. Crash reports are kept for up to 90 days, then deleted.
          </p>
        </section>

        <section>
          <h2>Changes and contact</h2>
          <p>
            If this policy changes, we&apos;ll update the date at the top, and tell you in the app if the change matters.
            Questions: <a href={`mailto:${CONTACT}`} className={LINK}>{CONTACT}</a>.
          </p>
        </section>
      </div>
    </article>
  );
}
