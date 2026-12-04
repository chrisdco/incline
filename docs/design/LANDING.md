# Landing page (web `/`, signed out)

Signed out, `/` is the landing page; signed in it's the dashboard
(`web/src/app/page.tsx` checks `auth()`). The layout drops the sidebar and the
content column for signed-out visitors so the landing and sign-in own the
full width.

## Structure

1. **Hero**: the promise on the left, the product on the right. The product
   is real components (`BodyHeatMap`, `Mascot`) with sample data, not a
   screenshot, so it never goes stale against the app's look.
2. **Surfaces strip**: Phone, Web, Ask, Claude. The surface-parity rule from
   AGENTS.md, told to visitors.
3. **Chapters**: Log, Understand, Ask, Yours. Each is a heading plus three
   features.
4. **Character**: the playground (pick a look and a mood). The only place it's
   drawn big.
5. **Call to action** and footer.

## Adding to it

All copy lives in `web/src/lib/landing.ts`. A new feature is one entry in a
chapter; a new area is a new chapter. Every line must be true of what has
shipped (no roadmap). Icons map by key in `landing.tsx`.

## Where the look comes from

Taken as principles, not copied:

- **Linear / Vercel**: the product as the picture, tight heavy type, one accent.
- **Things / Cultured Code**: calm, generous spacing, short sentences.
- **Arc / Raycast**: one moment of personality. For Incline that's the character.
- **Oura / Whoop**: data that's explained, not just plotted ("why", not "what").

## Fonts

Geist (sans) and Geist Mono, the same as the app. Display text is Geist
ExtraBold with tight tracking; small labels and numbers use Geist Mono. No
extra display face: the character carries the personality, and one family
keeps the app, the web and the landing page the same brand. Revisit only if a
headline style needs something Geist can't do, and then add it to headlines
only.
