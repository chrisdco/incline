import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Bell } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Tappable } from '@/components/ui/tappable';
import { useInbox } from '@/lib/inbox';
import { cn } from '@/lib/cn';

/** Header bell that opens the inbox; a dot when something is unread. Reads when its screen mounts. */
export function InboxButton({ className }: { className?: string }) {
  const router = useRouter();
  const { unread } = useInbox();
  return (
    <Tappable
      onPress={() => router.push('/(app)/inbox' as Href)}
      pressedOpacity={0.55}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={unread ? `Inbox, ${unread} unread` : 'Inbox'}
      className={cn('h-10 w-10 items-center justify-center rounded-full bg-muted', className)}>
      <Icon icon={Bell} size={20} color="foreground" />
      {unread ? <View className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary" /> : null}
    </Tappable>
  );
}
