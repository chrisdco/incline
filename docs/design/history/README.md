# Design history

One place for how Incline looked, what changed, why, and how to go back.
Open [index.html](index.html) in a browser to compare any two versions.

| File | What it holds |
|---|---|
| `passes.json` | Every design pass: commits, pictures, references used, what moved where. The only file you write by hand |
| `screens.json` | Every app screen the camera visits, so none is forgotten |
| `index.html` | The viewer, built from the two files above. Don't edit it |
| `../screens/<folder>/` | The pictures: `<screen>[_page]_<dark or light>.webp` |

Website pages are listed in `web/e2e/catalogue.spec.ts`; its shots become a
folder here with `python scripts/design-history.py web <folder>`.

## The flow for a design pass

1. **Before.** `python scripts/design-shots.py docs/design/screens/before-<pass>`
   (sample data only, the pictures are committed). Name screens after the
   folder to shoot just those.
2. **References.** Read the index in [REFERENCES.md](../REFERENCES.md) and note
   the ones you use in the pass.
3. **Change**, one commit per screen or idea, so one can be undone alone.
4. **Account for it.** Anything a screen no longer shows gets a line under
   `moved`: what it was, where it is now. If it is gone on purpose, say why.
   "Cleaner" is not a reason. Don't re-add a thing only to fill a gap either:
   it goes where someone would look for it.
5. **After.** Same command into `after-<pass>`.
6. `python scripts/design-history.py` builds the viewer and fails when a
   picture or commit is missing, or something moved has no new home.

## Going back

- **One change:** find its commit in the viewer, then `git revert <commit>` on a
  branch. Passes are merged with rebase, so each commit stays on `main`; run
  `python scripts/design-history.py commits` after the merge to update the ids.
- **A whole pass:** `git revert <oldest>^..<newest>` with the pass's commits.
- **Only look:** `git show <commit>^:<file>` prints a file as it was before.
- Record the revert as its own pass, so the history stays true.
