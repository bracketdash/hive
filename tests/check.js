/* A few small test helpers, so each test file reads as a list of checks.
     const { check, eq, section, done } = require("./check.js").suite();
     eq("a corner has 3 neighbors", neighbors(4)[0].length, 3);
     check("solves the easy puzzle", solve(EASY) !== null);
     check("throws on nonsense", () => assert.throws(() => parse("?")));
     done();   // prints "12 passed, 0 failed" and fails the run if anything failed
   `npm test` runs every tests/*.test.js file with Node's test runner. */
"use strict";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const show = (x) => {
  try {
    return typeof x === "string" ? x : JSON.stringify(x);
  } catch (e) {
    return String(x);
  }
};

function suite() {
  const results = { passed: 0, failed: 0, failures: [] };
  let current = "";

  /** One check: `ok` is true or false, or a function that fails if it throws or returns false. */
  function check(name, ok, detail) {
    if (typeof ok === "function") {
      try {
        ok = ok() !== false;
      } catch (e) {
        detail = e.message;
        ok = false;
      }
    }
    const full = current ? current + ": " + name : name;
    if (ok) results.passed++;
    else {
      results.failed++;
      results.failures.push(full);
      console.log("FAIL " + full + (detail !== undefined ? ": " + show(detail) : ""));
    }
    return !!ok;
  }

  /** Check that `got` and `want` hold the same values. */
  const eq = (name, got, want) => check(name, same(got, want), { got, want });

  /** A group of checks under one heading; works for async groups too (`await section(…)`). */
  function section(name, fn) {
    const before = current;
    current = name;
    const fail = (e) => check("no errors", false, e && e.message);
    const end = () => {
      current = before;
    };
    try {
      const out = fn();
      if (out && typeof out.then === "function") return out.catch(fail).finally(end);
      end();
      return out;
    } catch (e) {
      fail(e);
      end();
    }
  }

  /** Print "N passed, M failed" and fail the run if anything failed. */
  function done(extra) {
    console.log(`${results.passed} passed, ${results.failed} failed` + (extra ? ` (${extra})` : ""));
    if (results.failed) process.exitCode = 1;
    return results;
  }

  return { check, eq, same, section, done, results };
}

module.exports = { suite, same };
