/** One person holding the app. Finds things by what they can read, never by code names. */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const WAIT = 15_000;
/** The app draws these with its own error screens; a walk must never meet one. */
const BROKEN = ['Something went wrong', 'Still not working', 'Page not found'];

export class Person {
  #errors = [];

  constructor(page, base, out) {
    this.page = page;
    this.base = base;
    this.out = out;
    page.setDefaultTimeout(WAIT);
    page.on('pageerror', (e) => this.#errors.push([e.message.split('\n')[0], ...[...String(e.stack).matchAll(/at (?:async )?([\w.$ ]+) \(/g)].slice(0, 8).map((m) => m[1])].join(' < ')));
  }

  crashes() {
    return this.#errors;
  }

  async text() {
    return (await this.page.locator('body').innerText()).replace(/\s*\n+\s*/g, ' | ');
  }

  async shot(name) {
    mkdirSync(this.out, { recursive: true });
    await this.page.screenshot({ path: join(this.out, `${name}.png`) });
  }

  /** Open the app, or a screen in it: a cold start, like after it was killed. */
  async open(path = '/') {
    await this.page.goto(this.base + path);
    // The development warnings box covers the buttons at the bottom.
    await this.page.addStyleTag({ content: '#error-toast { display: none !important }' });
    await this.ready();
  }

  /** The logo animation lies over every cold start; nobody sees or taps through it. */
  async ready() {
    await this.page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 0 && !document.querySelector('[data-testid="splash"]'), null, { timeout: 60_000 });
  }

  async #find(what, { exact = false, timeout = WAIT } = {}) {
    const p = this.page;
    const places = [
      p.getByRole('button', { name: what, exact }), p.getByRole('checkbox', { name: what, exact }), p.getByRole('radio', { name: what, exact }),
      p.getByLabel(what, { exact }), p.getByPlaceholder(what, { exact }), p.getByText(what, { exact }),
    ];
    for (const end = Date.now() + timeout; Date.now() < end; await p.waitForTimeout(100)) {
      for (const place of places) {
        // The last one is on the screen in front; older screens stay underneath.
        for (let i = (await place.count()) - 1; i >= 0; i--) if (await place.nth(i).isVisible()) return place.nth(i);
      }
    }
    throw new Error(`could not find "${what}"`);
  }

  /** Topmost one on the screen in front, once nothing (splash, dialog) lies over it. */
  async #firstInFront(label) {
    const all = this.page.getByLabel(label, { exact: true });
    for (const end = Date.now() + WAIT; Date.now() < end; await this.page.waitForTimeout(100)) {
      for (let i = 0; i < (await all.count()); i++) {
        await all.nth(i).scrollIntoViewIfNeeded({ timeout: 400 }).catch(() => {});
        const reachable = await all.nth(i).evaluate((x) => {
          const at = x.getBoundingClientRect();
          let row = document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2);
          while (row && !row.contains(x)) row = row.parentElement;
          // What is on top here belongs to the same row, not to a screen or splash above it.
          return row != null && row.getBoundingClientRect().height < 120;
        });
        if (reachable) return all.nth(i);
      }
    }
    throw new Error(`"${label}" is covered`);
  }

  async see(what, options) {
    await this.#find(what, options);
    const all = await this.text();
    const broken = BROKEN.find((b) => all.includes(b) && b !== what);
    if (broken) throw new Error(`the app says "${broken}"`);
  }

  async dontSee(what) {
    if ((await this.text()).includes(what)) throw new Error(`"${what}" should not be on the screen`);
  }

  /** `first`: the topmost of several, e.g. set 1 of the first exercise. */
  async tap(what, { first = false, ...options } = {}) {
    let el = await this.#find(what, options);
    if (first) el = await this.#firstInFront(what);
    // The browser's tab bar lies over the top of a screen; a phone's does not.
    // Gone by the second try means the first one landed; what comes next is checked anyway.
    await el.click({ timeout: 1500 }).catch(() => el.evaluate((x) => x.click(), null, { timeout: 1500 }).catch(() => {}));
    await this.page.waitForTimeout(500);
  }

  async type(what, value, { first = false, exact = false } = {}) {
    let el = await this.#find(what, { exact });
    if (first) el = await this.#firstInFront(what);
    // A field on a screen that is still sliding in can't take the focus yet, and nobody types without a cursor.
    const until = Date.now() + WAIT;
    while (!(await el.evaluate((x) => (x.focus(), document.activeElement === x)))) {
      if (Date.now() > until) throw new Error(`"${what}" never took the focus${this.#errors.length ? `; the app threw: ${this.#errors[0]}` : ''}`);
      await this.page.waitForTimeout(50);
    }
    await this.page.keyboard.press('ControlOrMeta+A');
    await this.page.keyboard.type(value);
    await this.page.waitForTimeout(200);
    const now = await el.inputValue();
    if (now.replace(',', '.') !== value.replace(',', '.')) throw new Error(`typed "${value}" in "${what}", it holds "${now}"`);
  }

  async holds(what, value, options) {
    const found = await this.#find(what, options);
    const labelled = this.page.getByLabel(what, options).first();
    const now = await ((await labelled.count()) > 0 ? labelled : found).inputValue();
    if (now !== value) throw new Error(`"${what}" holds "${now}", expected "${value}"`);
  }

  /** Come back another day; counts from the last visit. Takes effect on the next `open`. */
  async daysLater(days) {
    await this.page.addInitScript((shift) => {
      const D = Date;
      globalThis.Date = class extends D {
        constructor(...a) {
          super(...(a.length ? a : [D.now() + shift]));
        }
        static now() {
          return D.now() + shift;
        }
      };
    }, days * 86_400_000);
  }

  /** `newAccount`: only what a stranger's account gets, instead of everything. */
  async signUp(name = 'Sam', { newAccount = false } = {}) {
    if (newAccount) await this.page.addInitScript(() => localStorage.setItem('walk-as', 'new-account'));
    await this.open();
    await this.see('Welcome to Incline', { timeout: 60_000 });
    await this.page.locator('input').first().fill(name);
    for (const step of ['Continue', 'Continue', 'Build muscle', 'Continue', ...(newAccount ? ['Start training'] : ['Skip', 'Not now'])]) await this.tap(step);
    await this.see(`train, ${name}`);
  }

  /** Straight into a bundled routine: 1 Full Body A, 2 Full Body B. */
  async start(routineId = 1) {
    await this.open(`/workout/${routineId}`);
    await this.tap('Start workout');
    await this.see('Duration');
  }

  /** Set `n` of the first exercise. */
  async log(n, weight, reps) {
    if (weight != null) await this.type(`Weight, set ${n}`, String(weight), { first: true });
    if (reps != null) await this.type(`Reps, set ${n}`, String(reps), { first: true });
    await this.tap(`Complete set ${n}`, { first: true });
  }

  async finish() {
    await this.tap('Finish', { exact: true });
    await this.tap('Finish & save');
    await this.see('Workout options');
    await this.page.waitForTimeout(400);
  }
}
