import type { ToastOptions } from '@/components/ui/toast';

import { captureError } from './error-sink';

/** Runs a write a person asked for. If it fails they are told, with `failed` as the title. True when it was saved. */
export async function writeOrSay(
  toast: (options: ToastOptions) => void,
  failed: string,
  where: string,
  write: () => Promise<unknown>,
): Promise<boolean> {
  try {
    await write();
    return true;
  } catch (err) {
    captureError(err, { where });
    toast({ title: failed, variant: 'destructive' });
    return false;
  }
}
