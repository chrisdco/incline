import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bot, Copy, Eye, History, PencilLine, Plus, RotateCcw, Share2, Trash2, Undo2 } from 'lucide-react-native';

import { useAppAuth } from '@/auth/use-app-auth';
import { Chip } from '@/components/common/chip';
import { Icon } from '@/components/common/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Body, Caption } from '@/components/common/text';
import { ListRow, SectionLabel } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { copyText } from '@/lib/copy';
import { SCREEN_CONTENT } from '@/lib/layout';
import {
  activityTitle,
  canUndo,
  capabilityGroups,
  MCP_CLIENTS,
  TOKEN_ACCESS_COPY,
  tokenAccessOf,
  UNDO_ERRORS,
  type ActivityItem,
  type TokenAccess,
} from '@/contracts/mcp/activity';
import {
  createMcpToken,
  listMcpActivity,
  listMcpTokens,
  mcpErrorCopy,
  mcpServerUrl,
  restoreMcpToken,
  revokeMcpToken,
  setupText,
  undoMcpActivity,
  type McpToken,
} from '@/lib/mcp-tokens';

/**
 * Connected AI (MCP, #242): the same page as the web's /connected-ai.
 * Personal access tokens like GitHub/Linear/Notion: name it, pick read-only
 * or read-and-change, see it once, revoke any time. Changes an AI app makes
 * show under Activity with Undo (contracts/mcp/activity.ts), which refuses
 * when you've edited the thing since, so nothing is silently lost. Tokens
 * and activity are remote state, so this screen reads them live.
 */
const TOKENS_KEY = ['mcp_tokens'] as const;
const ACTIVITY_KEY = ['mcp_activity'] as const;
const GROUPS = capabilityGroups();
const GROUP_ICON = { read: Eye, add: Plus, change: PencilLine } as const;

function usedLabel(t: McpToken): string {
  if (t.revoked_at) return 'Disconnected · signing in from it again is blocked until you allow it';
  const access = TOKEN_ACCESS_COPY[tokenAccessOf(t.scopes ?? ['read', 'write'])].label;
  const made = new Date(t.created_at).toLocaleDateString();
  return `${access} · ${t.last_used_at ? `last used ${new Date(t.last_used_at).toLocaleDateString()}` : `added ${made}, not used yet`}`;
}

function activitySubtitle(a: ActivityItem): string {
  const when = new Date(a.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const what = a.changes.slice(0, 2).join(' · ') + (a.changes.length > 2 ? ` · +${a.changes.length - 2} more` : '');
  return [a.undone_at ? 'Undone' : when, what].filter(Boolean).join(' · ');
}

export default function ConnectAiScreen() {
  const router = useRouter();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isSignedIn, getToken } = useAppAuth();
  const [label, setLabel] = useState<(typeof MCP_CLIENTS)[number]>('Claude Code');
  const [access, setAccess] = useState<TokenAccess>('write');
  const [creating, setCreating] = useState(false);
  const [undoing, setUndoing] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ token: string; label: string } | null>(null);
  const enabled = isSignedIn && mcpServerUrl() !== null;

  const tokens = useQuery({ queryKey: TOKENS_KEY, queryFn: () => listMcpTokens(getToken), enabled });
  const activity = useQuery({ queryKey: ACTIVITY_KEY, queryFn: () => listMcpActivity(getToken), enabled });

  const onCreate = async () => {
    if (creating) return;
    setCreating(true);
    const res = await createMcpToken(getToken, label, access);
    setCreating(false);
    if (!res.ok) {
      toast({ title: mcpErrorCopy(res.error), variant: 'destructive' });
      return;
    }
    setFresh({ token: res.token, label: res.label });
    void queryClient.invalidateQueries({ queryKey: TOKENS_KEY });
  };

  const onShare = (token: string) => {
    void Share.share({ message: setupText(token) });
  };
  const onCopy = (token: string) => {
    void copyText(setupText(token), () =>
      toast({ title: 'Setup copied', description: 'Paste it in a terminal or your app’s MCP settings', variant: 'success' }),
    );
  };

  const onRevoke = (t: McpToken) => {
    const again = t.kind === 'oauth' ? 'You can allow it again here later.' : 'You can connect it again with a new code.';
    Alert.alert(`Disconnect ${t.label}?`, `It stops working right away. ${again}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Disconnect',
        style: 'destructive',
        onPress: () => {
          void revokeMcpToken(getToken, t.id).then((ok) => {
            if (!ok) toast({ title: 'Could not disconnect. Try again.', variant: 'destructive' });
            void queryClient.invalidateQueries({ queryKey: TOKENS_KEY });
          });
        },
      },
    ]);
  };

  const onRestore = (t: McpToken) => {
    void restoreMcpToken(getToken, t.id).then((ok) => {
      if (!ok) toast({ title: 'Could not allow it again. Try again.', variant: 'destructive' });
      void queryClient.invalidateQueries({ queryKey: TOKENS_KEY });
    });
  };

  const runUndo = async (a: ActivityItem) => {
    setUndoing(a.id);
    const res = await undoMcpActivity(getToken, a.id);
    setUndoing(null);
    void queryClient.invalidateQueries({ queryKey: ACTIVITY_KEY });
    if (res.ok) {
      toast({ title: 'Undone', description: 'Your phone picks it up on its next sync.', variant: 'success' });
      return;
    }
    toast({ title: res.error === 'offline' ? 'You are offline. Try again when connected.' : UNDO_ERRORS[res.error], variant: 'destructive' });
  };

  const onUndo = (a: ActivityItem) => {
    const what = a.tool === 'create_routine' ? `This removes ${a.target_name}.` : `${a.target_name} goes back to how it was before.`;
    Alert.alert('Undo this change?', what, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Undo', style: 'destructive', onPress: () => void runUndo(a) },
    ]);
  };

  const list = tokens.data ?? [];
  const log = activity.data ?? [];

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <View className="flex-row items-center gap-3 px-4 pb-2 pt-3">
        <IconButton icon={ArrowLeft} accessibilityLabel="Go back" onPress={() => router.back()} className="-my-1.5 -ml-2" />
        <Body className="text-base font-semibold text-foreground">Connected AI</Body>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ ...SCREEN_CONTENT, paddingBottom: 40 }}>
        <Caption className="mb-2">Let Claude and other AI apps read your training and, if you allow it, update your routines.</Caption>

        <SectionLabel className="mt-4">What they can do</SectionLabel>
        <Card>
          <View className="gap-3 py-3">
            {GROUPS.map((g) => (
              <View key={g.key} className="flex-row items-start gap-3">
                <Icon icon={GROUP_ICON[g.key]} size={18} color="muted-foreground" />
                <View className="min-w-0 flex-1">
                  <Body className="text-foreground">{g.title}</Body>
                  <Caption>{g.note}</Caption>
                </View>
              </View>
            ))}
            <Caption>A read-only connection can’t add or change anything. Nothing can delete a whole routine or program.</Caption>
          </View>
        </Card>

        {fresh ? (
          <>
            <SectionLabel className="mt-6">{`${fresh.label} code`}</SectionLabel>
            <Card>
              <View className="gap-3 py-3">
                <Caption>Shown once. Anyone with this code can reach your training data, so share it only with your own apps.</Caption>
                <Body selectable className="font-mono text-foreground">
                  {fresh.token}
                </Body>
                <View className="flex-row gap-2">
                  <Button size="sm" className="flex-1" onPress={() => onCopy(fresh.token)} leftIcon={<Icon icon={Copy} size={16} color="primary-foreground" />}>
                    Copy setup
                  </Button>
                  <Button size="sm" variant="tonal" className="flex-1" onPress={() => onShare(fresh.token)} leftIcon={<Icon icon={Share2} size={16} color="primary" />}>
                    Share
                  </Button>
                </View>
                <Caption>
                  Claude Code: run the copied command in a terminal. Other apps: add a remote MCP server with the address and
                  Authorization header from the copied text.
                </Caption>
                <Chip label="Done" size="sm" onPress={() => setFresh(null)} />
              </View>
            </Card>
          </>
        ) : null}

        <SectionLabel className="mt-6">Connected</SectionLabel>
        <Card>
          {list.length === 0 ? (
            <Caption className="py-3">{tokens.isError ? 'Could not load connections.' : tokens.isLoading ? 'Loading…' : 'No AI apps connected yet.'}</Caption>
          ) : (
            list.map((t) => (
              <ListRow key={t.id} icon={<Icon icon={Bot} size={18} color="muted-foreground" />} title={t.label} subtitle={usedLabel(t)}>
                {t.revoked_at ? (
                  <Pressable onPress={() => onRestore(t)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Allow ${t.label} again`}>
                    <Icon icon={RotateCcw} size={18} color="primary" />
                  </Pressable>
                ) : (
                  <Pressable onPress={() => onRevoke(t)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Disconnect ${t.label}`}>
                    <Icon icon={Trash2} size={18} color="destructive" />
                  </Pressable>
                )}
              </ListRow>
            ))
          )}
        </Card>

        <SectionLabel className="mt-6">New connection</SectionLabel>
        <Card>
          <View className="gap-3 py-3">
            <View className="flex-row flex-wrap gap-1.5">
              {MCP_CLIENTS.map((c) => (
                <Chip key={c} size="sm" label={c} selected={label === c} onPress={() => setLabel(c)} />
              ))}
            </View>
            <View className="flex-row flex-wrap gap-1.5">
              {(['write', 'read'] as const).map((a) => (
                <Chip key={a} size="sm" label={TOKEN_ACCESS_COPY[a].label} selected={access === a} onPress={() => setAccess(a)} />
              ))}
            </View>
            <Caption>{TOKEN_ACCESS_COPY[access].detail}</Caption>
            <Button
              size="sm"
              onPress={() => void onCreate()}
              loading={creating}
              disabled={!isSignedIn}
              leftIcon={<Icon icon={Plus} size={16} color="primary-foreground" />}>
              {`Connect ${label}`}
            </Button>
            {!isSignedIn ? <Caption>Sign in to connect AI apps.</Caption> : null}
          </View>
        </Card>

        <SectionLabel className="mt-6">Activity</SectionLabel>
        <Card>
          {log.length === 0 ? (
            <Caption className="py-3">
              {activity.isError ? 'Could not load activity.' : activity.isLoading ? 'Loading…' : 'Nothing yet. Routines an AI app adds or changes show up here.'}
            </Caption>
          ) : (
            log.map((a) => (
              <ListRow
                key={a.id}
                icon={<Icon icon={History} size={18} color="muted-foreground" />}
                title={activityTitle(a)}
                subtitle={activitySubtitle(a)}>
                {canUndo(a) ? (
                  <Pressable
                    onPress={() => onUndo(a)}
                    disabled={undoing !== null}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Undo: ${activityTitle(a)}`}>
                    <Icon icon={Undo2} size={18} color={undoing === a.id ? 'muted-foreground' : 'primary'} />
                  </Pressable>
                ) : null}
              </ListRow>
            ))
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
