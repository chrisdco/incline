/**
 * "Customize" for any screen built from sections: reorder with up/down and
 * show/hide with a switch, saved per screen in the synced account prefs
 * (contracts/layout/sections). Every change saves at once, so there is no
 * unsaved state to lose; Reset returns to the screen's defaults.
 *
 * Up/down buttons rather than drag: they work with a screen reader and one
 * thumb, and never fight the sheet's own pan gesture.
 */
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react-native';

import { Caption, Text } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import {
  layoutFrom,
  moveSection,
  resolveSections,
  toggleSection,
  type ResolvedSection,
  type SectionDef,
} from '@/contracts/layout/sections';
import { useSettings } from '@/store/settings-store';

export function useSectionLayout(screen: string, defs: readonly SectionDef[]) {
  const saved = useSettings((s) => s.sectionLayouts[screen]);
  const setSectionLayout = useSettings((s) => s.setSectionLayout);
  const sections = useMemo(() => resolveSections(defs, saved), [defs, saved]);
  const save = useCallback(
    (next: ResolvedSection[]) => setSectionLayout(screen, layoutFrom(defs, next)),
    [defs, screen, setSectionLayout],
  );
  const visible = useMemo(() => sections.filter((s) => !s.hidden), [sections]);
  return { sections, visible, save, isCustom: saved != null };
}

/** The icon that opens the sheet; place it in the screen's toolbar row. */
export function CustomizeButton({ onPress }: { onPress: () => void }) {
  return (
    <IconButton
      icon={SlidersHorizontal}
      size={20}
      color="muted-foreground"
      accessibilityLabel="Customize sections"
      onPress={onPress}
    />
  );
}

export function SectionCustomizer({
  open,
  onOpenChange,
  sections,
  onChange,
  isCustom,
  title = 'Customize',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: ResolvedSection[];
  onChange: (next: ResolvedSection[]) => void;
  isCustom: boolean;
  title?: string;
}) {
  const shown = sections.filter((s) => !s.hidden).length;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title} mode="expandable" scroll>
      <Caption className="mb-2">Turn sections on or off and move them up or down. Saved to your account.</Caption>
      <View>
        {sections.map((s, i) => (
          <View key={s.id} className="min-h-14 flex-row items-center gap-1 border-b border-divider">
            <Text className={s.hidden ? 'flex-1 text-base text-muted-foreground' : 'flex-1 text-base text-foreground'}>
              {s.label}
            </Text>
            <IconButton
              icon={ChevronUp}
              size={20}
              color="muted-foreground"
              accessibilityLabel={`Move ${s.label} up`}
              disabled={i === 0}
              style={i === 0 ? DIMMED : undefined}
              onPress={() => onChange(moveSection(sections, s.id, -1))}
            />
            <IconButton
              icon={ChevronDown}
              size={20}
              color="muted-foreground"
              accessibilityLabel={`Move ${s.label} down`}
              disabled={i === sections.length - 1}
              style={i === sections.length - 1 ? DIMMED : undefined}
              onPress={() => onChange(moveSection(sections, s.id, 1))}
            />
            <View className="pl-2">
              <Switch
                value={!s.hidden}
                // Keep at least one section on, so the screen never goes blank.
                disabled={!s.hidden && shown === 1}
                accessibilityLabel={`Show ${s.label}`}
                onValueChange={() => onChange(toggleSection(sections, s.id))}
              />
            </View>
          </View>
        ))}
      </View>
      {isCustom ? (
        <Button variant="ghost" className="mt-3" onPress={() => onChange(RESET)}>
          Reset to default
        </Button>
      ) : null}
    </Sheet>
  );
}

const DIMMED = { opacity: 0.3 } as const;
/** Sentinel: an empty list saves no layout, which restores the defaults. */
const RESET: ResolvedSection[] = [];

/** Open/close state plus the button, for screens that need only the defaults. */
export function useCustomizer() {
  const [open, setOpen] = useState(false);
  return { open, setOpen };
}
