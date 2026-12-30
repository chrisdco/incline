import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Body, Heading } from '@/components/common/text';
import { Button } from '@/components/ui/button';

/** Shown instead of the app when the account couldn't be opened or downloaded. */
export function AccountLoadFailedScreen({ busy, onRetry, onSignOut }: { busy: boolean; onRetry: () => void; onSignOut: () => void }) {
  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-1 items-center justify-center px-8">
        <Heading className="text-center">Couldn’t load your account</Heading>
        <Body className="mt-2 text-center text-muted-foreground">Check your connection and try again.</Body>
        <Button className="mt-6 w-full" onPress={onRetry} disabled={busy}>
          Try again
        </Button>
        <Button variant="ghost" className="mt-2 w-full" onPress={onSignOut} disabled={busy} loading={busy}>
          Sign out
        </Button>
      </View>
    </SafeAreaView>
  );
}
