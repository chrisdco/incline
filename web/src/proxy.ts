import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// The share image too (link previews are fetched signed out), and the
// privacy policy (Play Console links to it).
const isPublicRoute = createRouteMatcher(["/", "/sign-in(.*)", "/sign-up(.*)", "/opengraph-image(.*)", "/privacy", "/changelog"]);

// "/" is public: signed out it's the landing page, signed in the dashboard.
// Other signed-out visits go to our own /sign-in, not Clerk's hosted page.
export default clerkMiddleware(
  async (auth, req) => {
    if (!isPublicRoute(req)) {
      await auth.protect();
    }
  },
  { signInUrl: "/sign-in" },
);

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
