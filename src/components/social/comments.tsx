import { useState } from 'react';
import { Alert, Share, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Clock, Heart, MessageCircle, MoreHorizontal, TriangleAlert } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { InitialsAvatar } from '@/components/common/initials-avatar';
import { Body, Caption, Text } from '@/components/common/text';
import { ListRow } from '@/components/layout';
import { Sheet } from '@/components/ui/sheet';
import { Tappable } from '@/components/ui/tappable';
import { useToast } from '@/components/ui/toast';
import { COMMENT_REFUSAL, commentsLabel, type Comment, type WaitingComment } from '@/contracts/social/comments';
import { likesLabel } from '@/contracts/social/feed';
import { relativeTime } from '@/db/calc';
import { useProfile } from '@/hooks/use-data';
import { cn } from '@/lib/cn';
import { useMyPhotos } from '@/lib/profile-media';
import { useCommentActions } from '@/lib/comments';
import { useLike } from '@/lib/likes';
import { useSocialActions } from '@/lib/social';

import { NOTHING_CHANGED } from './follow-button';
import { PersonAvatar } from './person-avatar';
import { ReportDialog } from './report-dialog';

/** Beside the heart: how many, and the way in. */
export function CommentButton({ workout, count, of, label = false }: { workout: string; count: number; of: string; label?: boolean }) {
  const router = useRouter();
  return (
    <Tappable
      onPress={(e) => {
        e.stopPropagation?.();
        router.push(`/(app)/comments/${workout}` as Href);
      }}
      pressedOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={count ? `${commentsLabel(count)} on ${of}` : `Comment on ${of}`}
      className="h-11 min-w-11 flex-row items-center gap-1.5 self-start px-2.5">
      <Icon icon={MessageCircle} size={label ? 16 : 20} color="muted-foreground" />
      {label ? (
        <Text className="text-sm font-medium tabular-nums text-muted-foreground">{count ? commentsLabel(count) : 'Comments'}</Text>
      ) : count ? (
        <Text className="text-sm font-medium tabular-nums text-muted-foreground">{count}</Text>
      ) : null}
    </Tappable>
  );
}

const LINE = 'flex-row gap-3 py-2';
const INDENT = 'pl-11';

export function CommentLine({ comment, reply, onReply, onMore }: { comment: Comment; reply: boolean; onReply: () => void; onMore: () => void }) {
  const router = useRouter();
  const { liked, likes, toggle } = useLike('comment', comment);
  const name = comment.mine ? 'You' : comment.name;
  const profile = comment.mine ? undefined : () => router.push(`/(app)/people/${comment.handle}` as Href);
  return (
    <View className={cn(LINE, reply && INDENT)}>
      <Tappable onPress={profile} disabled={!profile} pressedOpacity={0.6} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${name}. Open profile`} className="self-start">
        {comment.mine ? <MyAvatar size={reply ? 28 : 32} /> : <PersonAvatar name={comment.name} photo={comment.photo} size={reply ? 28 : 32} />}
      </Tappable>
      <View className="min-w-0 flex-1">
        <Text className="text-xs text-muted-foreground" numberOfLines={1}>
          <Text className="text-xs font-semibold text-foreground">{name}</Text>
          {`  ${relativeTime(comment.at)}`}
        </Text>
        <Body className="mt-0.5 text-sm text-foreground" selectable>
          {comment.text}
        </Body>
        <View className="-ml-2 flex-row items-center">
          <Tappable onPress={onReply} pressedOpacity={0.6} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Reply to ${name}`} className="h-9 justify-center px-2">
            <Text className="text-xs font-medium text-muted-foreground">Reply</Text>
          </Tappable>
          <Tappable onPress={onMore} pressedOpacity={0.6} hitSlop={4} accessibilityRole="button" accessibilityLabel={`More for this comment by ${name}`} className="h-9 w-10 items-center justify-center">
            <Icon icon={MoreHorizontal} size={16} color="muted-foreground" />
          </Tappable>
        </View>
      </View>
      {comment.mine ? (
        likes ? <Heartbeat likes={likes} liked={false} label={likesLabel(likes)} /> : null
      ) : (
        <Tappable
          onPress={toggle}
          pressedOpacity={0.6}
          accessibilityRole="button"
          accessibilityState={{ selected: liked }}
          accessibilityLabel={`${liked ? 'Liked' : 'Like'} comment by ${name}${likes ? `, ${likesLabel(likes)}` : ''}`}
          className="-mr-2.5 min-h-11 w-11 items-center self-start pt-1">
          <Heartbeat likes={likes} liked={liked} />
        </Tappable>
      )}
    </View>
  );
}

/** From the phone's own profile, so it looks the same before and after sending. */
function MyAvatar({ size }: { size: number }) {
  const me = useProfile().data;
  return <InitialsAvatar name={me?.name || 'You'} photo={useMyPhotos(me).avatar} size={size} />;
}

/** Heart over number, so the text beside it keeps its width. */
function Heartbeat({ likes, liked, label }: { likes: number; liked: boolean; label?: string }) {
  return (
    <View className="items-center gap-0.5" accessible={label != null} accessibilityLabel={label}>
      <Icon icon={Heart} size={16} color={liked ? 'primary' : 'muted-foreground'} filled={liked} />
      <Text className={cn('text-xs tabular-nums', liked ? 'text-primary-text' : 'text-muted-foreground')}>{likes || ' '}</Text>
    </View>
  );
}

/** Mine, not on the server yet: on its way, or refused with a way to keep the words. */
export function WaitingLine({ comment, reply }: { comment: WaitingComment; reply: boolean }) {
  const { retry, forget } = useCommentActions(comment.workout);
  return (
    <View className={cn(LINE, reply && INDENT)}>
      <MyAvatar size={reply ? 28 : 32} />
      <View className="min-w-0 flex-1">
        <Text className="text-xs font-semibold text-foreground">You</Text>
        <Body className="mt-0.5 text-sm text-foreground" selectable>
          {comment.text}
        </Body>
        <View className="mt-1 flex-row items-start gap-1.5">
          <View className="pt-0.5">
            <Icon icon={comment.refused ? TriangleAlert : Clock} size={12} color="muted-foreground" />
          </View>
          <Caption className="min-w-0 flex-1 text-xs">{comment.refused ? COMMENT_REFUSAL[comment.refused] : 'Waiting to send'}</Caption>
        </View>
        {comment.refused ? (
          <View className="-ml-2 flex-row">
            <Small label="Try again" onPress={() => retry(comment.id)} />
            <Small label="Copy or share" onPress={() => void Share.share({ message: comment.text }).catch(() => null)} />
            <Small label="Remove" onPress={() => forget(comment.id)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Small({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Tappable onPress={onPress} pressedOpacity={0.6} accessibilityRole="button" className="h-11 justify-center px-2">
      <Text className="text-xs font-medium text-primary-text">{label}</Text>
    </Tappable>
  );
}

export function MissingLine() {
  return (
    <View className={cn(LINE, 'items-center')}>
      <View className="h-8 w-8 rounded-full bg-surface2" />
      <Caption>Comment not available</Caption>
    </View>
  );
}

/** What I can do with one comment. `mineBelow`: it is under my own workout, so I decide what stays. */
export function CommentMenu({ workout, comment, mineBelow, onClose, onReply }: { workout: string; comment: Comment | null; mineBelow: boolean; onClose: () => void; onReply: (c: Comment) => void }) {
  const { toast } = useToast();
  const { remove, report } = useCommentActions(workout);
  const { block } = useSocialActions();
  const [reporting, setReporting] = useState<Comment | null>(null);
  // The sheet keeps its words while it slides away.
  const [last, setLast] = useState(comment);
  if (comment && comment !== last) setLast(comment);
  const c = comment ?? last;
  const ask = (title: string, body: string, confirm: string, work: () => Promise<boolean>, done: string) => {
    onClose();
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel' },
      { text: confirm, style: 'destructive', onPress: () => void work().then((ok) => toast(ok ? { title: done } : NOTHING_CHANGED)) },
    ]);
  };
  return (
    <>
      <Sheet open={comment != null} onOpenChange={(o) => !o && onClose()}>
        {c ? (
          <View className="pb-4">
            <View className="mb-2 rounded-xl bg-surface2 p-3">
              <Text className="text-xs font-semibold text-foreground">{c.mine ? 'You' : c.name}</Text>
              <Body className="text-sm" numberOfLines={3}>
                {c.text}
              </Body>
            </View>
            <ListRow
              title="Reply"
              onPress={() => {
                onClose();
                onReply(c);
              }}
            />
            {c.mine || mineBelow ? (
              <ListRow
                title="Delete"
                tone="destructive"
                subtitle={c.mine ? undefined : 'It’s under your workout, so you decide. They aren’t told.'}
                onPress={() => ask('Delete this comment?', 'It’s gone for everyone, and can’t be brought back.', 'Delete', () => remove(c.id), 'Comment deleted')}
              />
            ) : null}
            {c.mine ? null : (
              <>
                <ListRow
                  title="Report"
                  subtitle="Incline looks at it. You won’t see it any more."
                  onPress={() => {
                    onClose();
                    setReporting(c);
                  }}
                />
                <ListRow
                  title={`Block ${c.name}`}
                  tone="destructive"
                  subtitle="You disappear for each other."
                  onPress={() => ask(`Block ${c.name}?`, 'You stop following each other, coaching between you ends, and neither can find the other. They aren’t told.', 'Block', () => block(c.handle), `${c.name} is blocked`)}
                />
              </>
            )}
          </View>
        ) : null}
      </Sheet>
      <ReportDialog
        about={reporting?.id ?? null}
        title="Report this comment"
        open={reporting != null}
        send={(reason, note) => (reporting ? report(reporting.id, reason, note) : Promise.resolve(false))}
        done="We look at every report. You won’t see this comment any more."
        onClose={() => setReporting(null)}
      />
    </>
  );
}
