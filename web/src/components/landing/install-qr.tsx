import { cn } from "@/lib/cn";

/*
 * "Scan to install" for desktop visitors, who can't install an APK on the
 * computer they're reading on. The code encodes ANDROID_URL (src/lib/landing.ts)
 * and was generated once with the qrcode CLI (error correction M, 4-module quiet
 * zone); regenerate it if that URL ever changes:
 *   npx qrcode@1.5.4 -t svg -e M -o qr.svg "<ANDROID_URL>"
 * Dark on a white tile in both themes, because scanners need the contrast.
 */
const QR_PATH =
  "M4 4.5h7m3 0h5m3 0h1m2 0h1m2 0h2m1 0h1m2 0h7M4 5.5h1m5 0h1m1 0h1m2 0h6m4 0h4m2 0h2m1 0h1m5 0h1M4 6.5h1m1 0h3m1 0h1m3 0h1m1 0h3m1 0h1m1 0h2m2 0h1m1 0h1m1 0h1m3 0h1m1 0h3m1 0h1M4 7.5h1m1 0h3m1 0h1m3 0h3m1 0h3m1 0h1m3 0h2m2 0h1m1 0h1m1 0h1m1 0h3m1 0h1M4 8.5h1m1 0h3m1 0h1m1 0h1m1 0h2m2 0h1m3 0h2m1 0h3m2 0h2m2 0h1m1 0h3m1 0h1M4 9.5h1m5 0h1m2 0h7m1 0h1m1 0h2m1 0h3m2 0h1m2 0h1m5 0h1M4 10.5h7m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h7M14 11.5h1m1 0h1m4 0h3m3 0h3M4 12.5h1m1 0h1m1 0h1m1 0h1m3 0h1m4 0h2m1 0h1m5 0h2m1 0h2m3 0h1m2 0h1M4 13.5h2m3 0h1m2 0h1m2 0h1m1 0h1m1 0h5m1 0h1m1 0h3m4 0h1m2 0h1m2 0h1M5 14.5h1m4 0h1m1 0h1m2 0h2m2 0h2m1 0h1m4 0h3m2 0h1m2 0h1m1 0h1m1 0h2M6 15.5h3m3 0h1m1 0h1m3 0h1m1 0h4m1 0h2m1 0h2m1 0h1m1 0h1m2 0h1m2 0h1M4 16.5h1m1 0h5m6 0h1m1 0h3m2 0h2m1 0h3m2 0h3m2 0h1m1 0h2M7 17.5h1m4 0h2m4 0h1m1 0h1m1 0h1m1 0h2m2 0h3m1 0h3m4 0h2M4 18.5h2m1 0h4m2 0h1m2 0h2m3 0h1m2 0h1m1 0h1m5 0h4m2 0h3M4 19.5h1m2 0h2m2 0h3m2 0h1m1 0h1m1 0h1m2 0h1m1 0h3m1 0h2m1 0h3m1 0h1m2 0h2M5 20.5h2m2 0h2m1 0h1m1 0h2m3 0h1m4 0h1m1 0h1m1 0h2m4 0h1m2 0h1m1 0h1M4 21.5h2m1 0h3m1 0h1m2 0h1m1 0h1m1 0h2m1 0h1m1 0h5m1 0h1m2 0h1m1 0h2m4 0h1M7 22.5h2m1 0h1m1 0h1m4 0h2m2 0h4m4 0h1m2 0h4m2 0h3M5 23.5h1m1 0h3m7 0h3m1 0h2m1 0h2m1 0h5m2 0h2m3 0h1M7 24.5h5m1 0h2m1 0h1m3 0h2m1 0h1m1 0h1m2 0h2m2 0h3M4 25.5h4m1 0h1m4 0h1m6 0h1m2 0h1m3 0h1m3 0h1m1 0h2m1 0h1m1 0h2M4 26.5h1m1 0h1m2 0h3m2 0h1m1 0h3m3 0h1m2 0h1m2 0h1m3 0h1m1 0h2m2 0h3M4 27.5h3m4 0h1m1 0h3m1 0h1m2 0h5m4 0h1m1 0h1m4 0h1M4 28.5h1m1 0h1m1 0h1m1 0h1m4 0h1m1 0h4m1 0h1m4 0h3m1 0h1m2 0h2m1 0h1m1 0h2M6 29.5h1m1 0h2m1 0h2m1 0h1m2 0h7m1 0h1m2 0h2m2 0h3m2 0h4M4 30.5h1m3 0h1m1 0h4m4 0h3m4 0h2m10 0h4M5 31.5h1m1 0h1m1 0h1m1 0h1m2 0h5m1 0h4m1 0h2m2 0h1m1 0h1m1 0h2m1 0h1M4 32.5h1m2 0h1m2 0h2m1 0h1m1 0h2m2 0h4m2 0h2m1 0h2m2 0h5m3 0h1M12 33.5h2m3 0h1m2 0h1m3 0h2m2 0h2m1 0h2m3 0h2m2 0h1M4 34.5h7m2 0h1m2 0h2m3 0h1m4 0h1m4 0h2m1 0h1m1 0h2m1 0h2M4 35.5h1m5 0h1m5 0h3m6 0h6m1 0h1m3 0h2m1 0h2M4 36.5h1m1 0h3m1 0h1m1 0h5m7 0h1m1 0h2m1 0h1m2 0h6m1 0h2M4 37.5h1m1 0h3m1 0h1m3 0h3m2 0h1m3 0h2m1 0h1m1 0h2m5 0h2m1 0h2M4 38.5h1m1 0h3m1 0h1m1 0h3m1 0h2m3 0h1m1 0h3m10 0h2m1 0h2M4 39.5h1m5 0h1m3 0h4m1 0h1m1 0h1m2 0h2m1 0h1m1 0h4m1 0h3m2 0h1M4 40.5h7m1 0h4m1 0h1m2 0h2m1 0h1m1 0h1m2 0h2m1 0h3m5 0h2";

export function InstallQr({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-4", className)}>
      <svg
        viewBox="0 0 45 45"
        shapeRendering="crispEdges"
        role="img"
        aria-label="QR code that opens the Android download"
        className="h-24 w-24 shrink-0 rounded-xl bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.08)]"
      >
        <path stroke="#18181b" d={QR_PATH} />
      </svg>
      <p className="max-w-[12rem] text-sm text-muted">
        <span className="font-semibold text-foreground">On a computer?</span> Scan with your Android phone to install.
      </p>
    </div>
  );
}
