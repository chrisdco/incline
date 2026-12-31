import { useState } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/common/chip';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { REPORT_REASONS, type ReportReason } from '@/contracts/social/people';

import { NOTHING_CHANGED } from './follow-button';

/** A person or a comment. Goes to Incline, never to the person reported. */
export function ReportDialog({ about, title, done, send: report, open, onClose }: { /** Who or which comment: a half-filled report never carries over to the next one. */ about: string | null; title: string; done: string; send: (reason: ReportReason, note: string) => Promise<boolean>; open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(about);
  if (about && about !== last) {
    setLast(about);
    setReason(null);
    setNote('');
  }
  const send = async () => {
    if (!reason) return;
    setBusy(true);
    const ok = await report(reason, note);
    setBusy(false);
    // What was typed stays when it did not arrive.
    if (!ok) return toast(NOTHING_CHANGED);
    setReason(null);
    setNote('');
    onClose();
    toast({ title: 'Reported. Thank you.', description: done, variant: 'success' });
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description="Incline reads this. They aren't told."
      footer={
        <>
          <Button variant="ghost" size="sm" onPress={onClose}>
            Cancel
          </Button>
          <Button size="sm" disabled={!reason} loading={busy} onPress={() => void send()}>
            Send report
          </Button>
        </>
      }>
      <View className="gap-3">
        <View className="flex-row flex-wrap gap-2">
          {REPORT_REASONS.map((r) => (
            <Chip key={r.id} size="sm" label={r.label} selected={reason === r.id} onPress={() => setReason(r.id)} />
          ))}
        </View>
        <Input value={note} onChangeText={setNote} placeholder="What happened? (optional)" maxLength={500} multiline accessibilityLabel="What happened" />
      </View>
    </Dialog>
  );
}
