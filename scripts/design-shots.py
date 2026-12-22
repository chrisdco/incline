"""Photograph the app's screens the same way every time, for before/after.

  python scripts/design-shots.py <folder> [slug ...]

Reads docs/design/history/screens.json, drives the emulator (emulator-5580
only) and writes <folder>/<slug>[_page]_<dark|light>.webp. Use sample data:
these pictures are committed.
"""
import io, json, os, re, subprocess, sys, time
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ADB = Path(os.environ.get('LOCALAPPDATA', '')) / 'Android/Sdk/platform-tools/adb.exe'
SERIAL = 'emulator-5580'
WIDTH = 540
WRONG = []  # shots that never showed the theme they are named after


def adb(*args):
    return subprocess.run([str(ADB), '-s', SERIAL, *args], capture_output=True, timeout=40).stdout


def sh(cmd):
    return adb('shell', cmd).decode('utf8', 'replace')


def find(text):
    xml = sh('uiautomator dump /sdcard/u.xml >/dev/null 2>&1; cat /sdcard/u.xml')
    nodes = re.findall(r'<node [^>]*>', xml)
    for exact in (True, False):
        for n in nodes:
            labels = re.findall(r'(?:text|content-desc)="([^"]*)"', n)
            if any(l == text if exact else text in l for l in labels):
                x1, y1, x2, y2 = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n).groups())
                if y2 > y1:
                    return (x1 + x2) // 2, (y1 + y2) // 2
    return None


def check_build():
    """A cold start can bring back an older install: shooting that would be a lie."""
    built = max((ROOT / 'android/app/build').glob('**/*.apk'), key=lambda f: f.stat().st_mtime, default=None)
    on_device = sh('stat -c %s $(pm path com.chrisdc777.incline | head -1 | cut -d: -f2)').strip()
    if built and on_device != str(built.stat().st_size):
        for f in (ROOT / 'android/app/build').glob('js-only/app-js-only.apk'):
            if on_device == str(f.stat().st_size):
                return
        sys.exit(f'The emulator runs another build. Install it first: adb -s {SERIAL} install -r {built}')


def scroll(up=False):
    a, b = (900, 1700) if up else (1700, 900)
    sh(f'input swipe 540 {a} 540 {b} 500')
    time.sleep(0.9)


def grab():
    return Image.open(io.BytesIO(adb('exec-out', 'screencap', '-p'))).convert('RGB')


def settle(old):
    """Waits until the page differs from `old` and stops moving: a loading outline pulses, a loaded page is still."""
    last = None
    for _ in range(14):
        small = grab().crop((0, 150, 1080, 1700)).resize((90, 130)).tobytes()
        if last == small and small != old:
            return
        last = small
        time.sleep(0.6)


def snap(path, scheme):
    """Waits for the app to have really switched: a busy PC can take seconds."""
    for _ in range(12):
        img = grab()
        if sum(img.getpixel((540, 20))) < 6 and sum(img.getpixel((540, 80))) > 20:
            sys.exit('A black strip covers the top (seen once, right after an install). Restart the app and run again.')
        r, g, b = img.getpixel((4, 150))
        if (r + g + b > 384) == (scheme == 'light'):
            break
        time.sleep(0.8)
    else:
        WRONG.append(path.name)
    time.sleep(0.4)
    img = grab()
    img.resize((WIDTH, round(img.height * WIDTH / img.width)), Image.LANCZOS).save(path, 'WEBP', quality=80)


def shoot(screen, out):
    old = grab().crop((0, 150, 1080, 1700)).resize((90, 130)).tobytes()
    sh(f"am start -a android.intent.action.VIEW -d 'incline://{screen['route']}'")
    time.sleep(1.5)
    settle(old)
    if screen['route'] in ('/', '/workouts', '/progress', '/profile'):
        # A tab keeps its scroll position: start every shot from the top.
        for _ in range(3):
            sh('input swipe 540 700 540 1700 150')
        time.sleep(1.5)
    for step in screen.get('do', []):
        kind, _, arg = step.partition(':')
        if kind == 'scroll':
            for _ in range(int(arg)):
                scroll()
        elif kind == 'tap':
            at = find(arg)
            for _ in range(3):
                if at:
                    break
                time.sleep(1.5)
                at = find(arg)
            if not at:
                return f'could not find "{arg}"'
            if at[1] > 1850 and arg != 'Open workout' and screen['route'] == '/':
                scroll()  # under the running workout's bar: a tap would open that instead
                at = find(arg) or at
            sh(f'input tap {at[0]} {at[1]}')
            time.sleep(1.8)
    for page in range(1, screen.get('pages', 1) + 1):
        if page > 1:
            scroll()
        for scheme in ('dark', 'light'):
            sh(f"cmd uimode night {'yes' if scheme == 'dark' else 'no'}")
            time.sleep(0.8)
            tail = f'_{page}' if page > 1 else ''
            snap(out / f"{screen['slug']}{tail}_{scheme}.webp", scheme)
        sh('cmd uimode night yes')
    if not screen.get('back'):
        for _ in range(screen.get('pages', 1)):
            scroll(up=True)
    for _ in range(screen.get('back', 0)):
        sh('input keyevent BACK')
        time.sleep(0.5)
    return None


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    check_build()
    out = ROOT / sys.argv[1]
    out.mkdir(parents=True, exist_ok=True)
    wanted = set(sys.argv[2:])
    screens = json.loads((ROOT / 'docs/design/history/screens.json').read_text('utf8'))['app']
    missed = []
    for s in screens:
        if wanted and s['slug'] not in wanted:
            continue
        problem = shoot(s, out)
        print(s['slug'], problem or 'ok', flush=True)
        if problem:
            missed.append(s['slug'])
    if WRONG:
        print('wrong theme: ' + ' '.join(WRONG))
    if missed:
        sys.exit('missed: ' + ' '.join(missed))


main()
