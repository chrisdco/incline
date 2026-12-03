/**
 * The one header every pushed screen uses (docs/design/SYSTEM.md §Headers).
 *
 * Anatomy: back arrow · left-aligned title (17/semibold, one line) with an
 * optional muted subtitle · trailing actions. No bottom border or shadow:
 * the page background runs straight into the header, like Hevy/Strong.
 *
 * Two ways in, one look:
 * - in-screen: `<ScreenHeader title="Photos" />` inside a SafeAreaView with
 *   the top edge (screens that own their layout, e.g. sticky footers);
 * - native stack: `screenOptions={{ header: stackHeader }}` renders the same
 *   component for screens that use `headerShown: true` + `title` /
 *   `headerRight`, adding the status-bar inset itself.
 */
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useRouter, type NativeStackHeaderProps } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';

import { Caption, Text } from '@/components/common/text';
import { IconButton } from '@/components/ui/icon-button';
import { cn } from '@/lib/cn';

export function ScreenHeader({
  title,
  subtitle,
  right,
  onBack,
  back = true,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Trailing actions (icon buttons); keep to two. */
  right?: ReactNode;
  /** Defaults to router.back(). */
  onBack?: () => void;
  /** Hide the back arrow (root-level screens). */
  back?: boolean;
  className?: string;
}) {
  const router = useRouter();
  return (
    <View className={cn('min-h-14 flex-row items-center gap-1 bg-background px-2', className)}>
      {back ? (
        <IconButton icon={ArrowLeft} accessibilityLabel="Go back" onPress={onBack ?? (() => router.back())} />
      ) : (
        <View className="w-2" />
      )}
      <View className="flex-1 py-2 pr-2">
        <Text accessibilityRole="header" numberOfLines={1} className="text-lg font-semibold text-foreground">
          {title}
        </Text>
        {subtitle ? <Caption numberOfLines={1}>{subtitle}</Caption> : null}
      </View>
      {right ? <View className="flex-row items-center">{right}</View> : null}
    </View>
  );
}

/** `header` renderer for native stacks, so `headerShown: true` screens match in-screen headers. */
export function stackHeader({ navigation, options, back }: NativeStackHeaderProps) {
  return <StackHeader navigation={navigation} options={options} canGoBack={!!back} />;
}

function StackHeader({
  navigation,
  options,
  canGoBack,
}: {
  navigation: NativeStackHeaderProps['navigation'];
  options: NativeStackHeaderProps['options'];
  canGoBack: boolean;
}) {
  const top = useSafeAreaInsets().top;
  const title = typeof options.title === 'string' ? options.title : '';
  return (
    <View style={{ paddingTop: top }} className="bg-background">
      <ScreenHeader
        title={title}
        back={canGoBack}
        onBack={() => navigation.goBack()}
        right={options.headerRight?.({ canGoBack, tintColor: undefined })}
      />
    </View>
  );
}
