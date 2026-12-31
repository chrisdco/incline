import { View, type TextInput } from 'react-native';
import { ArrowUp } from 'lucide-react-native';
import type { ComponentRef, ReactNode, Ref } from 'react';

import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';

export type ComposerBox = ComponentRef<typeof TextInput>;

/** The box at the bottom of a conversation: grows with the text, sends with the arrow. */
export function Composer({
  value,
  onChange,
  onSend,
  placeholder,
  max,
  above,
  ref,
}: {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  max: number;
  /** A quiet line over the box: who reads it, or what it answers. */
  above?: ReactNode;
  ref?: Ref<ComposerBox>;
}) {
  const ready = value.trim().length > 0;
  return (
    <View className="px-4 pb-2 pt-2">
      {above}
      <View className="flex-row items-end gap-2">
        <Input
          ref={ref}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          accessibilityLabel={placeholder}
          multiline
          maxLength={max}
          className="h-auto max-h-32 min-h-12 flex-1 py-3"
        />
        <IconButton
          icon={ArrowUp}
          size={20}
          color={ready ? 'primary-foreground' : 'muted-foreground'}
          accessibilityLabel="Send"
          disabled={!ready}
          onPress={onSend}
          className={cn('h-12 w-12', ready ? 'bg-primary' : 'bg-muted')}
        />
      </View>
    </View>
  );
}
