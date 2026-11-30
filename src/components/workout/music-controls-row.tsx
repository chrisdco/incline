import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { Music } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { ListRow } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { hasMusicAccess, musicControlsSupported, openMusicAccessSettings } from '@/features/music/native';
import { useSettings } from '@/store/settings-store';

/**
 * Settings → During a workout → Music controls (Android only; renders
 * nothing on iOS or on builds without the module).
 *
 * Turning it on needs notification access, which Android grants only from
 * its own settings screen. We explain why first, open that screen, and on
 * return either switch on or say plainly that it stayed off. The switch
 * shows on only while both the setting and the grant hold, so a grant
 * revoked in system settings reads as off here, with the reason underneath.
 */
export function MusicControlsRow() {
  const enabled = useSettings((s) => s.musicControlsEnabled);
  const setEnabled = useSettings((s) => s.setMusicControlsEnabled);
  const { toast } = useToast();
  const [granted, setGranted] = useState(hasMusicAccess);
  const [explainOpen, setExplainOpen] = useState(false);
  // Set while the user is on the system screen we opened.
  const awaitingGrant = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      const now = hasMusicAccess();
      setGranted(now);
      if (!awaitingGrant.current) return;
      awaitingGrant.current = false;
      if (now) {
        setEnabled(true);
        toast({ title: 'Music controls on', description: 'They show at the bottom of a workout while music plays.', variant: 'success' });
      } else {
        toast({ title: 'Music controls stay off', description: 'Incline didn’t get notification access.', variant: 'info' });
      }
    });
    return () => sub.remove();
  }, [setEnabled, toast]);

  if (!musicControlsSupported()) return null;

  const on = enabled && granted;
  const revoked = enabled && !granted;

  const toggle = (next: boolean) => {
    if (!next) {
      setEnabled(false);
      toast({ title: 'Music controls off', description: 'Notification access stays granted until you remove it in Android settings.', variant: 'info' });
      return;
    }
    if (hasMusicAccess()) {
      setGranted(true);
      setEnabled(true);
      return;
    }
    setExplainOpen(true);
  };

  const openSystemScreen = () => {
    setExplainOpen(false);
    awaitingGrant.current = true;
    if (!openMusicAccessSettings()) {
      awaitingGrant.current = false;
      toast({ title: 'Couldn’t open Android settings', description: 'Open Settings → Notifications → Device & app notifications, then allow Incline.', variant: 'warning' });
    }
  };

  return (
    <>
      <ListRow
        icon={<Icon icon={Music} size={18} color="muted-foreground" />}
        title="Music controls"
        subtitle={revoked ? 'Notification access was removed. Turn on to allow it again' : 'Play, pause and skip from the workout screen'}>
        <Switch value={on} onValueChange={toggle} accessibilityLabel="Music controls during a workout" />
      </ListRow>
      <Dialog
        open={explainOpen}
        onOpenChange={setExplainOpen}
        title="Allow notification access?"
        description="To show what's playing and let you skip tracks, Android needs Incline to have notification access. Incline uses it only to read the music player. It doesn't read, keep or send your notifications. On the next screen, turn on Incline, then come back."
        footer={
          <>
            <Button variant="outline" onPress={() => setExplainOpen(false)}>Not now</Button>
            <Button onPress={openSystemScreen}>Open settings</Button>
          </>
        }
      />
    </>
  );
}
