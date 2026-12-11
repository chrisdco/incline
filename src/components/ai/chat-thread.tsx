import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardLift } from '@/hooks/use-keyboard-lift';
import { FlashList } from '@shopify/flash-list';
import { BlurTargetView } from 'expo-blur';
import { Check, ImageIcon, Paperclip } from 'lucide-react-native';
import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';

import { Icon } from '@/components/common/icon';
import { Mascot } from '@/components/common/mascot';
import { askWorkingAct } from '@/contracts/visual/mascot';
import { cn } from '@/lib/cn';
import { Body, Caption, Text } from '@/components/common/text';
import { EdgeBlur, useBlurTarget } from '@/components/ui/edge-blur';
import { useAppAuth } from '@/auth/use-app-auth';
import { useChatRun } from '@/ai/use-chat-run';
import { takeAskImage, type AskImage } from '@/ai/ask-image';
import type { ChatMessageRecord, ChatPart, ContextPart, ImagePart, ProposalPart, SourcePart } from '@/contracts/ai/chat';
import { textOf } from '@/contracts/ai/chat';
import { chatMessagesQuery, chatThreadQuery } from '@/lib/query-keys';
import { Chip } from '@/components/common/chip';
import { helpScreenOf, SCREENS, type ScreenId } from '@/contracts/help/help';
import { aboutOf, answerCardsFor, followUpsFor, readLines, savedFactsFor } from '@/ai/chat-turn';

import {
  parseProgramChange,
  parseProgressionCard,
  parseRoutineChange,
  PROGRAM_CHANGE_ACTION,
  PROGRESSION_REVIEW_ACTION,
  ROUTINE_CHANGE_ACTION,
} from '@/ai/capabilities/propose-tools';
import { progressionHref } from '@/components/progression/stalled-section';
import { Button } from '@/components/ui/button';

import { AiMark } from './ai-mark';
import { AnswerCardView } from './answer-cards';
import { AskComposer } from './ask-composer';
import { SourceChip } from './markers';
import { SuggestionChip } from './suggestion-chip';
import { MemorySavedChip } from './memory-saved-chip';
import { ThinkingShimmer } from './thinking-shimmer';

/** Floating composer height plus its gap; the list pads by this so the last answer clears it. */
const DOCK_H = 64;

/**
 * One Ask thread (AI-CHAT Phase 1). Anatomy, after the assistant-chat
 * convention (ChatGPT / Claude apps): the user's turn is a right-aligned
 * tinted bubble; the answer is plain text on the page, never a bubble, with
 * what it read as source chips underneath; while working, one muted line
 * names the read in progress ("Looking at your records…"). Composer pinned
 * at the bottom; send becomes Stop while answering.
 */

const STARTERS = ["How's my bench going?", 'What are my best lifts?', 'Which muscles am I undertraining?'];

/** Tool name → the working line shown while it runs. */
const WORKING: Record<string, string> = {
  get_exercise_history: 'Looking at that exercise…',
  get_personal_records: 'Looking at your records…',
  get_training_summary: 'Counting your sets per muscle…',
  list_workouts: 'Looking at your recent workouts…',
  get_workout: 'Opening that workout…',
  list_routines: 'Looking at your routines…',
  get_routine: 'Opening that routine…',
  get_profile: 'Checking your profile…',
  search_exercises: 'Searching exercises…',
  propose_routine_change: 'Drafting a change…',
  list_programs: 'Looking at your plans…',
  propose_program_change: 'Drafting a change…',
  get_readiness: 'Checking your sleep and recovery…',
  get_progression_review: 'Checking for stalled lifts…',
  get_help: 'Checking the Incline help…',
  propose_progression_change: 'Weighing a fix…',
  get_memory: 'Checking what you asked me to remember…',
  remember: 'Saving to memory…',
};

type Row =
  | { key: string; kind: 'user'; text: string; about: ContextPart | null; image: ImagePart | null }
  | { key: string; kind: 'assistant'; parts: readonly ChatPart[]; live: boolean };

function rowsFor(
  messages: readonly ChatMessageRecord[],
  pendingUser: string | null,
  pendingAbout: ContextPart | null,
  pendingImage: ImagePart | null,
  live: readonly ChatPart[],
  running: boolean,
): Row[] {
  const rows: Row[] = messages.map((m) =>
    m.role === 'user'
      ? { key: m.id, kind: 'user', text: textOf(m.parts), about: aboutOf(m.parts), image: m.parts.find((p): p is ImagePart => p.type === 'image') ?? null }
      : { key: m.id, kind: 'assistant', parts: m.parts, live: false },
  );
  if (pendingUser !== null && (pendingUser || pendingImage)) rows.push({ key: 'pending-user', kind: 'user', text: pendingUser, about: pendingAbout, image: pendingImage });
  if (running) rows.push({ key: 'live', kind: 'assistant', parts: live, live: true });
  return rows;
}

/**
 * `**bold**` and `- ` bullets, the only markdown models reliably use in short
 * answers. Answers are read, not scanned: Geist at 16 on a 28 line, wider
 * paragraph gaps (ASK-UI.md "Type in chat").
 */
function RichText({ text }: { text: string }) {
  const lines = text.trim().split('\n');
  return (
    <View className="gap-2.5">
      {lines.map((line, i) => {
        const bullet = /^\s*[-*•]\s+/.test(line);
        const body = line.replace(/^\s*[-*•]\s+/, '').replace(/^#+\s*/, '');
        if (!body.trim()) return null;
        const segs = body.split('**');
        const inline: ReactNode = segs.map((s, j) =>
          j % 2 === 1 ? (
            <Text key={j} className="font-semibold text-foreground">
              {s}
            </Text>
          ) : (
            s
          ),
        );
        return bullet ? (
          <View key={i} className="flex-row gap-2 pl-1">
            <Body className="leading-7 text-muted-foreground">•</Body>
            <Body className="flex-1 leading-7 text-foreground">{inline}</Body>
          </View>
        ) : (
          <Body key={i} className="leading-7 text-foreground">
            {inline}
          </Body>
        );
      })}
    </View>
  );
}

/**
 * A change the model suggested (propose tool). Nothing has been written:
 * Review opens the routine, where its own Ask builds the exact edit for the
 * user to apply (and undo).
 */
function SuggestedChange({ part }: { part: ProposalPart }) {
  const router = useRouter();
  if (part.action === PROGRESSION_REVIEW_ACTION) {
    const fix = parseProgressionCard(part.payload);
    if (!fix) return null;
    return (
      <View className="gap-2 rounded-2xl border border-hairline bg-surface1 px-4 py-3" accessible={false}>
        <View className="flex-row items-center gap-1.5">
          <Icon icon={AiMark} size={12} color="primary" />
          <Caption numberOfLines={1}>Suggested fix · {fix.exerciseName}</Caption>
        </View>
        <Body className="text-foreground">{fix.change}</Body>
        <Caption>{fix.verdict === 'matches' ? "Same as Incline's own fix." : "Differs from Incline's fix; you'll see both."}</Caption>
        <Button
          size="sm"
          variant="outline"
          accessibilityHint="Opens the plateau screen to compare and apply"
          onPress={() => router.push(progressionHref(fix.exerciseKey))}>
          Review fix
        </Button>
      </View>
    );
  }
  if (part.action === PROGRAM_CHANGE_ACTION) {
    const plan = parseProgramChange(part.payload);
    if (!plan) return null;
    return (
      <View className="gap-2 rounded-2xl border border-hairline bg-surface1 px-4 py-3" accessible={false}>
        <View className="flex-row items-center gap-1.5">
          <Icon icon={AiMark} size={12} color="primary" />
          <Caption numberOfLines={1}>Suggested change · {plan.programName}</Caption>
        </View>
        <Body className="text-foreground">{plan.change}</Body>
        <Button
          size="sm"
          variant="outline"
          accessibilityHint="Opens the plan to review the exact edit before anything changes"
          onPress={() => router.push(`/program/${plan.programId}?ask=${encodeURIComponent(plan.change)}`)}>
          Review change
        </Button>
      </View>
    );
  }
  const change = part.action === ROUTINE_CHANGE_ACTION ? parseRoutineChange(part.payload) : null;
  if (!change) return null;
  return (
    <View className="gap-2 rounded-2xl border border-hairline bg-surface1 px-4 py-3" accessible={false}>
      <View className="flex-row items-center gap-1.5">
        <Icon icon={AiMark} size={12} color="primary" />
        <Caption numberOfLines={1}>Suggested change · {change.routineName}</Caption>
      </View>
      <Body className="text-foreground">{change.change}</Body>
      <Button
        size="sm"
        variant="outline"
        accessibilityHint="Opens the routine to review the exact edit before anything changes"
        onPress={() => router.push(`/template/${change.templateId}?ask=${encodeURIComponent(change.change)}`)}>
        Review change
      </Button>
    </View>
  );
}

/** Limit reached: say when it resets and open the limits screen, never a dead end. */
function QuotaNotice({ text }: { text: string }) {
  const router = useRouter();
  return (
    <View className="gap-2 rounded-2xl bg-muted/60 p-3" accessibilityRole="alert">
      <Body className="text-foreground">{text}</Body>
      <Button size="sm" variant="outline" className="self-start" onPress={() => router.push('/(app)/ai-limit?meter=chat' as Href)}>
        See limits
      </Button>
    </View>
  );
}

function AssistantRow({ parts, live, onFollowUp }: { parts: readonly ChatPart[]; live: boolean; onFollowUp?: (q: string) => void }) {
  const text = textOf(parts);
  const sources = parts.filter((p): p is SourcePart => p.type === 'source');
  const notices = parts.filter((p) => p.type === 'notice');
  const opens = [...new Set(parts.flatMap((p) => (p.type === 'tool_result' && !p.isError ? [helpScreenOf(p.name, p.result)] : [])))].filter(
    (s): s is ScreenId => s !== null,
  );
  const done = new Set(parts.flatMap((p) => (p.type === 'tool_result' ? [p.callId] : [])));
  const working = parts.filter((p) => p.type === 'tool_call' && !done.has(p.id)).map((p) => (p as { name: string }).name);
  const workingLine = live ? (working.length ? (WORKING[working[0]!] ?? 'Reading your data…') : text ? null : 'Thinking…') : null;

  return (
    <View className="gap-2.5 py-2">
      {live
        ? null
        : readLines(parts).map((l) => (
            <View key={l} className="flex-row items-center gap-1.5">
              <Icon icon={Check} size={13} color="muted-foreground" />
              <Caption>{l}</Caption>
            </View>
          ))}
      {text ? <RichText text={text} /> : null}
      {live ? null : answerCardsFor(parts).map((c) => <AnswerCardView key={c.kind === 'trend' ? `trend:${c.exercise}` : c.kind} card={c} />)}
      {live ? null : parts.filter((p): p is ProposalPart => p.type === 'proposal').map((p) => <SuggestedChange key={p.proposalId} part={p} />)}
      {live ? null : savedFactsFor(parts).map((f) => <MemorySavedChip key={f.id} id={f.id} text={f.text} />)}
      {live ? null : opens.slice(0, 2).map((s) => <OpenScreenButton key={s} screen={s} />)}
      {workingLine ? (
        <View className="flex-row items-center gap-2">
          {/* Magnifier while it searches, pencil while it drafts a change (same as web Ask). */}
          <Mascot mood={askWorkingAct(working[0]) ? 'idle' : 'think'} act={askWorkingAct(working[0]) ?? undefined} size={18} />
          <ThinkingShimmer label={workingLine} />
        </View>
      ) : null}
      {notices.map((n, i) =>
        n.type !== 'notice' ? null : n.code === 'quota' ? (
          <QuotaNotice key={i} text={n.text} />
        ) : (
          <View key={i} className="flex-row items-start gap-2">
            {n.level === 'error' ? <Mascot mood="concerned" size={18} /> : null}
            <Caption className={cn('flex-1', n.level === 'error' ? 'text-destructive' : undefined)}>{n.text}</Caption>
          </View>
        ),
      )}
      {sources.length ? (
        <View className="flex-row flex-wrap gap-1.5" accessibilityLabel={`Based on ${sources.map((s) => s.label).join(', ')}`}>
          {sources.map((s) => (
            <SourceChip key={s.label} label={s.label} />
          ))}
        </View>
      ) : null}
      {onFollowUp ? (
        <View className="flex-row flex-wrap gap-2 pt-1">
          {followUpsFor(parts).map((q) => (
            <SuggestionChip key={q} label={q} onPress={() => onFollowUp(q)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** "Open Settings" under a help answer: a registered screen only, never a model-made route. */
function OpenScreenButton({ screen }: { screen: ScreenId }) {
  const router = useRouter();
  const s = SCREENS[screen];
  return (
    <Button variant="tonal" size="sm" className="self-start" onPress={() => router.push(s.href as Href)}>
      {`Open ${s.name}`}
    </Button>
  );
}

/** The photo sent with a question. The file lives in the phone's cache; once it's gone, a plain tile says so. */
function PhotoTile({ image }: { image: ImagePart }) {
  const [failed, setFailed] = useState(!image.uri);
  const w = 180;
  const h = Math.round(Math.min(240, Math.max(100, (w * image.height) / Math.max(1, image.width))));
  if (failed) {
    return (
      <View className="flex-row items-center gap-1.5 rounded-xl border border-hairline bg-surface1 px-3 py-2" accessibilityLabel="Photo, no longer on this phone">
        <Icon icon={ImageIcon} size={14} color="muted-foreground" />
        <Caption>Photo</Caption>
      </View>
    );
  }
  return (
    <View className="overflow-hidden rounded-2xl border border-hairline">
      <Image source={{ uri: image.uri }} style={{ width: w, height: h }} contentFit="cover" onError={() => setFailed(true)} accessibilityLabel="Your photo" />
    </View>
  );
}

function UserRow({ text, about, image }: { text: string; about: ContextPart | null; image: ImagePart | null }) {
  return (
    <View className="items-end gap-1.5 py-2">
      {image ? <PhotoTile image={image} /> : null}
      {about ? (
        <View className="max-w-[85%] flex-row items-center gap-1.5 rounded-full border border-hairline bg-surface1 px-3 py-1" accessibilityLabel={`About ${about.label}`}>
          <Icon icon={Paperclip} size={12} color="muted-foreground" />
          <Caption numberOfLines={1}>{about.label}</Caption>
        </View>
      ) : null}
      {text ? (
        <View className="max-w-[85%] rounded-2xl rounded-br-md bg-primary/10 px-4 py-2.5">
          <Body className="text-foreground">{text}</Body>
        </View>
      ) : null}
    </View>
  );
}

export function ChatThread({ threadUuid, initialQuestion, initialAbout = null }: { threadUuid: string; initialQuestion?: string; initialAbout?: ContextPart | null }) {
  const { userId, getToken } = useAppAuth();
  const { data: messages = [] } = useQuery(chatMessagesQuery(threadUuid));
  const { data: thread } = useQuery(chatThreadQuery(threadUuid));
  // Chosen before the first message; after that the saved thread decides.
  const [tempChoice, setTempChoice] = useState(false);
  const memoryOff = thread ? thread.memoryOff : tempChoice;
  // The screen's SafeAreaView already keeps us above the bottom inset.
  const lift = useKeyboardLift(useSafeAreaInsets().bottom);
  const run = useChatRun({ threadUuid, messages, getToken, userId, memoryOff });
  const [draft, setDraft] = useState('');
  const asked = useRef(false);
  const target = useBlurTarget();
  const { send } = run;

  const [image, setImage] = useState<AskImage | null>(null);

  // A starter from the Ask screen (or "Ask about this", with its attachment, or a photo) is sent once, on open.
  const opening = useRef(initialAbout);
  useEffect(() => {
    if (asked.current) return;
    const photo = takeAskImage(threadUuid);
    if (!initialQuestion && !photo) return;
    asked.current = true;
    send(initialQuestion ?? '', opening.current, photo);
  }, [initialQuestion, send, threadUuid]);

  const pendingImagePart = useMemo<ImagePart | null>(
    () => (run.pendingImage ? { type: 'image', width: run.pendingImage.width, height: run.pendingImage.height, uri: run.pendingImage.uri } : null),
    [run.pendingImage],
  );
  const rows = useMemo(
    () => rowsFor(messages, run.pendingUser, run.pendingAbout, pendingImagePart, run.parts, run.running),
    [messages, run.pendingUser, run.pendingAbout, pendingImagePart, run.parts, run.running],
  );
  const empty = rows.length === 0;

  const submit = (text: string) => {
    if ((!text.trim() && !image) || run.running) return;
    setDraft('');
    setImage(null);
    run.send(text, null, image);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}
      onLayout={lift.onLayout}
      className="flex-1">
      <BlurTargetView ref={target} style={{ flex: 1 }}>
      {empty ? (
        <View className="flex-1 justify-end gap-3 px-4" style={{ paddingBottom: DOCK_H + 16 }}>
          {/* Tilt is Ask's avatar: here while the chat is empty, then on the "working" line. */}
          <View className="flex-row items-center gap-3 px-1">
            <Mascot mood="idle" size={28} tappable />
            <Caption className="flex-1">Ask about your training. Answers come from your logged workouts, and nothing changes in the app.</Caption>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {STARTERS.map((s) => (
              <SuggestionChip key={s} label={s} onPress={() => submit(s)} />
            ))}
          </View>
          <View className="flex-row items-center gap-2">
            <Chip label="Temporary chat" size="sm" selected={tempChoice} onPress={() => setTempChoice((v) => !v)} />
            {tempChoice ? <Caption className="flex-1">Doesn&apos;t use or save memory.</Caption> : null}
          </View>
        </View>
      ) : (
        <FlashList
          data={rows}
          keyExtractor={(r) => r.key}
          getItemType={(r) => r.kind}
          renderItem={({ item, index }) =>
            item.kind === 'user' ? (
              <UserRow text={item.text} about={item.about} image={item.image} />
            ) : (
              <AssistantRow parts={item.parts} live={item.live} onFollowUp={index === rows.length - 1 && !run.running ? submit : undefined} />
            )
          }
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: DOCK_H + 24 }}
          maintainVisibleContentPosition={{ startRenderingFromBottom: true, autoscrollToBottomThreshold: 0.2 }}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
        />
      )}
      </BlurTargetView>
      <EdgeBlur edge="bottom" height={DOCK_H + 28} target={target} />
      <Animated.View className="absolute bottom-2 left-0 right-0 px-3" style={lift.style}>
        <AskComposer
          floating
          value={draft}
          onChangeText={setDraft}
          onSend={submit}
          running={run.running}
          onStop={run.stop}
          placeholder={empty ? 'Ask about your training' : memoryOff ? 'Follow-up · temporary chat' : 'Ask a follow-up'}
          image={image}
          onImage={setImage}
        />
      </Animated.View>
    </KeyboardAvoidingView>
  );
}
