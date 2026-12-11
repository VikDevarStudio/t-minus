// t-minus time machine for Node apps. Zero dependencies.
//
// Moves the app's clock forward without changing the computer's clock, so a
// local copy can be checked at day 1, 7, 30 and 365 after launch.
//
//   node --require /path/to/clock.cjs server.js
//
// The offset is read from the file named in TMINUS_CLOCK_FILE (default
// .t-minus/clock in the folder the app starts in). The file holds a number of
// days, for example "30" or "0.5". Change the file while the app runs to jump
// again: the new offset applies within a quarter of a second, and the app keeps
// its in-memory state (sessions, caches), just like a server that stayed up.
// TMINUS_CLOCK_DAYS sets a fixed offset instead of the file.
//
// What moves: Date.now(), new Date() and Date() called without new.
// What doesn't: Intl.DateTimeFormat().format() called with no date, the HTTP
// Date header that Node's server adds, timers already scheduled with
// setTimeout/setInterval, time inside the database (SQLite datetime('now'),
// Postgres NOW()), and other processes. Run scheduled jobs by hand after each
// jump, and check database-side time separately.
//
// Two copies at different times need their own clock files: start each with
// its own TMINUS_CLOCK_FILE (and its own database copy).
// A missing, empty or non-numeric clock file means no shift, and the notice
// at start-up says so.

'use strict';
const fs = require('fs');
const path = require('path');

const RealDate = Date;
const realNow = RealDate.now.bind(RealDate);
const file = process.env.TMINUS_CLOCK_FILE || path.join(process.cwd(), '.t-minus', 'clock');
const fixed = process.env.TMINUS_CLOCK_DAYS;
const DAY = 86400000;

let cached = 0;
let checkedAt = 0;

function offsetMs() {
  if (fixed !== undefined && fixed !== '') return Number(fixed) * DAY || 0;
  const t = realNow();
  if (t - checkedAt > 250) {
    checkedAt = t;
    try {
      const days = Number(String(fs.readFileSync(file, 'utf8')).trim());
      cached = Number.isFinite(days) ? days * DAY : 0;
    } catch {
      cached = 0;
    }
  }
  return cached;
}

class ShiftedDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(realNow() + offsetMs());
    else super(...args);
  }

  static now() {
    return realNow() + offsetMs();
  }
}

// Calling Date() without new returns a string of the current time.
const DateProxy = new Proxy(ShiftedDate, {
  apply() {
    return new ShiftedDate().toString();
  },
});

globalThis.Date = DateProxy;

function startupProblem() {
  if (fixed !== undefined) return fixed.trim() === '' || !Number.isFinite(Number(fixed)) ? 'TMINUS_CLOCK_DAYS is empty or not a number' : '';
  let text;
  try { text = String(fs.readFileSync(file, 'utf8')).trim(); } catch { return 'no clock file at ' + file; }
  if (text === '') return 'the clock file ' + file + ' is empty';
  return Number.isFinite(Number(text)) ? '' : 'the clock file ' + file + ' does not hold a number';
}

if (process.env.TMINUS_CLOCK_QUIET !== '1') {
  const days = offsetMs() / DAY;
  const where = fixed !== undefined ? 'TMINUS_CLOCK_DAYS' : file;
  const problem = startupProblem();
  if (problem) console.error('[t-minus clock] %s, so app time is NOT shifted (0 days)', problem);
  else console.error('[t-minus clock] app time is shifted by %s day(s); edit %s to move it', days, where);
}
