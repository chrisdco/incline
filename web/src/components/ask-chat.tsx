"use client";

import { useAuth } from "@/lib/client-auth";
import { ArrowUp, ImagePlus, Square, SquarePen, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { AskMark, BrandAmbient } from "@/components/brand-ambient";
import { Mascot, MascotPeek } from "@/components/mascot";
import { askWorkingAct, type MascotPref } from "../../../src/contracts/visual/mascot";
import { cn } from "@/lib/cn";
import { askErrorText, askModel, askTools, readConsent, writeConsent } from "@/lib/ask-client";
import type { SceneKind } from "../../../src/contracts/ai/ask-brief";
import type { ModelMessage } from "../../../src/contracts/ai/chat";
import { ASK_IMAGE_EDGE, ASK_IMAGE_QUALITY, fitImage, PHOTO_EARLIER, userContent } from "../../../src/contracts/ai/images";
import { INCLINE_AI_PROCESSORS_TEXT, INCLINE_AI_ROUTER } from "../../../src/contracts/ai/consent";
import { buildChatSystem, HISTORY_MESSAGES, sourceLabel } from "../../../src/contracts/ai/prompt";
import { runChatTurn } from "../../../src/contracts/ai/runtime/loop";
import { helpScreenOf, SCREENS, type HelpScreen } from "../../../src/contracts/help/help";

type Status = "streaming" | "done" | "error" | "stopped";
interface Msg {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** A photo sent with the question. The pixels live only in this tab (an object URL); after a reload it shows as "Photo". */
  photo?: { url: string | null; width: number; height: number };
  sources?: string[];
  /** A help answer's screen on the web app (get_help), shown as an Open link. */
  open?: { label: string; href: string };
  /** Tool currently being read, for the live "Looking at…" line. */
  reading?: string | null;
  /** The tool behind `reading`, so Tilt can pick its act (askWorkingAct). */
  tool?: string | null;
  status?: Status;
  error?: string;
  /** The person's own daily allowance ran out: offer the limits page, not a retry. */
  quota?: boolean;
}

export interface AskContext {
  unit: "kg" | "lb";
  goal: string | null;
  experience: string | null;
  firstName: string | null;
  /** Insight cards from the Ask brief first (with their number), then plain questions. */
  starters: { question: string; metric?: string }[];
  /** The brief's headline (src/contracts/ai/ask-brief), or null under MIN_SESSIONS. */
  headline: string | null;
  scene: SceneKind;
  /** weekKey() on the server, so the dither field matches after hydration. */
  week: string;
  /** The person's character look (src/contracts/visual/mascot). */
  mascot: MascotPref;
}

const THREAD_KEY = "incline.ask.thread.v1";

function loadThread(): Msg[] {
  try {
    const raw = sessionStorage.getItem(THREAD_KEY);
    const parsed = raw ? (JSON.parse(raw) as Msg[]) : [];
    // A reload mid-answer leaves a half answer: keep it, marked as stopped.
    return Array.isArray(parsed)
      ? parsed.map((m) => ({ ...m, ...(m.photo ? { photo: { ...m.photo, url: null } } : {}), ...(m.status === "streaming" ? { status: "stopped" as const, reading: null } : {}) }))
      : [];
  } catch {
    return [];
  }
}

function saveThread(msgs: Msg[]) {
  try {
    if (msgs.length) sessionStorage.setItem(THREAD_KEY, JSON.stringify(msgs.slice(-40)));
    else sessionStorage.removeItem(THREAD_KEY);
  } catch {
    // storage full or blocked: the thread lives for this page only
  }
}

interface Attached {
  url: string;
  dataUrl: string;
  width: number;
  height: number;
}

/** Downscales a picked image to the same size and quality as the app (images.ts), as a JPEG data URL. Drops EXIF. */
async function readPhoto(file: File): Promise<Attached | null> {
  if (!file.type.startsWith("image/")) return null;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitImage(bitmap.width, bitmap.height, ASK_IMAGE_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const dataUrl = canvas.toDataURL("image/jpeg", ASK_IMAGE_QUALITY);
    const blob = await (await fetch(dataUrl)).blob();
    return { url: URL.createObjectURL(blob), dataUrl, width, height };
  } catch {
    return null;
  }
}

function PhotoTile({ photo }: { photo: NonNullable<Msg["photo"]> }) {
  if (!photo.url) return <span className="ml-auto block w-fit rounded-xl border border-hairline px-3 py-1.5 text-xs text-zinc-500">Photo</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a local object URL, nothing for next/image to optimise
    <img src={photo.url} alt="Your photo" width={photo.width} height={photo.height} className="ml-auto block h-auto max-h-60 w-44 rounded-2xl border border-hairline object-cover" />
  );
}

const TOOL_VERB: Record<string, string> = {
  get_help: "Checking the Incline help",
  get_exercise_history: "Reading the lift's history",
  get_personal_records: "Checking your records",
  get_training_summary: "Counting sets per muscle",
  list_workouts: "Looking through recent workouts",
  get_workout: "Opening a workout",
  list_routines: "Looking at your routines",
  get_routine: "Opening a routine",
  get_profile: "Reading your profile",
  search_exercises: "Searching exercises",
  get_progression_review: "Checking stalled lifts",
};

/**
 * `**bold**` and `- ` bullets, the only markdown models reliably use in short
 * answers; same rules as the app's RichText (src/components/ai/chat-thread.tsx).
 */
function RichText({ text }: { text: string }) {
  const lines = text.trim().split("\n");
  return (
    <div className="flex flex-col gap-2 text-[15px] leading-relaxed">
      {lines.map((line, i) => {
        const bullet = /^\s*[-*•]\s+/.test(line);
        const body = line.replace(/^\s*[-*•]\s+/, "").replace(/^#+\s*/, "").replace(/\s+$/, "");
        if (!body.trim()) return null;
        const inline = body.split("**").map((seg, j) => (j % 2 === 1 ? <strong key={j} className="font-semibold">{seg}</strong> : seg));
        return bullet ? (
          <p key={i} className="flex gap-2 pl-1">
            <span className="text-zinc-500" aria-hidden="true">•</span>
            <span className="min-w-0 flex-1">{inline}</span>
          </p>
        ) : (
          <p key={i}>{inline}</p>
        );
      })}
    </div>
  );
}

const localIsoDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Ask (web). Claude's calm, Zomato's structure (docs/design/ASK-UI.md): a
 * headline and a few starter questions while idle, the composer pinned at
 * the bottom, answers with what they looked at. Reads only; the thread lives
 * in this tab (sessionStorage), like a draft.
 */
export function AskChat({ context }: { context: AskContext }) {
  const { getToken } = useAuth();
  const [consent, setConsent] = useState<boolean | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState<Attached | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = msgs.some((m) => m.status === "streaming");

  // Browser-only state (consent, the tab's thread) is read after mount.
  useEffect(() => {
    const t = setTimeout(() => {
      setConsent(readConsent());
      setMsgs(loadThread());
    }, 0);
    return () => clearTimeout(t);
  }, []);
  // Focus the composer on desktop only; on phones it would pop the keyboard over the starters.
  useEffect(() => {
    if (consent && window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, [consent]);
  useEffect(() => {
    if (consent !== null) saveThread(msgs);
  }, [msgs, consent]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const patch = useCallback((id: string, fn: (m: Msg) => Msg) => setMsgs((ms) => ms.map((m) => (m.id === id ? fn(m) : m))), []);

  const send = useCallback(
    async (question: string, image: Attached | null = null) => {
      const q = question.trim();
      if ((!q && !image) || busy) return;
      const history: ModelMessage[] = msgs
        .filter((m) => (m.text.trim() || m.photo) && m.status !== "error")
        .map((m): ModelMessage => (m.role === "user" ? { role: "user", content: m.photo ? `${m.text}${PHOTO_EARLIER}` : m.text } : { role: "assistant", content: m.text }))
        .slice(-HISTORY_MESSAGES);
      const answerId = crypto.randomUUID();
      setPhoto(null);
      setMsgs((ms) => [
        ...ms,
        { id: crypto.randomUUID(), role: "user", text: q, ...(image ? { photo: { url: image.url, width: image.width, height: image.height } } : {}) },
        { id: answerId, role: "assistant", text: "", sources: [], reading: null, status: "streaming" },
      ]);
      setDraft("");

      const controller = new AbortController();
      abortRef.current = controller;
      const token = () => getToken();
      const sources = new Set<string>();
      try {
        for await (const ev of runChatTurn({
          runId: answerId,
          model: askModel(token),
          system: buildChatSystem({
            today: localIsoDate(),
            unit: context.unit,
            goal: context.goal,
            experience: context.experience,
            surface: "web",
            canPropose: false,
            canRemember: false,
          }),
          history,
          user: userContent(q, image ? [image.dataUrl] : []),
          tools: askTools(token),
          signal: controller.signal,
        })) {
          switch (ev.type) {
            case "text_delta":
              patch(answerId, (m) => ({ ...m, text: m.text + ev.delta, reading: null }));
              break;
            case "tool_call_start":
              patch(answerId, (m) => ({ ...m, reading: TOOL_VERB[ev.name] ?? "Reading your data", tool: ev.name }));
              break;
            case "tool_result":
              if (!ev.isError) sources.add(sourceLabel(ev.name, ev.result));
              {
                const id = ev.isError ? null : helpScreenOf(ev.name, ev.result);
                const screen: HelpScreen | null = id ? SCREENS[id] : null;
                const open = screen?.web ? { label: `Open ${screen.name}`, href: screen.web } : undefined;
                patch(answerId, (m) => ({ ...m, sources: [...sources], ...(open && !m.open ? { open } : {}) }));
              }
              break;
            case "part": {
              const part = ev.part;
              if (part.type === "notice") patch(answerId, (m) => ({ ...m, text: m.text ? `${m.text}\n\n${part.text}` : part.text }));
              break;
            }
            case "error":
              patch(answerId, (m) => ({ ...m, reading: null, status: ev.code === "cancelled" ? "stopped" : "error", error: ev.code === "cancelled" ? undefined : askErrorText(ev.code, ev.message), quota: ev.code === "quota" }));
              break;
            case "run_end":
              patch(answerId, (m) => ({ ...m, reading: null, status: m.status === "streaming" ? (ev.finish === "cancelled" ? "stopped" : "done") : m.status }));
              break;
            default:
              break;
          }
        }
      } catch {
        patch(answerId, (m) => ({ ...m, reading: null, status: "error", error: askErrorText("error") }));
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        inputRef.current?.focus();
      }
    },
    [busy, msgs, getToken, context, patch],
  );

  const retry = (answerId: string) => {
    const i = msgs.findIndex((m) => m.id === answerId);
    const asked = msgs[i - 1]?.role === "user" ? msgs[i - 1] : null;
    const question = asked?.text ?? "";
    // A photo can't be resent after it left the composer: retry asks in words only.
    if (!question) return;
    setMsgs((ms) => ms.filter((_, j) => j !== i && j !== i - 1));
    void send(question);
  };

  if (consent === null) return <div className="min-h-[50vh]" aria-busy="true" />;

  if (!consent) {
    return (
      <section aria-labelledby="ask-consent" className="mx-auto flex max-w-xl flex-col gap-4 py-6">
        <h2 id="ask-consent" className="text-xl font-bold tracking-tight">
          Allow AI to use your data
        </h2>
        <p className="text-sm text-zinc-500">
          Ask sends some of your training data to an outside AI provider to write an answer. Nothing is sent until you allow it, and you can turn it off
          here at any time.
        </p>
        <ul className="flex flex-col gap-2 rounded-2xl border border-hairline bg-surface-1 p-4 text-sm">
          <li>Only what an answer needs: summaries and the workouts, routines, records and exercise names it looks at.</li>
          <li>Never your email, account details, photos or passwords.</li>
          <li>Free AI tiers may keep requests to improve their models.</li>
          <li className="text-zinc-500">
            Processed by {INCLINE_AI_PROCESSORS_TEXT}, routed through {INCLINE_AI_ROUTER}.
          </li>
        </ul>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              writeConsent(true);
              setConsent(true);
            }}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white outline-none hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 dark:bg-teal-400 dark:text-zinc-950 dark:hover:bg-teal-300"
          >
            Allow Incline AI
          </button>
          <Link href="/" className="rounded-lg px-4 py-2 text-sm text-zinc-500 hover:text-foreground">
            Not now
          </Link>
        </div>
      </section>
    );
  }

  const idle = msgs.length === 0;

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
      {/* The app's Ask ambient: full while idle, a thin band in a thread. Fills the layout's content column. */}
      <BrandAmbient scene={context.scene} week={context.week} band={!idle} />
      <div className="relative mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Ask</h1>
        <div className="flex items-center gap-1">
          {!idle ? (
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setMsgs([]);
                inputRef.current?.focus();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-zinc-500 outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <SquarePen size={15} aria-hidden="true" /> New chat
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              writeConsent(false);
              setConsent(false);
            }}
            className="rounded-lg px-2.5 py-1.5 text-xs text-zinc-500 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            Turn off
          </button>
        </div>
      </div>

      {idle ? (
        <div className="relative flex flex-1 flex-col justify-end gap-6 pb-6">
          <div>
            <AskMark />
            <p className="mt-4 text-sm text-zinc-500">{context.firstName ? `Hi ${context.firstName}.` : "Hi."} Answers use your logged data.</p>
            <p className="mt-1 text-2xl font-bold tracking-tight text-balance">{context.headline ?? "What do you want to know about your training?"}</p>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2" aria-label="Suggested questions">
            {context.starters.map((s) => (
              <li key={s.question}>
                <button
                  type="button"
                  onClick={() => void send(s.question)}
                  className="w-full rounded-2xl border border-hairline bg-surface-1 px-4 py-3 text-left text-sm outline-none hover:border-zinc-300 focus-visible:ring-2 focus-visible:ring-teal-600 dark:hover:border-zinc-700"
                >
                  {s.metric ? <span className="mb-0.5 block text-base font-semibold tabular-nums">{s.metric}</span> : null}
                  {s.question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ol className="flex flex-1 flex-col gap-5 pb-6" aria-live="polite" aria-relevant="additions text">
          {msgs.map((m) =>
            m.role === "user" ? (
              <li key={m.id} className="ml-auto flex max-w-[85%] flex-col items-end gap-1.5">
                {m.photo ? <PhotoTile photo={m.photo} /> : null}
                {m.text ? <p className="rounded-2xl bg-surface-2 px-4 py-2.5 text-sm whitespace-pre-wrap">{m.text}</p> : null}
              </li>
            ) : (
              <li key={m.id} className="max-w-prose">
                {m.text ? <RichText text={m.text} /> : null}
                {m.status === "streaming" && !m.text ? (
                  <p className="flex items-center gap-2 text-sm text-zinc-500">
                    <Mascot
                      look={context.mascot}
                      mood={m.reading && askWorkingAct(m.tool) ? "idle" : "think"}
                      act={(m.reading && askWorkingAct(m.tool)) || undefined}
                      size={18}
                    />
                    <span className="animate-pulse motion-reduce:animate-none">{m.reading ?? "Thinking"}…</span>
                  </p>
                ) : null}
                {m.status === "streaming" && m.text && m.reading ? <p className="mt-1 text-xs text-zinc-500">{m.reading}…</p> : null}
                {m.error ? (
                  <p role="alert" className="mt-1 flex flex-wrap items-center gap-2 text-sm text-rose-700 dark:text-rose-300">
                    <Mascot look={context.mascot} mood="concerned" size={18} />
                    {m.error}
                    {m.quota ? (
                      <Link href="/ai-limits?meter=chat" className="font-semibold underline underline-offset-2">
                        See limits
                      </Link>
                    ) : (
                      <button type="button" onClick={() => retry(m.id)} className="font-semibold underline underline-offset-2">
                        Try again
                      </button>
                    )}
                  </p>
                ) : null}
                {m.status === "stopped" ? <p className="mt-1 text-xs text-zinc-500">Stopped.</p> : null}
                {m.open && m.status !== "streaming" ? (
                  <Link href={m.open.href} className="mt-2 inline-flex rounded-full border border-hairline px-3 py-1 text-xs font-semibold hover:bg-surface-2">
                    {m.open.label}
                  </Link>
                ) : null}
                {m.sources && m.sources.length > 0 && m.status !== "streaming" ? (
                  <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                    <span>Looked at</span>
                    {m.sources.map((s) => (
                      <span key={s} className="rounded-full border border-hairline px-2 py-0.5">
                        {s}
                      </span>
                    ))}
                  </p>
                ) : null}
              </li>
            ),
          )}
          <div ref={endRef} />
        </ol>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft, photo);
        }}
        className="sticky bottom-3 z-10"
      >
        {photo ? (
          <div className="mb-2 flex items-start gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
            <img src={photo.url} alt="Photo to send" className="h-16 w-16 rounded-xl border border-hairline object-cover" />
            <button
              type="button"
              onClick={() => setPhoto(null)}
              aria-label="Remove photo"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-zinc-500 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ) : null}
        {photoError ? (
          <p role="alert" className="mb-2 text-xs text-rose-700 dark:text-rose-300">
            {photoError}
          </p>
        ) : null}
        <div className="relative flex items-end gap-2 rounded-3xl border border-hairline bg-surface-1 p-2 pl-4 shadow-sm focus-within:border-teal-600">
          {/* Only on the start page: in a conversation Tilt sits beside the answer (one face per screen). */}
          {idle && !photo && !photoError ? <MascotPeek typing={draft.length > 0} /> : null}
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const read = await readPhoto(file);
              setPhotoError(read ? null : "Couldn't open that photo. Try a JPEG or PNG.");
              if (read) setPhoto(read);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            aria-label="Add a photo"
            className="-ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50"
          >
            <ImagePlus size={18} aria-hidden="true" />
          </button>
          <label htmlFor="ask-input" className="sr-only">
            Ask about your training
          </label>
          <textarea
            id="ask-input"
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(draft, photo);
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder="Ask about your training…"
            className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-1.5 text-sm outline-none [field-sizing:content] placeholder:text-zinc-500"
          />
          {busy ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              aria-label="Stop answering"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <Square size={14} fill="currentColor" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim() && !photo}
              aria-label="Send"
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-teal-600",
                draft.trim() || photo ? "bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-400 dark:text-zinc-950 dark:hover:bg-teal-300" : "bg-surface-2 text-zinc-500",
              )}
            >
              <ArrowUp size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <p className="mt-1.5 text-center text-xs text-zinc-500">Ask reads your data and can be wrong. It can&apos;t change anything.</p>
      </form>
    </div>
  );
}
