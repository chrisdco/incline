import { RemovePhoto } from "@/components/remove-photo";
import { getPersonPhotos } from "@/lib/report-actions";

/** What this account shows others as photo and banner, so a report can be judged and acted on. Nothing when there is none. */
export async function PersonPhotos({ person }: { person: string }) {
  const photos = await getPersonPhotos(person);
  if (!photos.length) return null;
  return (
    <section className="rounded-2xl border border-hairline p-4" aria-labelledby="photos-title">
      <h2 id="photos-title" className="text-sm font-semibold">
        Photos others see
      </h2>
      <div className="mt-3 flex flex-wrap gap-6">
        {photos.map((p) => (
          <div key={p.kind}>
            {/* A private file behind an address that ends in ten minutes: nothing for the image service to keep. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={p.kind === "avatar" ? "Profile photo" : "Banner"} className={p.kind === "avatar" ? "size-24 rounded-full object-cover" : "h-24 w-72 max-w-full rounded-xl object-cover"} />
            <RemovePhoto person={person} kind={p.kind} />
          </div>
        ))}
      </div>
    </section>
  );
}
