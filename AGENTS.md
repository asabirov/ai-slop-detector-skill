# Rules for anything working in this repo

## Run the tests of what you changed

```bash
npm run verify     # both of the below, and the one script CI runs
npm test           # unit tests and fixtures
npm run lint:self  # the detector must pass its own rules
```

When parse code changes, also run `node scripts/bench.js`. It is not part of `npm test`.

## Test the function, not the process

One test per entry point proves the command line is wired. Every other
assertion calls the function directly.

An assertion taken through a subprocess costs about three orders of magnitude
more than the same assertion taken through a function call, and it proves
nothing the one wiring test has not already proved.

## Every suite has a per-test budget

A suite without one degrades where nobody is looking, and the first sign of it
is a timeout on a busy machine. Raising the budget to get a green run treats
the symptom and loses the signal.

Take `test`, `it` and `describe` from `scripts/lib/budget.js`, never straight
from `node:test`, and declare the budget as `{ timeout: ms }`. node's timeout
cancels a test that is awaiting something and cannot interrupt one that is
blocking the thread, so on its own it lets a slow synchronous test through.
The wrapper times each body as well, `describe` included, so a body over its
budget fails when it returns, synchronous work included.

The budget is measured, not interrupted, and it measures the body it was
given. A test that never returns is a hang rather than a budget breach; work
started and neither returned nor awaited is invisible to it; and the
`before`/`after` hooks carry no budget, only the tests they set up do.

## A test earns its place by failing first

Write the code, then the test, in the same change. Test-first is not the rule
here; watching the test fail before trusting it is.

The exception is a bug somebody reported. Write that test first and show it
failing, because that is the only thing proving the fix addresses what they hit
rather than something beside it.

## Prove by running, not by reading

A test asserting that a file contains the right string passes whether or not
the thing that string names actually works.

## The README is for people

Keep it a short human overview: what this is, how to run it, and how to check
that it works. Agent rules stay in `SKILL.md`, and rule detail stays in
`docs/`. Update the README only when it no longer tells people what they need
to know.

## A CLI rule change is tested both ways

A new or changed CLI rule needs a triggering case in a slop fixture, and every
`fixtures/clean.*` has to stay silent at paranoid. A clean fixture that starts
firing means the rule is too aggressive. Never edit a fixture to make a test
pass; that deletes the test.

## Every change to what the skill flags ships with examples

A rule's wording does not show what it now catches, or what it still lets
through. Show that in the pull request body. One case whose result changes —
silent before and flagged after, or flagged before and silent after — and a
similar case that reads the same both times.

Include a diff of the real output of the check, before and after. A summary is
not enough.

A CLI rule has a fixture, so run the check over it against each version of the
rule. An editorial rule has none. Run the review twice instead: once against the
rule text on the default branch, once against the branch's, each run a fresh
agent given only the page and the rule text. Diff the two results.

A fresh agent is not deterministic, so two runs may differ without any rule
change. If a diff line moves for this reason, say so.

## A release needs a conventional commit header

A merge to `main` cuts a release only when its squash commit header starts
with `feat:` or `fix:`. A plain title such as "Flag replies that echo the
preceding message" cuts nothing, and the work waits unreleased. Name the
squash commit with a conventional header when the change should ship.

To release work that already waits on `main`, merge a small PR with a `fix:`
or `feat:` header, as #101 and #137 did. Give the PR at least one changed
file. A PR with no changed file cannot pass the merge gate.

## A release renames the tags in the README

After each release, the release workflow opens a pull request that renames
the release tags in `README.md` (`.github/workflows/release.yml:59-107`,
`scripts/release-readme-tag.js:45-52`). Until that pull request merges, the
README tags name the last release that it covered. Its commit header starts
with `docs:`, so its merge cuts no release.
