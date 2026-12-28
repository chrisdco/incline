import { SafeAreaView } from 'react-native-safe-area-context';

import { ExerciseLibrary } from '@/components/exercise/exercise-library';

export default function ExercisesScreen() {
  return (
    <SafeAreaView className="flex-1 bg-background" edges={['bottom']}>
      <ExerciseLibrary />
    </SafeAreaView>
  );
}
