import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

import { DEMO } from "@/lib/demo/flag";

// The privacy policy too (Play Console links to it).
const isPublicRoute = createRouteMatcher(["/", "/sign-in(.*)", "/join(.*)", "/privacy", "/changelog"]);

// "/" is public: signed out it's the landing page, signed in the dashboard.
// Other signed-out visits go to our own /sign-in, not Clerk's hosted page.
const clerk = clerkMiddleware(
  async (auth, req) => {
    if (!isPublicRoute(req)) {
      await auth.protect();
    }
  },
  { signInUrl: "/sign-in" },
);

// Demo mode (lib/demo/flag.ts) has no Clerk keys: everyone is the demo person.
export default DEMO ? () => NextResponse.next() : clerk;

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    // A username may contain ".js" or ".css"; it is still a page.
    "/people/(.*)",
  ],
};
