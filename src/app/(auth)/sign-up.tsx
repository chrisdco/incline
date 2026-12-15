import { Image, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { Mascot } from '@/components/common/mascot';
import { Body, Heading } from '@/components/common/text';
import { Button } from '@/components/ui/button';

/**
 * Accounts are made from an invitation, on the web (docs/decisions/PEOPLE.md):
 * the link in the email carries the invite, and the app can't create one
 * without it. So this says what to do instead of showing a form that fails.
 */
export default function SignUpScreen() {
  const router = useRouter();
  const toSignIn = () => (router.canGoBack() ? router.back() : router.replace('/(auth)/sign-in'));
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerClassName="flex-grow justify-center px-6 py-8">
        <View className="items-center">
          <Image
            source={require('../../../assets/images/icon.png')}
            style={{ width: 80, height: 80, borderRadius: 16 }}
            resizeMode="contain"
            accessible={false}
          />
          <View className="mt-4 flex-row items-center justify-center gap-2">
            <Heading className="text-center">Incline is invite only</Heading>
            <Mascot mood="idle" act="mail" size={26} tappable />
          </View>
          <Body className="mt-3 text-center text-muted-foreground">
            Open the link in your invitation to create your account, then come back and sign in with the same email.
          </Body>
          <Body className="mt-3 text-center text-muted-foreground">
            No invitation? Ask the person who told you about Incline.
          </Body>
        </View>
        <Button size="lg" className="mt-8" onPress={toSignIn}>
          Back to sign in
        </Button>
      </ScrollView>
    </SafeAreaView>
  );
}
