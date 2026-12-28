"""Build and check the design history (docs/design/history/README.md).

  python scripts/design-history.py               check, then write index.html
  python scripts/design-history.py web <folder>  copy the web catalogue shots
  python scripts/design-history.py commits       after a rebase merge: point each
                                                 pass at its commits on origin/main
"""
import html, json, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HIST = ROOT / 'docs/design/history'
SHOTS = ROOT / 'docs/design/screens'
SCHEMES = ('dark', 'light')


def load(name):
    return json.loads((HIST / name).read_text('utf8'))


def import_web(folder):
    """Catalogue PNGs are full page and large: keep a small webp of each."""
    from PIL import Image
    out = SHOTS / folder
    out.mkdir(parents=True, exist_ok=True)
    for png in sorted((SHOTS / 'web').glob('*.png')):
        slug, device, scheme = png.stem.rsplit('-', 2)
        img = Image.open(png).convert('RGB')
        width = 900 if device == 'desktop' else 390
        img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
        img.crop((0, 0, width, min(img.height, width * 4))).save(out / f'{slug}-{device}_{scheme}.webp', 'WEBP', quality=78)
    print(len(list(out.glob('*.webp'))), 'pictures in', folder)


def pairs_of(p):
    """Listed pairs, then every picture that has the same name in both folders."""
    pairs = [tuple(x) for x in p.get('pairs', [])]
    if p.get('before') and p.get('after'):
        before, after = SHOTS / p['before'], SHOTS / p['after']
        skip = set(p.get('unchanged', []))
        for img in sorted(after.glob('*.webp')):
            slug = img.stem.rsplit('_', 1)[0]
            if slug in skip or slug.split('_')[0] in skip:
                continue
            old = before / img.name
            pairs.append((f"{p['before']}/{img.name}" if old.exists() else '', f"{p['after']}/{img.name}", img.stem.replace('_', ' ')))
    return pairs


def main():
    passes, problems = load('passes.json'), []
    refs = (ROOT / 'docs/design/REFERENCES.md').read_text('utf8')
    for p in passes:
        for c in p['commits']:
            if subprocess.run(['git', 'cat-file', '-e', f'{c}^{{commit}}'], cwd=ROOT, capture_output=True).returncode:
                problems.append(f"{p['id']}: no commit {c}")
        for old, new, _ in pairs_of(p):
            for f in (old, new):
                if f and not (SHOTS / f).exists():
                    problems.append(f"{p['id']}: no picture {f}")
        for m in p['moved']:
            if not m.get('now') or m['now'].isupper():
                problems.append(f"{p['id']}: \"{m['what']}\" has no new home")
        for r in p.get('refs', []):
            if f"| {r.split(' (')[0]}" not in refs:
                problems.append(f"{p['id']}: reference {r} is not in REFERENCES.md")
    # A pass may photograph only what it touched: a screen counts as covered
    # when any app pass has an after picture of it.
    sets = [p['after'] for p in passes if p.get('after') and p.get('surface') == 'app']
    for x in load('screens.json')['app'] if sets else []:
        for scheme in SCHEMES:
            if not any((SHOTS / a / f"{x['slug']}_{scheme}.webp").exists() for a in sets):
                problems.append(f"{x['slug']} has no {scheme} picture")
    (HIST / 'index.html').write_text(page(passes), 'utf8', newline='\n')
    print(f"{len(passes)} passes, {sum(len(pairs_of(p)) for p in passes)} comparisons, {sum(len(p['moved']) for p in passes)} moved items")
    if problems:
        sys.exit('\n'.join(problems))


def relink_commits():
    """A rebase merge gives every commit a new id: find each one again by its subject."""
    git = lambda *a: subprocess.run(['git', *a], cwd=ROOT, capture_output=True, text=True, encoding='utf8').stdout
    on_main = {}
    for line in git('log', 'origin/main', '--format=%h%x09%s', '-n', '1000').splitlines():
        sha, subject = line.split('\t', 1)
        on_main.setdefault(subject, sha)
    path = HIST / 'passes.json'
    text = path.read_text('utf8')
    for p in load('passes.json'):
        for c in p['commits']:
            if subprocess.run(['git', 'merge-base', '--is-ancestor', c, 'origin/main'], cwd=ROOT, capture_output=True).returncode:
                new = on_main.get(git('log', '-1', '--format=%s', c).strip())
                print(p['id'], c, '->', new or 'not on main yet')
                if new:
                    text = text.replace(f'"{c}"', f'"{new}"')
    path.write_text(text, 'utf8', newline='\n')


def page(passes):
    e = html.escape
    body, nav = [], []
    for p in reversed(passes):
        nav.append(f'<a href="#{p["id"]}">{e(p["title"])}</a>')
        figs = ''.join(
            f'<figure data-s="{"light" if "light" in new else "dark"}"><figcaption>{e(cap)}</figcaption><div class="cmp">'
            + (f'<img loading="lazy" src="../screens/{e(old)}" alt="Before">' if old else '<span class="none">New screen or part</span>')
            + f'<img loading="lazy" src="../screens/{e(new)}" alt="After"></div></figure>'
            for old, new, cap in pairs_of(p))
        moved = ''.join(f'<tr><td>{e(m["what"])}</td><td>{e(m["now"])}</td></tr>' for m in p['moved'])
        body.append(
            f'<section id="{p["id"]}"><h2>{e(p["title"])}</h2><p class="m">{p["date"]}, commits '
            + ' '.join(f'<code>{c}</code>' for c in p['commits']) + '</p>'
            + f'<p>{e(p["why"])}</p><ul>' + ''.join(f'<li>{e(c)}</li>' for c in p['changed']) + '</ul>'
            + (f'<p class="m">References: {e(", ".join(p["refs"]))}</p>' if p.get('refs') else '')
            + (f'<table><tr><th>What it was</th><th>Where it is now</th></tr>{moved}</table>' if moved else '')
            + f'<div class="figs">{figs}</div></section>')
    return f'''<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Incline design history</title>
<style>:root{{color-scheme:light dark;--l:#8883}}body{{font:15px/1.5 system-ui;margin:0;display:grid;grid-template-columns:240px 1fr}}
nav{{position:sticky;top:0;height:100vh;padding:24px;box-sizing:border-box;border-right:1px solid var(--l);overflow:auto}}nav a{{display:block;padding:6px 0;color:inherit}}
main{{padding:24px 32px;min-width:0}}section{{padding-bottom:40px;border-bottom:1px solid var(--l)}}.m{{opacity:.7;font-size:14px}}table{{border-collapse:collapse;margin:12px 0}}td,th{{text-align:left;padding:6px 16px 6px 0;border-bottom:1px solid var(--l);vertical-align:top;max-width:420px}}
.figs{{display:flex;flex-wrap:wrap;gap:24px;margin-top:20px}}figure{{margin:0}}figcaption{{margin-bottom:6px}}.cmp{{display:flex;gap:8px;align-items:flex-start}}.cmp img{{width:240px;border:1px solid var(--l);border-radius:12px;cursor:zoom-in}}.none{{width:240px;opacity:.6}}
dialog{{border:0;padding:0;background:#000;max-width:96vw;max-height:96vh}}dialog img{{max-height:96vh;max-width:96vw;display:block}}label{{display:block;margin:4px 0}}@media(max-width:800px){{body{{display:block}}nav{{position:static;height:auto}}.cmp img{{width:44vw}}}}</style>
<nav><strong>Design history</strong><p class="m">Before on the left, after on the right. Click a picture, then click again to flip.</p>
<label><input type="radio" name="s" value="" checked> Dark and light</label><label><input type="radio" name="s" value="dark"> Dark</label><label><input type="radio" name="s" value="light"> Light</label>{''.join(nav)}</nav>
<main>{''.join(body)}</main><dialog><img alt=""></dialog>
<script>document.querySelectorAll('[name=s]').forEach(r=>r.onchange=()=>document.querySelectorAll('figure').forEach(f=>f.hidden=r.value&&f.dataset.s!==r.value));
const d=document.querySelector('dialog'),big=d.firstChild;let set=[],i=0;document.querySelectorAll('.cmp img').forEach(m=>m.onclick=()=>{{set=[...m.parentNode.querySelectorAll('img')];i=set.indexOf(m);big.src=m.src;d.showModal()}});big.onclick=()=>{{i=(i+1)%set.length;big.src=set[i].src}};d.onclick=e=>{{if(e.target===d)d.close()}}</script>
'''


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == 'web':
        import_web(sys.argv[2])
    elif sys.argv[1:] == ['commits']:
        relink_commits()
    else:
        main()
