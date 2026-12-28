import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Copy, Pencil, Play, Trash2, type LucideIcon } from 'lucide-react-native';

import { Icon } from '@/components/common/icon';
import { Body } from '@/components/common/text';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { deleteTemplate, duplicateTemplate } from '@/db/queries';
import { useHaptics } from '@/hooks/use-haptics';

export interface RoutineMenuTarget {
  id: number;
  name: string;
}

/**
 * What you can do with a routine: the long press in the Workouts list and the
 * ⋯ on the routine's own page open the same menu, so nothing is reachable
 * only by a gesture nobody is told about.
 */
export function RoutineMenu({
  target,
  onClose,
  onStart,
  onDeleted,
}: {
  target: RoutineMenuTarget | null;
  onClose: () => void;
  /** Left out where the screen already has its own Start button. */
  onStart?: (target: RoutineMenuTarget) => void;
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { impact } = useHaptics();
  const [deleting, setDeleting] = useState<RoutineMenuTarget | null>(null);
  const [busy, setBusy] = useState(false);

  const edit = (id: number) => router.push({ pathname: '/(app)/template/[id]', params: { id: String(id) } } as Href);

  const duplicate = async (t: RoutineMenuTarget) => {
    try {
      const newId = await duplicateTemplate(t.id);
      impact();
      toast({ title: 'Routine duplicated', variant: 'success' });
      edit(newId);
    } catch {
      toast({ title: 'Could not duplicate routine', variant: 'destructive' });
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    const ok = await deleteTemplate(deleting.id).then(() => true, () => false);
    setBusy(false);
    setDeleting(null);
    if (!ok) {
      toast({ title: 'Could not delete routine', variant: 'destructive' });
      return;
    }
    impact();
    toast({ title: 'Routine deleted', variant: 'info' });
    onDeleted?.();
  };

  const run = (fn: (t: RoutineMenuTarget) => void) => () => {
    if (target) fn(target);
    onClose();
  };

  return (
    <>
      <Sheet open={target !== null} onOpenChange={(open) => { if (!open) onClose(); }} title={target?.name ?? ''} mode="fit">
        <View className="gap-1">
          {onStart ? <MenuRow icon={Play} label="Start routine" onPress={run(onStart)} /> : null}
          <MenuRow icon={Pencil} label="Edit routine" onPress={run((t) => edit(t.id))} />
          <MenuRow icon={Copy} label="Duplicate routine" onPress={run((t) => void duplicate(t))} />
          <MenuRow icon={Trash2} label="Delete routine" destructive onPress={run(setDeleting)} />
        </View>
      </Sheet>
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => { if (!open) setDeleting(null); }}
        title="Delete routine?"
        description={`"${deleting?.name ?? ''}" will be permanently deleted. Past workouts keep their history.`}
        footer={
          <>
            <Button variant="outline" onPress={() => setDeleting(null)}>Cancel</Button>
            <Button variant="destructive" onPress={() => void confirmDelete()} disabled={busy}>
              {busy ? 'Deleting…' : 'Delete'}
            </Button>
          </>
        }
      />
    </>
  );
}

function MenuRow({ icon, label, destructive, onPress }: { icon: LucideIcon; label: string; destructive?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-xl p-3 active:opacity-70"
      accessibilityRole="button"
      android_ripple={{ color: 'rgba(0,0,0,0.04)' }}>
      <Icon icon={icon} size={18} color={destructive ? 'destructive' : 'muted-foreground'} />
      <Body className={destructive ? 'text-destructive' : 'text-foreground'}>{label}</Body>
    </Pressable>
  );
}
