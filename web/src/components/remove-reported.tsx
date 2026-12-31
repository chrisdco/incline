"use client";

import { SureButton } from "@/components/sure-button";
import { removeReportedAction } from "@/lib/report-actions";

export function RemoveReported({ report, person }: { report: string; person: string }) {
  return <SureButton label="Remove comment" sure="Remove it for everyone" act={() => removeReportedAction(report, person)} />;
}
