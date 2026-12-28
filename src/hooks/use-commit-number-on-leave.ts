import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';

import { commitOpenNumber } from '@/lib/open-number';

/** Leaving the screen (back, swipe, close, a pushed page) saves the number still being typed. */
export function useCommitNumberOnLeave() {
  useFocusEffect(useCallback(() => () => { commitOpenNumber(); }, []));
}
