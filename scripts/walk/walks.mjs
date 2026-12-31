import { fakeFriends } from '../../web/src/lib/demo/friends.mjs';

/**
 * The walks. Each is one person doing one thing from start to end; the name is
 * what docs/flows points at (`walk: name`). Keep them few and whole: the many
 * small cases belong in the tests, where they take milliseconds.
 */
export const WALKS = {
  /** Someone else's side is played by web/src/lib/demo/friends.mjs. */
  async friends(me) {
    await me.signUp();
    await me.page.addInitScript(`globalThis.walkServer = (${fakeFriends})(false)`);
    await me.open('/profile');
    await me.tap('Friends');
    await me.see('Train with friends');
    await me.shot('off');
    await me.tap('Turn on Friends');
    await me.see('Requests');
    await me.see('Share your username');
    await me.shot('on');
    await me.tap('Following');
    await me.tap('Find people');
    await me.see('Share your username');
    await me.tap('Requests');
    await me.see('wants to follow you');
    await me.shot('requests');
    await me.tap('Accept Mia Holt');
    await me.see('No requests');
    await me.tap('Go back');
    await me.type('Name or @username', 'le');
    await me.see('Leo Brandt');
    await me.shot('search');
    await me.tap('Open profile');
    await me.see('Legs twice a week');
    await me.see('shares workouts with followers');
    if ((await me.page.locator('img[src^="data:image/svg"]').count()) < 2) throw new Error('no photo and banner on the profile');
    await me.shot('before');
    await me.tap('Follow, Leo Brandt');
    await me.see('100 kg × 5');
    await me.shot('following');
    await me.tap('Leg day by Leo Brandt, 1d ago. Open workout', { exact: true });
    await me.see('Leo’s Calf Raise');
    await me.tap('Go back');
    await me.see('100 kg × 5');
    await me.tap('Go back');
    await me.type('Name or @username', 'mia');
    await me.tap('Ask to follow, Mia Holt');
    await me.see('Requested');
    await me.shot('asked');
    await me.open('/privacy');
    await me.see('Friends is off');
    await me.open('/people/nobody_here');
    await me.see('Turn it on to see profiles');
    await me.shot('while-off');
    await me.tap('Open Friends');
    await me.see('Train with friends');
  },

  /** Friends' workouts on Home, offline too, and hiding one of mine. */
  async 'friends-feed'(me) {
    await me.signUp();
    await me.page.addInitScript(`{
      const server = (${fakeFriends})(true);
      server('social_follow', { p_handle: 'leo.lifts' });
      globalThis.walkServer = (fn, args) => { if (localStorage.getItem('walk-offline')) throw new Error('offline'); if (fn === 'social_my_counts' && localStorage.getItem('walk-liked')) return Object.fromEntries(args.p_ids.map((id) => [id, { likes: 2, comments: 1 }])); return server(fn, args); };
    }`);
    await me.open();
    await me.see('Leo Brandt');
    await me.shot('home');
    await me.start();
    await me.log(1, 40);
    await me.tap('Finish', { exact: true });
    await me.tap('Finish & save');
    await me.see('Followers can see this');
    await me.shot('summary');
    await me.tap('Followers can see this. Change');
    await me.shot('who-sees');
    await me.tap('Only me');
    await me.see('Not shared with friends');
    await me.tap('Done', { exact: true });
    await me.see('Leo Brandt');
    await me.see('You');
    await me.shot('all');
    // A like: on the card, on the workout's page, and taken back and given again.
    await me.tap('Like Leg day by Leo Brandt, 3 likes', { exact: true });
    await me.see('Liked Leg day by Leo Brandt, 4 likes');
    await me.shot('liked');
    await me.tap('Leg day by Leo Brandt, 1d ago. Open workout', { exact: true });
    await me.see('Leo’s Calf Raise');
    await me.see('Liked Leg day by Leo Brandt, 4 likes');
    await me.shot('workout');
    await me.tap('Liked Leg day by Leo Brandt, 4 likes', { exact: true });
    await me.see('Like Leg day by Leo Brandt, 3 likes');
    await me.tap('Like Leg day by Leo Brandt, 3 likes', { exact: true });
    await me.tap('Go back');
    await me.tap('Mine', { exact: true });
    await me.dontSee('Leo Brandt');
    await me.tap('Following', { exact: true });
    await me.see('Leo Brandt');
    await me.shot('following');
    await me.page.evaluate(() => localStorage.setItem('walk-offline', '1'));
    await me.open();
    await me.see('refresh your friends');
    await me.see('Leo Brandt');
    // Offline: the tap stays, also after closing the app.
    await me.tap('Liked Leg day by Leo Brandt, 4 likes', { exact: true });
    await me.see('Like Leg day by Leo Brandt, 3 likes');
    await me.open();
    await me.see('Like Leg day by Leo Brandt, 3 likes');
    await me.shot('offline');
    await me.tap('Leg day by Leo Brandt, 1d ago. Open workout', { exact: true });
    await me.see('load every set');
    await me.shot('workout-offline');
    await me.page.evaluate(() => (localStorage.removeItem('walk-offline'), localStorage.setItem('walk-liked', '1')));
    await me.open();
    await me.tap('All', { exact: true });
    await me.tap('2 likes. See who');
    await me.see('Mia Holt');
    await me.shot('who-liked');
    // Comments under my own workout: turned off for this one, and on again.
    await me.open();
    await me.tap('1 comment on your');
    await me.see('None yet.');
    await me.tap('Comment settings');
    await me.tap('Turn off for this workout');
    await me.see('You turned comments off for this workout');
    await me.shot('comments-off');
    await me.tap('Comment settings');
    await me.tap('Turn on for this workout');
    await me.see('None yet.');
  },

  /** Save a friend's workout as a routine of mine, look at it, save it again, and lose the name when they are blocked. */
  async 'save-workout'(me) {
    await me.signUp();
    await me.page.addInitScript(`{ const server = (${fakeFriends})(true); server('social_follow', { p_handle: 'leo.lifts' });
      if (localStorage.getItem('walk-blocked')) server('social_block', { p_handle: 'leo.lifts' });
      globalThis.walkServer = (fn, args) => (fn === 'social_workout' && localStorage.getItem('walk-unshared') ? null : server(fn, args)); }`);
    const look = '/people/save/00000000-0000-4000-8000-000000000000';
    await me.open();
    await me.tap('Leg day by Leo Brandt, 1d ago. Open workout', { exact: true });
    await me.see('Leo’s Calf Raise');
    await me.shot('button');
    await me.tap('Save as routine');
    await me.see('2 warm-up + 4 × 3–7 · 3 min rest');
    await me.see('superset');
    await me.see('New: added to your exercises');
    await me.shot('look');
    await me.tap('Save with 2 new exercises');
    await me.see('Start workout');
    await me.see('@leo.lifts');
    await me.shot('routine');
    await me.open(look);
    await me.see('You have this already');
    await me.see('Save another');
    if ((await me.page.getByPlaceholder('e.g. Push day').inputValue()) !== 'Leg day (Leo 2)') throw new Error('the second one has no name of its own');
    await me.shot('again');
    await me.open('/workouts');
    await me.see('From @leo.lifts');
    await me.shot('list');
    // They stop sharing it: nothing to save, and mine stays.
    await me.page.evaluate(() => localStorage.setItem('walk-unshared', '1'));
    await me.open(look);
    await me.see('No longer shared');
    await me.page.evaluate(() => localStorage.setItem('walk-blocked', '1'));
    await me.open('/workouts');
    await me.see('Leg day');
    await me.dontSee('From @leo.lifts');
  },

  /** Nora asks to coach, and I decide what she can do. */
  async coach(me) {
    await me.signUp();
    await me.page.addInitScript(`globalThis.walkServer = (${fakeFriends})(true)`);
    await me.open('/settings');
    await me.tap('Nora wants to coach you');
    await me.see('Choose what Nora can do');
    await me.see('Nora sees your routines and plan. You decide on each change');
    await me.shot('invite');
    await me.tap('Message you');
    await me.tap('Accept', { exact: true });
    await me.see('Nora, your coach');
    await me.see('Sees your training. Can write to you');
    // The second one can ask, but has to wait for the first to stop.
    await me.tap('Dana wants to coach you');
    await me.see('You can have one coach at a time');
    await me.shot('second');
    await me.tap('Open Nora');
    await me.see('Your coach since');
    await me.tap('Suggest changes');
    await me.shot('yours');
    await me.tap('Go back');
    await me.tap('Go back');
    await me.see('Can suggest changes and write to you');
  },

  /** A suggestion for a routine I made: on Home, looked at, partly applied, undone, applied, and used in the workout. */
  async 'coach-suggestion'(me) {
    const routine = '0000000a-0000-4000-8000-000000000000';
    await me.signUp();
    await me.page.addInitScript((routine) => {
      // The next id the app makes is the routine's, so Nora can name it.
      const real = crypto.randomUUID.bind(crypto);
      crypto.randomUUID = () => (globalThis.nextIsRoutine ? ((globalThis.nextIsRoutine = false), routine) : real());
      const row = (id, name, more) => ({ id, ref: null, name, make: { muscle: 'back', equipment: 'bodyweight', pattern: null, category: null, compound: false }, sets: 3, repsMin: 8, repsMax: 12, restSeconds: 90, warmupSets: 0, notes: '', kg: null, ...more });
      const keep = (s) => localStorage.setItem('walk-suggestion', JSON.stringify(s));
      const one = () => JSON.parse(localStorage.getItem('walk-suggestion') ?? 'null');
      const added = row('0000000b-0000-4000-8000-000000000000', 'Band pull-apart', { sets: 2, repsMin: 15, repsMax: 15, kg: 20 });
      globalThis.suggest = (target, title, id = '0000000c-0000-4000-8000-000000000000') => keep({ id, from_name: 'Nora Lind', target, title, reason: 'Your shoulders do little on pull days. Two light sets at the end fix that.', body: { routine: target, name: title, before: [], after: [added] }, total: 1, status: 'open', taken: 0, answer: null, seen_at: null, created_at: new Date(Date.now() - 86_400_000).toISOString() });
      globalThis.walkServer = (fn, args) => {
        if (localStorage.getItem('walk-offline')) throw new Error('offline');
        const s = one();
        if (fn === 'coach_links') return [{ id: '0000000f-0000-4000-8000-000000000000', from_name: 'Nora Lind', status: 'active', scopes: ['view_training', 'edit_plans'], answered_at: new Date(Date.now() - 20 * 86_400_000).toISOString() }];
        if (fn === 'coach_suggestions') return s ? [s] : [];
        if (fn !== 'coach_suggestion_answer') return null;
        if (args.p_status === 'seen') keep({ ...s, seen_at: new Date().toISOString() });
        else keep({ ...s, seen_at: new Date().toISOString(), status: args.p_status, taken: args.p_taken, answer: args.p_answer });
        return one().status;
      };
    }, routine);
    await me.open('/template/new');
    await me.type('e.g. Push Day', 'Back day', { exact: true });
    await me.tap('Add', { exact: true });
    await me.type('Search', 'pull-up');
    await me.tap('Pull-Up');
    await me.see('Exercises (1)');
    await me.page.evaluate(() => { globalThis.nextIsRoutine = true; });
    await me.tap('Create routine');
    await me.see('Routine created');
    await me.page.evaluate((routine) => globalThis.suggest(routine, 'Back day'), routine);
    await me.open();
    await me.see('Nora suggests 1 change');
    await me.shot('home');
    await me.tap('Nora suggests 1 change');
    await me.see('Changes to Back day');
    await me.see('Band pull-apart');
    await me.see('Stays the same');
    await me.shot('look');
    // Left out, nothing is left to apply.
    await me.tap('Band pull-apart');
    await me.dontSee('Apply 1 change');
    await me.shot('none');
    await me.tap('Band pull-apart');
    // Offline: it is applied here, and Nora hears later.
    await me.page.evaluate(() => localStorage.setItem('walk-offline', '1'));
    await me.tap('Apply 1 change');
    await me.see('Back day changed');
    await me.shot('applied');
    await me.tap('Undo');
    await me.see('Nora suggests 1 change');
    await me.tap('Nora suggests 1 change');
    await me.tap('Apply 1 change');
    await me.see('Back day changed');
    await me.page.evaluate(() => localStorage.removeItem('walk-offline'));
    await me.open();
    await me.page.waitForTimeout(1500);
    const status = await me.page.evaluate(() => JSON.parse(localStorage.getItem('walk-suggestion')).status);
    if (status !== 'applied') throw new Error(`Nora hears "${status}"`);
    await me.dontSee('Nora suggests');
    // Again from an old link: it says what happened.
    await me.open('/coach/suggestion/0000000c-0000-4000-8000-000000000000');
    await me.see('You applied this');
    await me.open('/workouts');
    await me.tap('Back day');
    await me.see('Duration');
    await me.see('Aim for 20 kg × 15');
    await me.shot('workout');
    await me.tap('Why?');
    await me.see('Why 20 kg?');
    await me.shot('why');
    // The routine is gone by the time I look: hers can be saved as a new one.
    await me.page.evaluate(() => globalThis.suggest('0000000d-0000-4000-8000-000000000000', 'Leg day', '0000000e-0000-4000-8000-000000000000'));
    await me.open();
    await me.tap('Not now');
    await me.tap('Nora suggests 1 change to Leg day');
    await me.see('Leg day isn’t in your routines any more');
    await me.shot('gone');
    await me.tap('No thanks');
    await me.see('Nothing was added');
    // Her page keeps what became of each.
    await me.open('/coach/0000000f-0000-4000-8000-000000000000');
    await me.see('Kept yours');
    await me.shot('your-coach');
  },

  /** Read, like, answer, write, leave halfway, write offline, report and delete under a friend's workout. */
  async comments(me) {
    await me.signUp();
    await me.page.addInitScript(`{
      const server = (${fakeFriends})(true);
      server('social_follow', { p_handle: 'leo.lifts' });
      globalThis.walkServer = (fn, args) => {
        if (localStorage.getItem('walk-offline')) throw new Error('offline');
        if (fn === 'comments_add' && localStorage.getItem('walk-gone')) return 'gone';
        return server(fn, args);
      };
    }`);
    const box = () => me.page.getByPlaceholder('Add a comment');
    await me.open();
    await me.tap('2 comments on Leg day by Leo Brandt', { exact: true });
    await me.see('That last squat set looked heavy');
    await me.see('Everyone who can see this workout');
    await me.shot('open');
    await me.tap('Like comment by Mia Holt, 2 likes', { exact: true });
    await me.see('Liked comment by Mia Holt, 3 likes');
    await me.tap('Reply to Leo Brandt');
    await me.see('Replying to Leo Brandt');
    await box().fill('Nine hours, noted.');
    await me.shot('answering');
    await me.tap('Send', { exact: true });
    await me.see('Nine hours, noted.');
    await me.dontSee('Waiting to send');
    // Left halfway: still there, also after closing the app.
    await box().fill('Half a thought');
    await me.tap('Go back');
    await me.see('3 comments on Leg day by Leo Brandt');
    await me.open();
    await me.tap('comments on Leg day by Leo Brandt');
    if ((await box().inputValue()) !== 'Half a thought') throw new Error('the half-written comment is gone');
    // Offline: it waits, also after closing the app.
    await me.page.evaluate(() => localStorage.setItem('walk-offline', '1'));
    await box().fill('Written in the basement');
    await me.tap('Send', { exact: true });
    await me.see('Waiting to send');
    await me.shot('waiting');
    await me.open();
    await me.tap('comments on Leg day by Leo Brandt');
    await me.see('Written in the basement');
    await me.see('Waiting to send');
    // Back online, but the workout is gone by then: said on Home, and the words are still there.
    await me.page.evaluate(() => (localStorage.removeItem('walk-offline'), localStorage.setItem('walk-gone', '1')));
    await me.open();
    await me.tap('Like Leg day by Leo Brandt, 3 likes', { exact: true });
    await me.see('A comment of yours wasn');
    await me.shot('not-sent');
    await me.tap('See why');
    await me.see('Not sent. This workout isn');
    await me.shot('refused');
    await me.page.evaluate(() => localStorage.removeItem('walk-gone'));
    await me.tap('Try again', { exact: true });
    await me.dontSee('Not sent.');
    await me.see('Written in the basement');
    // What is behind the three dots.
    await me.tap('More for this comment by Mia Holt');
    await me.see('Block Mia Holt');
    await me.shot('menu');
    await me.tap('Report', { exact: true });
    await me.tap('Spam', { exact: true });
    await me.page.waitForTimeout(400);
    await me.shot('report');
    await me.tap('Send report');
    await me.dontSee('That last squat set looked heavy');
    await me.see('Comment not available');
    await me.shot('missing');
  },

  async 'first-workout'(me) {
    await me.signUp();
    await me.see('No workouts yet');
    await me.dontSee("What's new");
    await me.shot('home');
    await me.tap('Start workout');
    await me.log(1);
    await me.see('That set has no weight yet');
    await me.shot('no-weight');
    await me.log(2, 40);
    await me.tap('Finish', { exact: true });
    await me.see('You completed 2 of 9 sets, 7 still open');
    await me.tap('Finish & save');
    await me.see('First record');
    await me.see('Workout options');
    await me.see('40 kg × 5');
    await me.shot('summary');
    await me.tap('Done', { exact: true });
    await me.see('1 of 4 this week');
    await me.shot('home-after');
    await me.open('/progress');
    await me.see('1 workout');
    await me.dontSee('0 by then');
  },

  async 'finished-exercise'(me) {
    await me.signUp();
    await me.start();
    for (const n of [1, 2, 3]) await me.log(n, 40);
    await me.tap('Barbell Back Squat, done');
    await me.see('3/3');
    await me.tap('Close Barbell Back Squat');
    await me.see('Barbell Back Squat, done');
    await me.shot('closed');
  },

  async 'killed-halfway'(me) {
    await me.signUp();
    await me.start();
    await me.log(1, '42,5', 6);
    // The browser's database writes slower than a phone's.
    await me.page.waitForTimeout(2500);
    await me.open();
    await me.see('Resume your workout?');
    await me.tap('Resume', { exact: true });
    await me.see('Sets');
    await me.holds('Weight, set 1', '42.5');
    await me.holds('Reps, set 1', '6');
    await me.see('1/9');
    await me.see('remaining');
    await me.shot('back');
  },

  /** Left the gym without tapping Finish: the app asks, and closes nothing by itself. */
  async 'left-open'(me) {
    await me.signUp();
    await me.start();
    await me.log(1, 40);
    // The browser's database writes slower than a phone's.
    await me.page.waitForTimeout(2500);
    await me.daysLater(1);
    await me.open();
    await me.see('Still training?');
    await me.see('yesterday at');
    await me.dontSee('Resume your workout?');
    await me.shot('asked');
    await me.tap('Keep going');
    await me.see('1/9');
    await me.open();
    await me.tap('Finish at my last set');
    await me.see('Finish workout?');
    await me.tap('Finish & save');
    await me.see('It was left open');
    await me.see('Workout options');
    await me.dontSee('24h');
    await me.shot('summary');
  },

  /** Starting another workout offers to keep the one still open. */
  async 'start-over-open'(me) {
    await me.signUp();
    await me.start();
    await me.log(1, 40);
    await me.page.waitForTimeout(2500);
    await me.open('/workout/2');
    await me.tap('Start workout');
    await me.see('has 1 set done');
    await me.shot('asked');
    await me.tap('Finish and save it');
    await me.tap('Finish & save');
    await me.see('Workout options');
  },

  /** A weight step of their own for one exercise. */
  async 'weight-step'(me) {
    await me.signUp();
    await me.start();
    await me.tap('Barbell Back Squat options');
    await me.see('Weight step');
    await me.tap('1 kg', { exact: true });
    await me.shot('options');
  },

  async 'next-workout'(me) {
    await me.signUp();
    for (const routine of [1, 2]) {
      await me.start(routine);
      await me.log(1, 40);
      await me.finish();
    }
    await me.open();
    await me.see('Best set');
    await me.see('40 kg × 5');
    await me.see('Preview Full Body A');
    await me.shot('home');
  },

  /** A tired day: the weights Home promises are the ones in the sets, and Undo takes it all back. */
  async 'go-lighter'(me) {
    await me.signUp();
    await me.dontSee('Go lighter');
    for (const routine of [1, 2]) {
      await me.start(routine);
      await me.log(1, 40);
      await me.finish();
    }
    await me.open();
    await me.shot('home');
    await me.tap('Tired? Go lighter');
    await me.see('Lighter today');
    await me.see('37.5 kg');
    await me.dontSee('Tired? Go lighter');
    await me.dontSee('Half the sets');
    await me.shot('lighter');
    await me.tap('Undo', { exact: true });
    await me.see('Tired? Go lighter');
    await me.dontSee('Lighter today');
    await me.tap('Tired? Go lighter');
    // Closed and opened again: the choice holds for today.
    await me.open();
    await me.see('Lighter today');
    await me.tap('Start workout');
    await me.see('Duration');
    await me.holds('Weight, set 1', '37.5');
    await me.shot('workout');
    // With the workout open there is nothing left to choose.
    await me.open();
    await me.tap('Not now').catch(() => {});
    await me.dontSee('Undo');
    await me.shot('during');
  },

  /** The phone keeps the app open overnight; the plan and the date must move on. */
  async overnight(me) {
    await me.signUp();
    await me.start();
    await me.log(1, 40);
    await me.finish();
    await me.tap('Done', { exact: true });
    await me.see('1 of 4 this week');
    const day = (add) => new Date(Date.now() + add * 86_400_000).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    await me.see(day(0));
    await me.page.evaluate(() => {
      const real = Date.now;
      const D = Date;
      const shift = 86_400_000;
      globalThis.Date = class extends D {
        constructor(...a) {
          super(...(a.length ? a : [real() + shift]));
        }
        static now() {
          return real() + shift;
        }
      };
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await me.see(day(1));
    await me.shot('next-day');
  },

  async 'nothing-logged'(me) {
    await me.signUp();
    await me.tap('Start an empty workout');
    await me.see('No exercises yet');
    await me.tap('Finish', { exact: true });
    await me.see('Complete at least one set to save this workout');
    await me.tap('Keep logging');
    await me.tap('Discard workout');
    await me.see('Discard workout?');
    await me.tap('Discard', { exact: true });
    await me.see('No workouts yet');
  },

  async 'add-exercise'(me) {
    await me.signUp();
    await me.tap('Start an empty workout');
    await me.tap('Add exercise');
    await me.type('Search', 'hammer curlz');
    await me.tap('Hammer Curl', { exact: true });
    await me.see('0/1');
    await me.log(1, 12.5);
    await me.see('That set has no reps yet');
    await me.shot('no-reps');
  },

  async 'make-routine'(me) {
    await me.signUp();
    await me.open('/template/new');
    await me.tap('Create routine');
    await me.see('Add a name');
    await me.type('e.g. Push Day', 'My pull day', { exact: true });
    await me.tap('Add', { exact: true });
    await me.type('Search', 'pull-up');
    await me.tap('Pull-Up');
    await me.see('Exercises (1)');
    await me.shot('routine');
    await me.tap('Create routine');
    await me.see('Routine created');
    await me.open('/workouts');
    await me.see('My pull day');
  },

  async 'fix-afterwards'(me) {
    await me.signUp();
    await me.start();
    await me.log(1, 400);
    await me.finish();
    await me.tap('Edit workout');
    await me.type('Weight, set 1', '40', { first: true });
    await me.shot('edit');
    await me.tap('Done', { exact: true });
    await me.open('/summary/1');
    await me.see('200');
    await me.dontSee('400');
    await me.tap('Workout options');
    await me.tap('Delete workout');
    await me.see('Delete workout?');
    await me.tap('Delete', { exact: true });
    await me.open();
    await me.see('No workouts yet');
  },

  async pounds(me) {
    await me.signUp();
    await me.start();
    await me.log(1, 100);
    await me.finish();
    await me.open('/settings');
    await me.tap('lb', { exact: true });
    await me.open('/summary/1');
    await me.see('220.5');
    await me.dontSee('100 kg');
    await me.shot('summary');
  },

  async 'body-weight'(me) {
    await me.signUp();
    await me.open('/bodyweight');
    await me.tap('Log bodyweight');
    await me.shot('empty');
    await me.type('0', '82,4');
    await me.tap('Save');
    await me.open('/bodyweight');
    await me.see('82.4');
    await me.shot('logged');
  },

  /** Started from a home screen widget with the app closed: Done still leads Home. */
  async 'from-widget'(me) {
    await me.signUp();
    await me.open('/start?routine=1');
    await me.see('Duration');
    await me.log(1, 40);
    await me.finish();
    await me.tap('Done', { exact: true });
    await me.see('1 of 4 this week');
    // The app opened straight into the workout, so Home asks its launch questions only now.
    await me.page.waitForTimeout(1000);
    await me.dontSee('Resume your workout?');
    await me.shot('home');
  },

  /** Leaving by accident loses nothing; leaving on purpose leaves nothing behind. */
  async 'leave-routine'(me) {
    await me.signUp();
    await me.open('/workouts');
    await me.tap('New routine');
    await me.type('e.g. Push Day', 'My pull day', { exact: true });
    await me.tap('Add', { exact: true });
    await me.type('Search', 'pull-up');
    await me.tap('Pull-Up');
    await me.see('Exercises (1)');
    await me.page.goBack();
    await me.see('Discard this routine?');
    await me.shot('asked');
    await me.tap('Keep editing');
    await me.holds('e.g. Push Day', 'My pull day', { exact: true });
    await me.see('Exercises (1)');
    await me.page.goBack();
    await me.tap('Discard', { exact: true });
    await me.see('New routine');
    await me.dontSee('Exercises (1)');
    await me.open('/workouts');
    await me.dontSee('My pull day');
  },

  /** The machine in front of them is not in the list. */
  async 'new-exercise'(me) {
    await me.signUp();
    await me.start();
    await me.log(1, 40);
    await me.tap('Add exercise');
    await me.type('Search', 'Zorblax Press');
    await me.see('No exercises found');
    await me.tap('Create custom exercise');
    await me.holds('e.g. Seated Leg Curl', 'Zorblax Press');
    await me.tap('Create exercise', { exact: true });
    await me.see('Duration');
    await me.see('Zorblax Press');
    await me.see('1/10');
    await me.shot('added');
    await me.open();
    await me.open('/exercises');
    await me.type('Search', 'Zorblax');
    await me.see('Zorblax Press');
    await me.open('/template/new');
    await me.tap('Add', { exact: true });
    await me.type('Search', 'Zorblax Row');
    await me.tap('Create custom exercise');
    await me.tap('Create exercise', { exact: true });
    await me.see('Exercises (1)');
    await me.see('Zorblax Row');
  },

  /** A week of training on a plan, then life changes and the plan with it. */
  async 'change-plan'(me) {
    const weekday = (add) => new Date(Date.now() + add * 86_400_000).toLocaleDateString('en-US', { weekday: 'short' });
    const assign = async (day, routine) => {
      await me.tap(`Assign routine for ${day}`);
      await me.see('Choose routine');
      await me.tap(routine);
      await me.page.waitForTimeout(500);
    };
    const train = async () => {
      await me.tap('Start workout');
      await me.see('Duration');
      await me.log(1, 40);
      await me.finish();
    };
    await me.signUp();
    await me.open('/program/edit/new');
    await me.type('e.g. Strength block', 'My block');
    await assign(weekday(0), 'Full Body A');
    await assign(weekday(1), 'Full Body B');
    await me.tap('Apply week 1 to all');
    await me.see('Week 1 applied to all weeks');
    await me.tap('Save plan');
    await me.see('Plan saved');
    await me.open('/workouts');
    await me.tap('Plans', { exact: true });
    await me.tap('My block');
    await me.tap('Start this plan');
    await me.tap('Start today');
    await me.see('Active plan');
    await me.shot('started');

    await me.open();
    await me.see('Full Body A');
    await me.see('Week 1 of 4');
    await me.dontSee('Go lighter');
    await train();
    await me.daysLater(1);
    await me.open();
    await me.see('Full Body B');
    await train();

    await me.daysLater(6);
    await me.open();
    await me.see('Week 2 of 4');
    await me.see('Full Body A');
    await me.shot('week-2');
    await me.tap('Tired? Go lighter');
    await me.see('37.5 kg');
    await me.tap('Half the sets today');
    await me.page.waitForTimeout(800);
    await me.dontSee(', about');
    await me.shot('half-the-sets');
    await me.tap('Undo', { exact: true });
    await me.see('Tired? Go lighter');
    await me.see(', about');
    await me.open('/workouts');
    await me.tap('Plans', { exact: true });
    await me.tap('My block');
    await me.see('2/8');
    await me.tap('Edit plan');
    await me.tap('W2', { exact: true });
    await assign(weekday(0), 'Full Body B');
    await me.shot('changed');
    await me.open();
    await me.see('Full Body B');
    await me.see('Week 2 of 4');
    await me.open('/workouts');
    await me.tap('Plans', { exact: true });
    await me.tap('My block');
    await me.see('2/8');
    await me.shot('after');
  },

  /** AI is the owner's alone: a new account never meets it, in any screen. */
  async 'no-ai'(me) {
    const clean = async (where) => {
      const hit = (await me.text()).match(/.{0,40}(\bAI\b|\bAsk (?!first)|Claude|ChatGPT).{0,40}/);
      if (hit) throw new Error(`${where} mentions AI: "${hit[0]}"`);
    };
    await me.signUp('Sam', { newAccount: true });
    await clean('Home');
    await me.start();
    await me.log(1, 40);
    await me.finish();
    await clean('the summary');
    for (const path of ['/', '/workouts', '/progress', '/profile', '/settings', '/health', '/exercise/1', '/template/1', '/changelog', '/muscle-distribution', '/notifications']) {
      await me.open(path);
      await me.page.waitForTimeout(1200);
      await clean(path);
    }
    await me.shot('last');
  },

  /** The same account, arriving by an old link or a shortcut. */
  async 'no-ai-links'(me) {
    await me.signUp('Sam', { newAccount: true });
    for (const path of ['/ai', '/ai-settings', '/ai-consent', '/ai-memory', '/ai-limit', '/ai-data-use', '/plan-builder', '/connect-ai']) {
      await me.open(path);
      await me.see("on for your account");
    }
    await me.shot('off');
  },

  // Every screen opens for someone who has done one workout, with no error.
  'screens-1': (me) => openAll(me, SCREENS.filter((_, i) => i % 3 === 0)),
  'screens-2': (me) => openAll(me, SCREENS.filter((_, i) => i % 3 === 1)),
  'screens-3': (me) => openAll(me, SCREENS.filter((_, i) => i % 3 === 2)),
};

async function openAll(me, paths) {
  await me.signUp();
  await me.start();
  await me.log(1, 40);
  await me.finish();
  for (const path of paths) {
    await me.open(path);
    await me.page.waitForTimeout(500);
    const text = await me.text();
    for (const bad of ['Something went wrong', 'Page not found', 'Unmatched Route', 'undefined', 'NaN', '[object']) {
      if (text.includes(bad)) throw new Error(`${path} shows "${bad}"`);
    }
    if (me.crashes().length > 0) throw new Error(`${path}: ${me.crashes()[0]}`);
    await me.shot(path.replace(/\W+/g, '_') || 'home');
  }
}

/** Not here: /messages, /inbox, /ai-limit and /access-paused need an account. */
const SCREENS = [
  '/workouts', '/progress', '/profile', '/ask', '/exercises', '/settings', '/appearance', '/notifications', '/privacy', '/ai-settings', '/ai-data-use',
  '/ai-memory', '/connect-ai', '/changelog', '/feedback', '/health', '/gyms', '/import', '/export', '/calculators', '/calculator',
  '/calendar', '/measurements', '/log-measurement', '/milestones', '/muscle-distribution', '/records', '/progress-photos', '/plan-builder', '/deload',
  '/report/week', '/report/month', '/edit-profile', '/program/1', '/program/edit/1', '/workout/1', '/template/1', '/exercise/1', '/summary/1', '/edit-workout/1', '/share/1', '/share/week',
  '/share/month',
];
