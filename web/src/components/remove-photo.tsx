"use client";

import { SureButton } from "@/components/sure-button";
import { removePhotoAction } from "@/lib/report-actions";
import type { MediaKind } from "../../../src/contracts/social/media";

/** Gone for everyone, and they are told. */
export function RemovePhoto({ person, kind }: { person: string; kind: MediaKind }) {
  return <SureButton label="Remove" sure="Remove it, and tell them" act={() => removePhotoAction(person, kind)} />;
}
