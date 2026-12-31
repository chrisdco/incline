"use server";

import { revalidatePath } from "next/cache";

import { supabaseForUser } from "@/lib/supabase";
import { MEDIA_BUCKET, MEDIA_KINDS, parseMyMedia, photoPath, type MediaKind } from "../../../src/contracts/social/media";
import { REPORT_REASONS } from "../../../src/contracts/social/people";

export interface PersonReport {
  id: string;
  at: string;
  reason: string;
  note: string;
  from: string | null;
  /** The comment it is about, as it read then; null when the report is about the person. */
  quote: string | null;
  /** It is still there. */
  there: boolean;
}

/** What people reported about one account. The database answers only the owner and staff. null: couldn't load. */
export async function getReports(person: string): Promise<PersonReport[] | null> {
  const { supabase } = await supabaseForUser();
  const { data, error } = await supabase.rpc("comments_reports", { p_user: person });
  if (error || !Array.isArray(data)) return null;
  return (data as PersonReport[]).map((r) => ({ ...r, reason: REPORT_REASONS.find((x) => x.id === r.reason)?.label ?? r.reason }));
}

export async function removeReportedAction(report: string, person: string): Promise<boolean> {
  const { supabase } = await supabaseForUser();
  const { data, error } = await supabase.rpc("comments_remove_reported", { p_report: report });
  if (!error) revalidatePath(`/admin/people/${person}`);
  return !error && data === true;
}

/** Their photo and banner, for ten minutes. The database answers only the owner and staff. */
export async function getPersonPhotos(person: string): Promise<{ kind: MediaKind; url: string }[]> {
  const { supabase } = await supabaseForUser();
  const { data } = await supabase.rpc("media_of", { p_user: person });
  const media = parseMyMedia(data);
  const kinds = MEDIA_KINDS.filter((k) => media?.[k]);
  if (!media || !kinds.length) return [];
  const { data: links } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(kinds.map((k) => photoPath(media[k]!)), 600);
  return kinds.flatMap((kind, i) => (links?.[i]?.signedUrl ? [{ kind, url: links[i].signedUrl }] : []));
}

export async function removePhotoAction(person: string, kind: MediaKind): Promise<boolean> {
  const { supabase } = await supabaseForUser();
  const { data: now, error: unread } = await supabase.rpc("media_of", { p_user: person });
  const file = parseMyMedia(now)?.[kind];
  if (unread) return false;
  // The file first: links to it made earlier end with it.
  if (file) {
    const { data: gone, error: kept } = await supabase.storage.from(MEDIA_BUCKET).remove([photoPath(file)]);
    if (kept || !gone) return false;
  }
  const { data, error } = await supabase.rpc("media_take_down", { p_user: person, p_kind: kind });
  if (!error) revalidatePath(`/admin/people/${person}`);
  return !error && data === true;
}
