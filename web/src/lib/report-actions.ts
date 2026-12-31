"use server";

import { revalidatePath } from "next/cache";

import { supabaseForUser } from "@/lib/supabase";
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
