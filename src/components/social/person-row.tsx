import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Lock } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { InitialsAvatar } from '@/components/common/initials-avatar';
import { Caption, Text } from '@/components/common/text';
import { Tappable } from '@/components/ui/tappable';
import { personLine, type Person } from '@/contracts/social/people';

/** Someone in a list: tap opens their profile, `children` is the button beside them. */
export function PersonRow({ person, children, below, onOpen }: { person: Person; children?: ReactNode; below?: ReactNode; /** Before the profile opens: a sheet closes itself here. */ onOpen?: () => void }) {
  const router = useRouter();
  return (
    <View className="gap-3 py-3">
      <View className="flex-row items-center gap-3">
        <Tappable
          onPress={() => {
            onOpen?.();
            router.push(`/(app)/people/${person.handle}` as Href);
          }}
          pressedOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={`${person.name}, @${person.handle}. Open profile`}
          className="min-w-0 flex-1 flex-row items-center gap-3">
          <InitialsAvatar name={person.name} size={44} />
          <View className="min-w-0 flex-1">
            <View className="flex-row items-center gap-1.5">
              <Text className="shrink font-semibold text-foreground" numberOfLines={1}>
                {person.name}
              </Text>
              {person.account === 'private' ? <Icon icon={Lock} size={12} color="muted-foreground" /> : null}
            </View>
            <Caption numberOfLines={1}>{personLine(person)}</Caption>
          </View>
        </Tappable>
        {children}
      </View>
      {below}
    </View>
  );
}
