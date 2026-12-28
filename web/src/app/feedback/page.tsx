import { redirect } from "next/navigation";

/** Old address; feedback is a conversation now. */
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const { from } = await searchParams;
  redirect(typeof from === "string" ? `/messages?from=${encodeURIComponent(from)}` : "/messages");
}
