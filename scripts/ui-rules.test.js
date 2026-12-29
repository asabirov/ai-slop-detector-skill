'use strict';

const { describe, it, before } = require('./lib/budget');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { detect, kindForPath } = require('./detect');
const { parse } = require('./lib/html');
const { growthLimit } = require('./lib/timing');
const { RULES } = require('./rules');

const fixtures = path.join(__dirname, '..', 'fixtures');
function scan(content, file = 'sample.html') {
  return detect(content, { level: 4, kind: kindForPath(file), ext: path.extname(file).slice(1) });
}
function ids(content, file) { return scan(content, file).findings.map((finding) => finding.rule); }
function has(content, rule, file) { assert.ok(ids(content, file).includes(rule), `Expected ${rule} in ${file || 'HTML'}`); }
function lacks(content, rule, file) { assert.ok(!ids(content, file).includes(rule), `Unexpected ${rule} in ${file || 'HTML'}`); }
function spans(content, rule) { return scan(content).findings.filter((finding) => finding.rule === rule).map((finding) => finding.span); }

const rules = [
  'gradient-text', 'ai-gradient', 'glow-shadow', 'glassmorphism', 'nested-cards',
  'bounce-easing', 'accent-bar', 'pill-radius', 'big-number-stat', 'emoji-icon',
  'family-ceiling', 'stock-display-face', 'mono-uppercase-label', 'accent-budget',
  'hairline-grid', 'double-edge', 'button-drift', 'everything-centred', 'stock-palette',
  'middot-two-facts',
];

describe('redundant UI copy', { timeout: 1000 }, () => {
  const names = ['multiword-control', 'inset-accent-marker', 'repeated-field-caption',
    'restated-status-badge', 'marker-explainer', 'restated-control-period',
    'restated-table-count', 'context-noun-control', 'restated-title-subline',
    'placeholder-names-entity', 'prototype-explainer', 'repeated-text-button', 'verbose-help-text'];
  const hits = (html, name) => RULES.find((rule) => rule.id === name).test(parse(html, { ext: 'html' }));
  for (const name of names) {
    it(`${name} flags its positive fixture and leaves its negative fixture silent`, { timeout: 1000 }, () => {
      assert.ok(hits(fs.readFileSync(path.join(fixtures, 'slop-ui-redundant-copy.html'), 'utf8'), name).length);
      assert.deepEqual(hits(fs.readFileSync(path.join(fixtures, 'near-miss-ui-redundant-copy.html'), 'utf8'), name), []);
    });
  }
  it('reports the two Connect Stripe help lines from apliteni/apli.tech#559', { timeout: 1000 }, () => {
    const html = '<form><label>Invoices <select><option selected>Read</option></select></label>' +
      '<label>Charges and refunds <select><option selected>Read</option></select></label>' +
      '<label>Other permissions <select><option selected>None</option></select></label>' +
      '<p>Set Invoices to Read and Charges and refunds to Read. Set all other permissions to None.</p></form>' +
      '<form><label>Revenue sync <input></label>' +
      '<p>If this product has revenue outside Stripe, you can replace a week by hand.</p></form>';
    assert.deepEqual(spans(html, 'verbose-help-text'), [
      'Set Invoices to Read and Charges and refunds to Read. Set all other permissions to None.',
      'If this product has revenue outside Stripe, you can replace a week by hand.',
    ]);
  });
  it('keeps a help line that adds a fact beyond the control', { timeout: 1000 }, () => {
    const html = '<form><label>Password <input></label>' +
      '<p>If you forget your password, you can recover access with a backup code.</p></form>' +
      '<form><label>Currency <select><option selected>EUR</option></select></label>' +
      '<p>Set Currency to EUR. This account accepts only euros.</p></form>';
    assert.deepEqual(spans(html, 'verbose-help-text'), []);
  });
  it('reports a sentence link once and leaves short controls silent', { timeout: 1000 }, () => {
    assert.equal(hits('<a role="button" href="/report">Open the payout report</a>', 'multiword-control').length, 1);
    assert.deepEqual(hits('<button>Save</button><button>Undo</button><button aria-label="Close"><svg></svg></button>', 'multiword-control'), []);
    assert.deepEqual(hits('<button aria-label="Open settings"><svg aria-hidden="true"></svg></button>', 'multiword-control'), []);
    assert.deepEqual(hits('<button aria-label="Close"><svg aria-hidden="true"></svg></button>', 'multiword-control'), []);
    assert.equal(hits('<input type="submit" value="Send answer">', 'multiword-control').length, 1);
  });
  // #63 names "an icon with an accessible name" as the expected (silent) shape,
  // so the rule reads only the visible label, never a fallback accessible
  // name: an aria-label and the same name given as sr-only text must agree.
  it('skips a control with no visible text, whether its accessible name is aria-label or sr-only text', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<button aria-label="Close dialog"><svg></svg></button>', 'multiword-control'), []);
    assert.deepEqual(hits('<button><span class="sr-only">Close dialog</span></button>', 'multiword-control'), []);
  });
  it('reads the input type case-insensitively, through the one decoded attribute dict', { timeout: 1000 }, () => {
    assert.equal(hits('<input type="Submit" value="Send answer">', 'multiword-control').length, 1);
  });
  it('splits a class attribute on a decoded entity space, through the same decoded attribute dict', { timeout: 1000 }, () => {
    assert.equal(hits('<a class="btn&nbsp;primary">Save record</a>', 'multiword-control').length, 1);
  });
  it('silences a verb followed only by "all" but keeps every other multi-word label flagged', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<button>Clear all</button>', 'multiword-control'), []);
    assert.deepEqual(hits('<div class="filter-bar"><button>Clear all</button></div>', 'multiword-control'), []);
    for (const label of ['Read records', 'Clear all filters', 'Send answer',
      'Open the newer question', 'Close without answering', 'Bring back now']) {
      assert.equal(hits(`<button>${label}</button>`, 'multiword-control').length, 1, label);
    }
  });
  it('flags a badge that repeats a field value', { timeout: 1000 }, () => {
    assert.equal(hits('<section><input value="Needs review"><span class="status-badge">Needs review</span></section>', 'restated-status-badge').length, 1);
    assert.deepEqual(hits('<section><input value="Draft"><span class="status-badge">Needs review</span></section>', 'restated-status-badge'), []);
  });
  it('counts table body rows without counting its header', { timeout: 1000 }, () => {
    assert.equal(hits('<section><p>3 of the 214 payouts this year</p><table><thead><tr><th>Payout</th></tr></thead><tbody><tr><td>A</td></tr><tr><td>B</td></tr><tr><td>C</td></tr></tbody></table></section>', 'restated-table-count').length, 1);
  });
  it('reads a selected period option', { timeout: 1000 }, () => {
    assert.equal(hits('<div><select><option selected>1Y</option></select><p>Change against the previous 12 months</p></div>', 'restated-control-period').length, 1);
    assert.deepEqual(hits('<div><select><option>1Y</option><option selected>6M</option></select><p>Change against the previous 12 months</p></div>', 'restated-control-period'), []);
  });
  it('uses the selected period and ignores other period controls', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<div><button aria-pressed="false">1Y</button><button aria-pressed="true">6M</button><p>Change against the previous 12 months</p></div>', 'restated-control-period'), []);
    assert.equal(hits('<div><button aria-pressed="true">6M</button><p>Change against the previous 6 months</p></div>', 'restated-control-period').length, 1);
    assert.equal(hits('<div><button aria-pressed="true">1Y</button><p>Compared with the last 12 months</p></div>', 'restated-control-period').length, 1);
  });
  it('accepts a day-count control and "past", "prior" or "trailing" beside "previous"/"last"', { timeout: 1000 }, () => {
    assert.equal(hits('<div><button aria-pressed="true">30D</button><p>Change against the previous 30 days</p></div>', 'restated-control-period').length, 1);
    assert.equal(hits('<div><button aria-pressed="true">1Y</button><p>Change against the past 12 months</p></div>', 'restated-control-period').length, 1);
    assert.equal(hits('<div><button aria-pressed="true">7D</button><p>Change against the prior 7 days</p></div>', 'restated-control-period').length, 1);
    assert.equal(hits('<div><button aria-pressed="true">90D</button><p>Change against the trailing 90 days</p></div>', 'restated-control-period').length, 1);
    // A day count and a month count of the same number never match each other.
    assert.deepEqual(hits('<div><button aria-pressed="true">30D</button><p>Change against the previous 30 months</p></div>', 'restated-control-period'), []);
  });
  it('keeps a count line that adds an approval deadline', { timeout: 1000 }, () => {
    const html = '<section><p>3 of the 214 payouts this year need approval by Friday.</p><table><tr><td>A</td></tr><tr><td>B</td></tr><tr><td>C</td></tr></table></section>';
    assert.deepEqual(hits(html, 'restated-table-count'), []);
  });
  it('keeps a count line with an inline approval deadline', { timeout: 1000 }, () => {
    const html = '<section><p>3 of the 214 payouts this year<strong> need approval by Friday.</strong></p><table><tr><td>A</td></tr><tr><td>B</td></tr><tr><td>C</td></tr></table></section>';
    assert.deepEqual(hits(html, 'restated-table-count'), []);
    assert.equal(hits(html.replace(' this year<strong> need approval by Friday.</strong>', ' this <strong>year</strong>'), 'restated-table-count').length, 1);
  });
  it('uses only the current option as field state', { timeout: 1000 }, () => {
    const select = '<select><option selected value="Draft">Draft</option><option value="Approved">Approved</option></select>';
    assert.deepEqual(hits(select + '<span class="badge">Approved</span>', 'restated-status-badge'), []);
    assert.equal(hits(select + '<span class="badge">Draft</span>', 'restated-status-badge').length, 1);
  });
  it('ignores an unchecked radio or checkbox value as a field state', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<input type="radio" value="Approved"><span class="badge">Approved</span>', 'restated-status-badge'), []);
    assert.deepEqual(hits('<input type="checkbox" value="Approved"><span class="badge">Approved</span>', 'restated-status-badge'), []);
    assert.equal(hits('<input type="radio" value="Approved" checked><span class="badge">Approved</span>', 'restated-status-badge').length, 1);
  });
  it('ignores a hidden input value as a field state', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<input type="hidden" value="Draft"><span class="badge">Draft</span>', 'restated-status-badge'), []);
  });
  it('limits the explainer sentence to a selection marker, not any colored line', { timeout: 1000 }, () => {
    assert.equal(hits('<p>An accent bar marks the selected option.</p>', 'marker-explainer').length, 1);
    assert.deepEqual(hits('<p>The dashed color line shows the target.</p>', 'marker-explainer'), []);
    assert.deepEqual(hits('<p>The red line shows the legal limit.</p>', 'marker-explainer'), []);
  });
  it('accepts a colour word naming the marker, not only "accent" or "inset"', { timeout: 1000 }, () => {
    assert.equal(hits('<p>A blue bar marks the fields that changed.</p>', 'marker-explainer').length, 1);
    assert.equal(hits('<p>Fields with an accent bar were changed by the parser.</p>', 'marker-explainer').length, 1);
    assert.deepEqual(hits('<p>The dashed color line shows the target.</p>', 'marker-explainer'), []);
  });
  it('counts one field through deeply nested caption spans', { timeout: 1000 }, () => {
    const html = '<div>' + '<span>'.repeat(1600) + '<input>As parsed' + '</span>'.repeat(1600) + '</div>';
    assert.deepEqual(hits(html, 'repeated-field-caption'), []);
  });
  it('rejects a long caption through nested spans within the budget', { timeout: 1000 }, () => {
    const html = '<div>' + '<span>'.repeat(3200) + '<input>This caption contains more than five words' + '</span>'.repeat(3200) + '</div>';
    assert.deepEqual(hits(html, 'repeated-field-caption'), []);
  });
  it('uses the filter noun from its container', { timeout: 1000 }, () => {
    assert.equal(hits('<div class="tag-bar"><button>Clear all tags</button></div>', 'context-noun-control').length, 1);
    assert.deepEqual(hits('<div class="tag-bar"><button>Clear all filters</button></div>', 'context-noun-control'), []);
    assert.deepEqual(hits('<div class="tag-bar"><button>Clear all tags</button></div>', 'multiword-control'), []);
  });
  it('scans many captions under one field without repeating the field search', { timeout: 1000 }, () => {
    const html = `<form><input>${'<p>As parsed</p>'.repeat(2400)}</form>`;
    assert.deepEqual(hits(html, 'repeated-field-caption'), []);
  });
  it('scans many period captions under one control', { timeout: 1000 }, () => {
    const html = `<section><button aria-pressed="true">1Y</button>${'<p>Change against the previous 12 months</p>'.repeat(2400)}</section>`;
    assert.equal(hits(html, 'restated-control-period').length, 2400);
  });
  it('ignores hidden text, including display:none and case-insensitive aria-hidden', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<button>Close<span hidden> dialog</span></button>', 'multiword-control'), []);
    assert.deepEqual(hits('<button>Close<span style="display:none"> dialog</span></button>', 'multiword-control'), []);
    assert.deepEqual(hits('<button>Close<span aria-hidden="TRUE"> dialog</span></button>', 'multiword-control'), []);
  });
  it('counts only words with a letter and leaves kbd text out of a control label', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<button>Inbox <span class="count">12</span></button>', 'multiword-control'), []);
    assert.deepEqual(hits('<button>Save <kbd>⌘S</kbd></button>', 'multiword-control'), []);
  });
  it('skips a live validation message as a repeated field caption', { timeout: 1000 }, () => {
    const alerts = '<form>' + '<label>Amount <input><span class="error" role="alert">This field is required</span></label>'.repeat(3) + '</form>';
    assert.deepEqual(hits(alerts, 'repeated-field-caption'), []);
    const smalls = '<form>' + '<label>Amount <input><small role="alert">Required</small></label>'.repeat(3) + '</form>';
    assert.deepEqual(hits(smalls, 'repeated-field-caption'), []);
  });
  it('scopes a badge to its own section', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<nav><span class="cart-badge">1</span></nav><main><input type="number" value="1"></main>', 'restated-status-badge'), []);
    assert.deepEqual(hits('<nav><a class="pill active">Settings</a></nav><main><h1>Settings</h1></main>', 'restated-status-badge'), []);
    assert.deepEqual(hits('<section><select><option selected>Paid</option></select><table><tbody><tr><td><span class="badge">Paid</span></td></tr></tbody></table></section>', 'restated-status-badge'), []);
    assert.equal(hits('<section><input value="Needs review"><span class="status-badge">Needs review</span></section>', 'restated-status-badge').length, 1);
  });
  it('requires a letter in the badge label', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<section><input type="number" value="1"><span class="cart-badge">1</span></section>', 'restated-status-badge'), []);
  });
  it('compares a page title across the header/main/footer landmarks, stopping the walk at tr', { timeout: 1000 }, () => {
    assert.equal(hits('<header><h1>Needs review</h1></header><main><span class="status-badge">Needs review</span><form><p>x</p></form></main>', 'restated-status-badge').length, 1);
    // A nav pill and a table-row badge must stay silent even though a landmark title now reaches further.
    assert.deepEqual(hits('<nav><a class="pill active">Settings</a></nav><main><h1>Settings</h1></main>', 'restated-status-badge'), []);
    assert.deepEqual(hits('<section><select><option selected>Paid</option></select><table><tbody><tr><td><span class="badge">Paid</span></td></tr></tbody></table></section>', 'restated-status-badge'), []);
    // A field state keeps the narrower, same-section comparison, even across header/main.
    assert.deepEqual(hits('<header><input value="Draft"></header><main><span class="status-badge">Draft</span></main>', 'restated-status-badge'), []);
  });
  it('warns on a badge nested one section/article/form deeper than main, not only a direct child', { timeout: 1000 }, () => {
    for (const wrapper of ['section', 'article', 'form']) {
      assert.equal(hits(`<header><h1>Needs review</h1></header><main><${wrapper}><span class="status-badge">Needs review</span></${wrapper}></main>`, 'restated-status-badge').length, 1, wrapper);
    }
    // The nav pill, the table-row badge and the cross-landmark field state stay silent.
    assert.deepEqual(hits('<nav><a class="pill active">Settings</a></nav><main><h1>Settings</h1></main>', 'restated-status-badge'), []);
    assert.deepEqual(hits('<section><h2>Paid</h2><table><tbody><tr><td><span class="badge">Paid</span></td></tr></tbody></table></section>', 'restated-status-badge'), []);
    assert.deepEqual(hits('<header><input value="Draft"></header><main><section><span class="status-badge">Draft</span></section></main>', 'restated-status-badge'), []);
  });
  it('requires the border or outline itself, not only the stripe, to carry an accent color', { timeout: 1000 }, () => {
    const nav = (style) => `<style>.nav-item.active { ${style} }</style><div class="nav-item active">Dashboard</div>`;
    assert.deepEqual(hits(nav('border: 1px solid #e5e7eb; box-shadow: inset 3px 0 0 #2563eb'), 'inset-accent-marker'), []);
    assert.equal(hits(nav('border: 1px solid #2563eb; box-shadow: inset 3px 0 0 #2563eb'), 'inset-accent-marker').length, 1);
  });
  it('accepts a background or background-color highlight as the second marker', { timeout: 1000 }, () => {
    const row = (style) => `<style>.row.active { ${style} }</style><div class="row active">Option A</div>`;
    assert.equal(hits(row('background: #eff6ff; box-shadow: inset 3px 0 0 #2563eb'), 'inset-accent-marker').length, 1);
    assert.equal(hits(row('background-color: #eff6ff; box-shadow: inset 3px 0 0 #2563eb'), 'inset-accent-marker').length, 1);
    assert.deepEqual(hits(row('box-shadow: inset 3px 0 0 #2563eb'), 'inset-accent-marker'), []);
  });
  it('matches a plural selection-marker sentence and reads a nested subtree', { timeout: 1000 }, () => {
    assert.equal(hits('<p>The accent bars mark fields that changed.</p>', 'marker-explainer').length, 1);
    assert.equal(hits('<p>An <strong>accent bar</strong> marks the selected option.</p>', 'marker-explainer').length, 1);
  });
  it('stays silent on a chart legend, inside a figure or a chart-class container, but still warns outside one', { timeout: 1000 }, () => {
    const legend = 'Blue bars show revenue and grey bars show cost.';
    assert.equal(hits(`<p>${legend}</p>`, 'marker-explainer').length, 1);
    assert.deepEqual(hits(`<figure><p>${legend}</p></figure>`, 'marker-explainer'), []);
    assert.deepEqual(hits(`<div class="chart"><p>${legend}</p></div>`, 'marker-explainer'), []);
    assert.deepEqual(hits('<div class="chart"><p>Green bars show months above target.</p></div>', 'marker-explainer'), []);
  });
  it('finds the first table inside a wrapper sibling, or beside its own heading row', { timeout: 1000 }, () => {
    assert.equal(hits('<section><p>3 of the 214 payouts this year</p><div class="wrap"><table><tr><td>A</td></tr><tr><td>B</td></tr><tr><td>C</td></tr></table></div></section>', 'restated-table-count').length, 1);
    assert.equal(hits('<section><header><h2>Totals</h2><p>3 of the 214 payouts this year</p></header><table><tr><td>A</td></tr><tr><td>B</td></tr><tr><td>C</td></tr></table></section>', 'restated-table-count').length, 1);
  });
  describe('restated-table-count stress', { timeout: 3000 }, () => {
    let ctx;
    before(() => {
      const section = '<section><p>3 of the 214 payouts this year</p><table><tr><td>A</td></tr><tr><td>B</td></tr><tr><td>C</td></tr></table></section>';
      ctx = parse(section.repeat(1800), { ext: 'html' });
    });
    it('times only the rule call, with the page already parsed', { timeout: 300 }, () => {
      const rule = RULES.find((r) => r.id === 'restated-table-count');
      assert.equal(rule.test(ctx).length, 1800);
    });
  });
  it('reads a heading past a large, ordinary non-text subtree, with no subtree-size cap to miss it', { timeout: 1000 }, () => {
    const svg = '<svg>' + '<path d="M0 0"/>'.repeat(45) + '</svg>';
    const html = `<section><h1>Report${svg}</h1><span class="status-badge">Report</span></section>`;
    assert.equal(hits(html, 'restated-status-badge').length, 1);
  });
  describe('nested-depth performance', { timeout: 10000 }, () => {
    it('reads a deeply nested role=button control without quadratic cost', { timeout: 2000 }, () => {
      const html = '<div role="button">'.repeat(6000) + 'Save' + '</div>'.repeat(6000);
      assert.deepEqual(hits(html, 'multiword-control'), []);
    });
    it('reads a deeply nested btn anchor without quadratic cost', { timeout: 2000 }, () => {
      const html = '<a class="btn">'.repeat(6000) + 'Save' + '</a>'.repeat(6000);
      assert.deepEqual(hits(html, 'multiword-control'), []);
    });
    it('reads deeply nested headings without quadratic cost', { timeout: 2000 }, () => {
      const html = '<h2>'.repeat(6000) + 'Title' + '</h2>'.repeat(6000);
      assert.deepEqual(hits(html, 'restated-status-badge'), []);
    });
    it('reads deeply nested selected options without quadratic cost', { timeout: 2000 }, () => {
      const html = '<select>' + '<option selected>'.repeat(6000) + 'Approved' + '</option>'.repeat(6000) + '</select>';
      assert.deepEqual(hits(html, 'restated-status-badge'), []);
    });
    it('reads a caption candidate at each nesting depth without quadratic cost', { timeout: 3000 }, () => {
      const depth = 40000;
      const html = '<p>'.repeat(depth) + 'text' + '</p>'.repeat(depth);
      assert.deepEqual(hits(html, 'repeated-field-caption'), []);
    });
  });
});

// Probes from the staff-engineer and CTO reviews of PR #97 at head
// d9c35926bc39e51df82c8809205cc8294f34ea1b (and the CTO's follow-up review of
// the same head), reproduced directly from each review's own examples.
describe('fresh review fixes (PR #97, head d9c3592 and its CTO follow-up)', { timeout: 1000 }, () => {
  const hits = (html, name) => RULES.find((rule) => rule.id === name).test(parse(html, { ext: 'html' }));

  // staff-engineer Finding 1 / CTO probe C4: a radio or checkbox's own label
  // never counts, and a caption before the field is the field's own label.
  it('never counts a radio or checkbox label, or a label before the field, as a repeated caption', { timeout: 1000 }, () => {
    const yesNo = '<label><input type="radio" name="q1"><span>Yes</span></label>' +
      '<label><input type="radio" name="q2"><span>Yes</span></label>' +
      '<label><input type="radio" name="q3"><span>Yes</span></label>';
    assert.deepEqual(hits(yesNo, 'repeated-field-caption'), []);
    const qty = '<label><span>Quantity</span><input></label>'.repeat(3);
    assert.deepEqual(hits(qty, 'repeated-field-caption'), []);
    // The ordinary trailing caption, after the field, still fires.
    assert.equal(hits('<label>Amount <input><small>As parsed</small></label>'.repeat(3), 'repeated-field-caption').length, 1);
  });

  // staff-engineer Finding 2: anchor the match to the whole caption.
  it('does not read a buried period phrase, or let an unrelated ancestor scope reach it', { timeout: 1000 }, () => {
    const html = '<div><button aria-pressed="true">1Y</button>' +
      '<p>Revenue grew 20% against the previous 12 months.</p></div>';
    assert.deepEqual(hits(html, 'restated-control-period'), []);
    const chart = '<main><div class="chart"><button aria-pressed="true">1Y</button></div>' +
      '<p>Customers who joined in the last 12 months get a discount.</p></main>';
    assert.deepEqual(hits(chart, 'restated-control-period'), []);
  });

  // staff-engineer Finding 3: drop the all-around ring, require a 2px+
  // stripe, and require a state-naming selector for a background highlight.
  it('does not treat an inset ring or a sub-2px edge glow as a second selection marker', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<style>.badge-green{background:#f0fdf4;box-shadow:inset 0 0 0 1px #16a34a33}</style><div class="badge-green">Live</div>', 'inset-accent-marker'), []);
    assert.deepEqual(hits('<style>.btn-primary{background:#2563eb;box-shadow:inset 0 0 0 1px #1d4ed8}</style><div class="btn-primary">Save</div>', 'inset-accent-marker'), []);
    assert.deepEqual(hits('<style>.btn-edge{background:#2563eb;box-shadow:inset 1px 0 0 rgba(255,255,255,.2)}</style><div class="btn-edge">Save</div>', 'inset-accent-marker'), []);
  });
  it('requires a selector naming a state before a background highlight counts as the second marker', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<style>.row-plain{background:#eff6ff;box-shadow:inset 3px 0 0 #2563eb}</style><div class="row-plain">Option A</div>', 'inset-accent-marker'), []);
    assert.equal(hits('<style>.row.active{background:#eff6ff;box-shadow:inset 3px 0 0 #2563eb}</style><div class="row active">Option A</div>', 'inset-accent-marker').length, 1);
  });

  // staff-engineer Finding 4: an internal hyphen or apostrophe is one word.
  it('counts a hyphenated or contracted word as one word', { timeout: 1000 }, () => {
    for (const label of ['Re-run', 'Check-in', 'Opt-out', "Don't"]) {
      assert.deepEqual(hits(`<button>${label}</button>`, 'multiword-control'), [], label);
    }
    assert.equal(hits('<button>Re-run now</button>', 'multiword-control').length, 1);
  });

  // staff-engineer Finding 6 / CTO Finding 1: a heading never compares with
  // itself, a help card's own heading is not the page title, and an h2-h6
  // outside <header> keeps the narrower, same-section scope of a field
  // state rather than comparing against every heading on the page.
  it('does not compare a status-styled heading, or a heading-only badge, with itself', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<h1 class="status-title">Approved</h1>', 'restated-status-badge'), []);
    assert.deepEqual(hits('<h2><span class="pill">Beta</span></h2>', 'restated-status-badge'), []);
  });
  it('stops the heading-title walk at aside, so a help card heading is not the page title', { timeout: 1000 }, () => {
    const html = '<aside><h3>Draft</h3><p>Ask support if this is wrong.</p></aside><main><span class="status-badge">Draft</span></main>';
    assert.deepEqual(hits(html, 'restated-status-badge'), []);
  });
  it('keeps an h2-h6 outside <header> scoped to its own section, not every heading on the page', { timeout: 1000 }, () => {
    const farSections = '<section><h2>Overdue</h2></section>' +
      '<section><h2>Recent</h2><ul><li>Invoice 12 <span class="badge">Overdue</span></li></ul></section>';
    assert.deepEqual(hits(farSections, 'restated-status-badge'), []);
    const cards = '<article class="card"><h3>Paid</h3></article><article class="card"><span class="status-pill">Paid</span></article>';
    assert.deepEqual(hits(cards, 'restated-status-badge'), []);
    // An h1, or any heading inside <header>, still compares page-wide.
    assert.equal(hits('<header><h1>Needs review</h1></header><main><span class="status-badge">Needs review</span></main>', 'restated-status-badge').length, 1);
  });

  // staff-engineer Finding 7: a legend container and a <canvas>-drawn chart
  // in a plain sibling container both silence the explainer, and the bare
  // present tense "change" no longer counts as explaining the marker.
  it('stays silent in a card beside a canvas chart or inside a legend container', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<div class="card"><canvas></canvas><p>Blue bars show revenue and grey bars show cost.</p></div>', 'marker-explainer'), []);
    assert.deepEqual(hits('<div class="legend"><p>Blue bars show revenue and grey bars show cost.</p></div>', 'marker-explainer'), []);
  });
  it('does not read an unrelated use of "change" as explaining the marker', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<p>Click the blue bar to change the date.</p>', 'marker-explainer'), []);
    assert.equal(hits('<p>Fields with an accent bar were changed by the parser.</p>', 'marker-explainer').length, 1);
  });

  // staff-engineer Finding 8: an all-<th> header row with no <thead> is not
  // a body row.
  it('does not count an all-th header row with no thead as a body row', { timeout: 1000 }, () => {
    const html = '<section><p>3 of the 214 payouts this year</p><table><tr><th>Payout</th></tr>' +
      '<tr><td>A</td></tr><tr><td>B</td></tr></table></section>';
    assert.deepEqual(hits(html, 'restated-table-count'), []);
  });

  // staff-engineer Finding 9 / CTO Finding 7: a duplicated attribute keeps
  // its first value, like the browser, not its last.
  it('keeps the first copy of a duplicated attribute, like the browser', { timeout: 1000 }, () => {
    const ctx = parse('<div class="a" class="b" id="x" id="y" style="color:red" style="display:none"></div>', { ext: 'html' });
    const el = ctx.elements[0];
    assert.ok(el.classes.has('a') && !el.classes.has('b'));
    assert.equal(el.id, 'x');
    assert.equal(el.hidden, false);
    assert.equal(hits('<a class="btn" class="plain">Save record</a>', 'multiword-control').length, 1, 'kept "btn", so this is still a control');
  });

  // CTO Finding 2 / staff-engineer Finding 5: an icon-only control's
  // accessible name, however it is given, is never counted — #63 names an
  // icon with an accessible name as the expected (silent) shape.
  it('skips an icon-only control with a multi-word accessible name, aria-label or sr-only', { timeout: 1000 }, () => {
    assert.deepEqual(hits('<button aria-label="Close dialog"><svg></svg></button>', 'multiword-control'), []);
    assert.deepEqual(hits('<button aria-label="Delete row"><svg></svg></button>', 'multiword-control'), []);
    assert.deepEqual(hits('<button><span class="sr-only">Close dialog</span></button>', 'multiword-control'), []);
  });

  // CTO Finding 3: a cascade that spreads the border style, the border
  // color and the stripe across more than one selector still matches, and a
  // top/bottom stripe (not only a left/right one) counts.
  it('merges a cascade that spreads the border and the stripe across more than one selector', { timeout: 1000 }, () => {
    assert.equal(hits('<style>.row{border:1px solid #2563eb}.row.active{box-shadow:inset 4px 0 0 #2563eb}</style><div class="row active">Option A</div>', 'inset-accent-marker').length, 1);
    assert.equal(hits('<style>.row{border:1px solid #9ca3af}.row.active{border-color:#2563eb;box-shadow:inset 4px 0 0 #2563eb}</style><div class="row active">Option A</div>', 'inset-accent-marker').length, 1);
  });
  it('reads a top or bottom inset stripe, not only a left or right one', { timeout: 1000 }, () => {
    assert.equal(hits('<style>.row{border:1px solid #2563eb;box-shadow:inset 0 3px 0 0 #2563eb}</style><div class="row">Option A</div>', 'inset-accent-marker').length, 1);
  });

  // CTO Finding 4: a caption in any sibling wrapper of the control group
  // reads the group's one selected period, not only a direct child.
  it('reads the selected period from the nearest enclosing container, not only the direct parent', { timeout: 1000 }, () => {
    const html = '<section><div class="seg"><button aria-pressed="true">1Y</button></div>' +
      '<div class="chart"></div><footer><small>Change against the previous 12 months</small></footer></section>';
    assert.equal(hits(html, 'restated-control-period').length, 1);
  });

  // CTO Finding 5: a <tfoot> totals row is not a body row, and a leading
  // "Showing" is still the same count line.
  it('excludes a tfoot totals row, and accepts a leading "Showing"', { timeout: 1000 }, () => {
    const withFooter = '<section><p>3 of the 214 payouts this year</p><table><tbody><tr><td>A</td></tr>' +
      '<tr><td>B</td></tr><tr><td>C</td></tr></tbody><tfoot><tr><td>Total</td></tr></tfoot></table></section>';
    assert.equal(hits(withFooter, 'restated-table-count').length, 1);
    const showing = '<section><p>Showing 3 of 214 payouts</p><table><tr><td>A</td></tr><tr><td>B</td></tr><tr><td>C</td></tr></table></section>';
    assert.equal(hits(showing, 'restated-table-count').length, 1);
  });
});

describe('UI heuristics', { timeout: 1000 }, () => {
  for (const rule of rules) {
    it(`${rule} catches its fixture`, { timeout: 1000 }, () => {
      const fixture = rule === 'nested-cards' ? 'slop-ui-nested-cards-painted.html' : `slop-ui-${rule}.html`;
      has(fs.readFileSync(path.join(fixtures, fixture), 'utf8'), rule);
    });
  }
  it('the original unpainted nested card fixture stays silent at paranoid', { timeout: 1000 }, () => {
    assert.deepEqual(scan(fs.readFileSync(path.join(fixtures, 'slop-ui-nested-cards.html'), 'utf8')).findings, []);
  });
  for (const file of fs.readdirSync(fixtures).filter((name) => name.startsWith('clean.'))) {
    it(`${file} stays silent at paranoid`, { timeout: 1000 }, () => {
      assert.deepEqual(scan(fs.readFileSync(path.join(fixtures, file), 'utf8'), file).findings, []);
    });
  }

  it('does not count unpainted card, panel, or tile wrappers as cards', { timeout: 1000 }, () => {
    for (const name of ['card', 'panel', 'tile']) {
      lacks(`<section class="${name}"><div class="${name}">Field notes</div></section>`, 'nested-cards');
      lacks(`<section class="${name}"><div class="card" style="background:white">Field notes</div></section>`, 'nested-cards');
    }
    lacks('<section class="card" style="background:transparent;border:none;box-shadow:none"><div class="card" style="background:white">Field notes</div></section>', 'nested-cards');
    for (const style of [
      'border:0 solid red', 'background:rgba(0,0,0,0)', 'box-shadow:0 0 0 transparent',
      'background:#0000', 'background:hsla(0,0%,0%,0)', 'background:rgb(0 0 0 / 0)',
      'border:1px solid #0000', 'box-shadow:0 2px 4px #0000',
    ]) {
      lacks(`<section class="tile" style="${style}"><div class="card" style="background:white">Field notes</div></section>`, 'nested-cards');
    }
  });
  it('counts nested cards with painted CSS, inline styles, or utility classes', { timeout: 1000 }, () => {
    has('<style>.card { background:white; border:1px solid #ddd }</style><section class="card"><div class="card">Field notes</div></section>', 'nested-cards');
    has('<section class="card" style="border:1px solid #ddd"><div class="card" style="box-shadow:0 2px 6px #777">Field notes</div></section>', 'nested-cards');
    has('<section class="card border"><div class="card bg-white">Field notes</div></section>', 'nested-cards');
    has('<style>.card { background:none; background-color:white }</style><section class="card"><div class="card">Field notes</div></section>', 'nested-cards');
    has('<section class="card" style="background:linear-gradient(white, transparent)"><div class="card" style="background:white">Field notes</div></section>', 'nested-cards');
    has('<style>.card { border-width:1px; border-style:solid; border-color:#ddd }</style><section class="card"><div class="card">Field notes</div></section>', 'nested-cards');
    has('<section style="background:white;border-radius:8px"><div style="border:1px solid #ddd;border-radius:8px">Field notes</div></section>', 'nested-cards');
  });

  const nested = (style) => `<section class="card" style="${style}"><div class="card" style="background:white">Field notes</div></section>`;
  it('counts painted sides when other border widths are zero', { timeout: 1000 }, () => {
    has(nested('border-width:0 3px;border-style:solid;border-color:navy'), 'nested-cards');
    has(nested('border-width:0 0 0 3px;border-style:solid;border-color:navy'), 'nested-cards');
    lacks(nested('border-width:0;border-style:solid;border-color:navy'), 'nested-cards');
  });
  it('checks longhand border color before counting paint', { timeout: 1000 }, () => {
    lacks(nested('border-width:3px;border-style:solid;border-color:transparent'), 'nested-cards');
    has(nested('border-width:3px;border-style:solid;border-color:navy'), 'nested-cards');
  });
  it('recognizes zero alpha in both rgb and rgba separator forms', { timeout: 1000 }, () => {
    for (const name of ['rgb', 'rgba']) {
      lacks(nested(`background:${name}(0 0 0 / 0)`), 'nested-cards');
      lacks(nested(`background:${name}(0,0,0,0)`), 'nested-cards');
      lacks(nested(`background:${name}(0 0 0 / .0)`), 'nested-cards');
      lacks(nested(`background:${name}(0,0,0,.0)`), 'nested-cards');
      has(nested(`background:${name}(0 0 0 / 1)`), 'nested-cards');
      has(nested(`background:${name}(0,0,0,1)`), 'nested-cards');
    }
    has(nested('background:rgb(255,0,0)'), 'nested-cards');
    has(nested('background:hsl(0,0%,0%)'), 'nested-cards');
    has(nested('border:3px solid rgb(255,0,0)'), 'nested-cards');
  });
  it('ignores zero-geometry shadows with a color token', { timeout: 1000 }, () => {
    lacks(nested('box-shadow:0 0 0 0 navy'), 'nested-cards');
    lacks(nested('box-shadow:navy 0 0 0 0'), 'nested-cards');
    lacks(nested('box-shadow:0 0 0 0 color(srgb 1 0 0)'), 'nested-cards');
    has(nested('box-shadow:0 2px 0 0 navy'), 'nested-cards');
    has(nested('box-shadow:0 2px 0 0 rgb(255,0,0)'), 'nested-cards');
  });
  it('splits border sides at CSS whitespace outside color functions', { timeout: 1000 }, () => {
    for (const space of [' ', '\n', '\t']) {
      has(nested(`border-width:3px;border-style:solid;border-color:transparent${space}navy`), 'nested-cards');
      lacks(nested(`border-width:3px;border-style:solid;border-color:transparent${space}transparent`), 'nested-cards');
    }
    has(fs.readFileSync(path.join(fixtures, 'slop-ui-nested-cards-css-values.html'), 'utf8'), 'nested-cards');
  });
  it('keeps transparent color arguments inside visible expressions', { timeout: 1000 }, () => {
    for (const mix of ['color-mix(in srgb, transparent 50%, navy)', 'color-mix(in srgb, rgb(0 0 0 / 0) 50%, navy)']) {
      has(nested(`border:3px solid ${mix}`), 'nested-cards');
      has(nested(`box-shadow:0 3px 0 ${mix}`), 'nested-cards');
    }
    has(nested('background:rgb(from transparent r g b / 1)'), 'nested-cards');
    lacks(nested('background:transparent'), 'nested-cards');
  });
  it('ignores explicit zero alpha in supported modern color forms', { timeout: 1000 }, () => {
    for (const color of ['color(srgb 1 0 0 / 0)', 'hwb(0 0% 0% / 0)', 'lab(50 40 20 / 0)',
      'lch(50 40 20 / 0)', 'oklab(0.5 0.1 0.1 / 0)', 'oklch(0.5 0.2 30 / 0)']) {
      lacks(nested(`background:${color}`), 'nested-cards');
      lacks(nested(`border:3px solid ${color}`), 'nested-cards');
      lacks(nested(`box-shadow:0 3px 0 ${color}`), 'nested-cards');
      const visible = color.replace(/\/ 0\)$/, '/ 1)');
      has(nested(`background:${visible}`), 'nested-cards');
      has(nested(`border:3px solid ${visible}`), 'nested-cards');
      has(nested(`box-shadow:0 3px 0 ${visible}`), 'nested-cards');
    }
  });
  it('reads shadow geometry after balanced color functions', { timeout: 1000 }, () => {
    for (const color of ['rgb(calc(255) 0 0)', 'color-mix(in srgb, navy, white)']) {
      lacks(nested(`box-shadow:0 0 ${color}`), 'nested-cards');
      has(nested(`box-shadow:0 3px ${color}`), 'nested-cards');
    }
  });
  it('keeps a solid border when its color has a missing channel', { timeout: 1000 }, () => {
    lacks(nested('border:3px none navy'), 'nested-cards');
    lacks(nested('border:3px hidden navy'), 'nested-cards');
    has(nested('border:3px solid rgb(0 0 0 / 1)'), 'nested-cards');
    for (const color of ['rgb(none 0 0 / 1)', 'lab(50 none none)', 'color-mix(in srgb, rgb(none 0 0), navy)']) {
      has(nested(`border:3px solid ${color}`), 'nested-cards');
    }
  });
  it('uses the initial border width when a visible style omits it', { timeout: 1000 }, () => {
    lacks(nested('border-style:none;border-color:navy'), 'nested-cards');
    lacks(nested('border-width:0;border-style:solid;border-color:navy'), 'nested-cards');
    has(nested('border-width:3px;border-style:solid;border-color:navy'), 'nested-cards');
    has(nested('border-style:solid;border-color:navy'), 'nested-cards');
    has(fs.readFileSync(path.join(fixtures, 'slop-ui-nested-cards-initial-border.html'), 'utf8'), 'nested-cards');
  });
  it('ignores background shorthand tokens that do not paint', { timeout: 1000 }, () => {
    has(nested('background:none white'), 'nested-cards');
    lacks(nested('background:transparent'), 'nested-cards');
    lacks(nested('background:none transparent'), 'nested-cards');
    lacks(nested('background:transparent center'), 'nested-cards');
  });
  it('ignores numeric background positions when the color is transparent', { timeout: 1000 }, () => {
    has(fs.readFileSync(path.join(fixtures, 'slop-ui-nested-cards-background-layers.html'), 'utf8'), 'nested-cards');
    for (const position of ['50% 50%', '0 0', '8px 12px', 'calc(50% - 1px) center']) {
      lacks(nested(`background:${position} transparent`), 'nested-cards');
      has(nested(`background:${position} white`), 'nested-cards');
    }
  });
  it('ignores background sizes without an image or painted color', { timeout: 1000 }, () => {
    for (const size of ['100% 100%', 'auto', 'calc(100% - 1px) 2rem']) {
      lacks(nested(`background:center / ${size} transparent`), 'nested-cards');
      has(nested(`background:center / ${size} white`), 'nested-cards');
    }
    has(nested('background:linear-gradient(navy, white) center / 100% 100% transparent'), 'nested-cards');
  });
  it('ignores empty background layers and preserves painted layers', { timeout: 1000 }, () => {
    for (const value of ['none, none transparent', 'none,none transparent']) {
      lacks(nested(`background:${value}`), 'nested-cards');
    }
    lacks(nested('background-image:none, none'), 'nested-cards');
    lacks(nested('background-image:none,none'), 'nested-cards');
    has(nested('background:none, none white'), 'nested-cards');
    has(nested('background-image:none, linear-gradient(navy, white)'), 'nested-cards');
  });
  it('keeps painted colors with CSS line breaks', { timeout: 1000 }, () => {
    for (const space of [' ', '\t', '\n', '\r']) {
      has(nested(`background:rgb(0${space}0 128)`), 'nested-cards');
      has(nested(`background:color-mix(in srgb,${space}navy, white)`), 'nested-cards');
      lacks(nested(`background:rgb(0${space}0 128 / 0)`), 'nested-cards');
    }
  });
  it('keeps painted images with CSS line breaks', { timeout: 1000 }, () => {
    for (const space of [' ', '\t', '\n', '\r']) {
      has(nested(`background:linear-gradient(navy,${space}white)`), 'nested-cards');
      has(nested(`background-image:none, linear-gradient(navy,${space}white)`), 'nested-cards');
    }
    lacks(nested('background:none, none transparent'), 'nested-cards');
    lacks(nested('background:center / 100% 100% transparent'), 'nested-cards');
  });

  it('reads gradient clipping and glass from inline styles', { timeout: 1000 }, () => {
    const source = '<h1 style="background:linear-gradient(90deg, purple, pink);background-clip:text">Notes</h1><section style="backdrop-filter:blur(8px)">Records</section>';
    has(source, 'gradient-text');
    has(source, 'ai-gradient');
    has(source, 'glassmorphism');
  });
  it('reads standalone CSS', { timeout: 1000 }, () => {
    has('.glass { backdrop-filter: blur(8px); }', 'glassmorphism', 'sample.css');
    has('.title { background: linear-gradient(90deg, red, orange); -webkit-background-clip: text; }', 'gradient-text', 'sample.css');
  });
  for (const ext of ['html', 'jsx', 'tsx', 'vue', 'svelte', 'astro']) {
    it(`reads utility classes in ${ext}`, { timeout: 1000 }, () => {
      const attr = ['jsx', 'tsx'].includes(ext) ? 'className' : 'class';
      const markup = `<section ${attr}="bg-gradient-to-r from-purple-600 to-blue-500 backdrop-blur"><button ${attr}="rounded-full">Read notes</button></section>`;
      const source = ['jsx', 'tsx'].includes(ext) ? `export default function Page() { return (${markup}); }` : markup;
      for (const rule of ['purple-blue-hero', 'glassmorphism', 'pill-radius']) has(source, rule, `sample.${ext}`);
    });
  }
  it('ignores data attributes that resemble style or class attributes', { timeout: 1000 }, () => {
    const source = '<button data-class="rounded-full backdrop-blur" data-style="backdrop-filter:blur(8px);border-radius:9999px">Read notes</button>';
    lacks(source, 'pill-radius');
    lacks(source, 'glassmorphism');
  });
  it('lets inline radius override rounded-full', { timeout: 1000 }, () => {
    lacks('<button class="rounded-full" style="border-radius:4px">Read notes</button>', 'pill-radius');
  });
  // A live region reports what the reader just did. A sentence naming the
  // button's action is feedback when that button shares its block. Take the
  // button away and the same line is a footnote. A link is not a control.
  it("keeps a control's own feedback out of the table rules", { timeout: 1000 }, () => {
    const live =
      '<section><h2>Move booking</h2><p class="hint" role="status">The hall already holds a booking then.</p>' +
      '<table><tbody><tr><td>12.5</td></tr></tbody></table></section>';
    lacks(live, 'table-aside');
    has(live.replace(' role="status"', ''), 'table-aside');
    const beside =
      '<section><table><tbody><tr><td>12.5</td></tr></tbody></table>' +
      '<div class="note"><button>Save</button><p>Saving a new time notifies the observer.</p></div></section>';
    lacks(beside, 'table-footnote');
    has(beside.replace('<button>Save</button>', '<a href="/save">Save</a>'), 'table-footnote');
    // A basis stated in words is a footnote however it is set, so a card footer
    // holding a basis line and a Download button keeps reading on both rules.
    has(beside.replace('Saving a new time notifies the observer.', 'Amounts in EUR, VAT excluded.'), 'table-footnote');
    has(live.replace('The hall already holds a booking then.', 'Figures as of 1 April 2026.'), 'table-aside');
    // A marker on the line that holds the words still counts, control or not. A
    // card footer with a muted caption and an Export button is a footnote with a
    // button next to it, which is the commonest card a kit ships.
    has(
      '<section><h2>Spend</h2><table><tbody><tr><td>12.5</td></tr></tbody></table>' +
        '<div class="card-footer"><small class="text-muted">Updated nightly, so yesterday stays open.' +
        '</small><button>Export</button></div></section>',
      'table-footnote'
    );
    has(
      '<section><h2>Revenue per unit</h2><div class="toolbar"><p class="lede">Past due, or holding up a ' +
        'month close.</p><select><option>All</option></select></div>' +
        '<table><tbody><tr><td>12.5</td></tr></tbody></table></section>',
      'table-aside'
    );
    has(
      '<section><h2>Spend</h2><table><tbody><tr><td>12.5</td></tr></tbody></table>' +
        '<div class="wrap"><small class="text-muted"><span>Updated nightly, so yesterday stays open.' +
        '</span></small><button>Export</button></div></section>',
      'table-footnote'
    );
  });
  it('keeps unrelated controls and live siblings from hiding table notes', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    const note = '<div class="text-muted"><p>Updated nightly, so yesterday stays open.</p>';
    for (const sibling of [
      '<button>Export</button>', '<input type="hidden" value="x">',
      '<p role="status">Export complete.</p>',
    ]) has(`<section>${row}${note}${sibling}</div></section>`, 'table-footnote');
    has(`<section>${row}<div class="note"><p>Saving the report notifies the observer.</p><button>Export</button></div></section>`, 'table-footnote');
    const lede = '<div class="lede"><p>Past due, or holding up a month close.</p>';
    for (const sibling of [
      '<select><option>All</option></select>', '<input type="hidden" value="x">',
      '<p role="status">Filter updated.</p>',
    ]) has(`<section><h2>Overdue</h2>${lede}${sibling}</div>${row}</section>`, 'table-aside');
  });
  it('keeps Move booking and Save feedback out of both table rules', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    const line = '<div class="pay-foot"><button>Move booking</button><p>Saving a new room or time notifies the observer.</p></div>';
    lacks(`<section>${row}${line}</section>`, 'table-footnote');
    lacks(`<section><h2>Move booking</h2>${line}${row}</section>`, 'table-aside');
  });
  it('reads nested button text and submit input values as action labels', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    for (const control of ['<button><span>Save</span></button>', '<input type="submit" value="Save">']) {
      const line = `<div class="note"><p>Saving a new time notifies the observer.</p>${control}</div>`;
      lacks(`<section>${row}${line}</section>`, 'table-footnote');
      lacks(`<section><h2>Times</h2>${line}${row}</section>`, 'table-aside');
    }
  });
  it('matches each supported action with its feedback verb', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    for (const [label, verb] of [
      ['Save', 'Saving'], ['Change', 'Changing'], ['Move', 'Moving'],
      ['Select', 'Selecting'], ['Choose', 'Choosing'], ['Submit', 'Submitting'],
      ['Send', 'Sending'], ['Filter', 'Filtering'], ['Search', 'Searching'],
    ]) {
      const line = `<div class="note"><p>${verb} the report notifies the observer.</p><button>${label}</button></div>`;
      lacks(`<section>${row}${line}</section>`, 'table-footnote');
      lacks(`<section><h2>Reports</h2>${line}${row}</section>`, 'table-aside');
    }
  });
  it('keeps a separate note in the same wrapper as matching feedback', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    const line = '<div class="text-muted"><p>Saving a new time notifies the observer.</p>' +
      '<p>Updated nightly, so yesterday stays open.</p><button>Save</button></div>';
    has(`<section>${row}${line}</section>`, 'table-footnote');
    has(`<section><h2>Reports</h2>${line}${row}</section>`, 'table-aside');
  });
  it('keeps inline styling on a note beside matching action feedback', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    const line = '<div><small class="text-muted">Saving a new time notifies the observer.</small><button>Save</button></div>';
    lacks(`<section>${row}${line}</section>`, 'table-footnote');
    lacks(`<section><h2>Reports</h2>${line}${row}</section>`, 'table-aside');
    const nestedFeedback = line.replace('Saving a new time notifies the observer.',
      '<span>Saving a new time notifies the observer.</span>');
    lacks(`<section>${row}${nestedFeedback}</section>`, 'table-footnote');
    lacks(`<section><h2>Reports</h2>${nestedFeedback}${row}</section>`, 'table-aside');
    const note = line.replace('Saving a new time notifies the observer.', 'Updated nightly, so yesterday stays open.');
    has(`<section>${row}${note}</section>`, 'table-footnote');
    has(`<section><h2>Reports</h2>${note}${row}</section>`, 'table-aside');
    const nestedNote = note.replace('Updated nightly, so yesterday stays open.',
      '<span>Updated nightly, so yesterday stays open.</span>');
    has(`<section>${row}${nestedNote}</section>`, 'table-footnote');
    has(`<section><h2>Reports</h2>${nestedNote}${row}</section>`, 'table-aside');
  });
  it('reads basis wording inside a live region with or without a wrapper', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    const line = '<p role="status">Amounts in EUR, VAT excluded.</p>';
    for (const note of [line, `<div>${line}</div>`]) {
      has(`<section>${row}${note}</section>`, 'table-footnote');
      has(`<section><h2>Reports</h2>${note}${row}</section>`, 'table-aside');
    }
  });
  it('does not read quoted live-region text as an attribute', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    const line = 'Updated nightly, so yesterday stays open.';
    has(`<section>${row}<p class="text-muted" title="Use role='status' for messages">${line}</p></section>`, 'table-footnote');
    has(`<section>${row}<p class="text-muted" title="Set aria-live='polite' for messages">${line}</p></section>`, 'table-footnote');
    lacks(`<section>${row}<p class="text-muted" role="status">${line}</p></section>`, 'table-footnote');
    lacks(`<section>${row}<p class="text-muted" aria-live="polite">${line}</p></section>`, 'table-footnote');
  });
  it('treats inline feedback as one line', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    const line = '<div class="text-muted"><p>Saving <strong>a new time notifies the observer.</strong></p><button>Save</button></div>';
    lacks(`<section>${row}${line}</section>`, 'table-footnote');
    lacks(`<section><h2>Times</h2>${line}${row}</section>`, 'table-aside');
    const note = line.replace('Saving ', 'Updated ');
    has(`<section>${row}${note}</section>`, 'table-footnote');
    has(`<section><h2>Times</h2>${note}${row}</section>`, 'table-aside');
  });
  it('keeps an earlier note when the last child is short', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    const line = '<div class="text-muted"><p>Updated nightly, so yesterday stays open.</p><p>Draft</p><button>Save</button></div>';
    has(`<section>${row}${line}</section>`, 'table-footnote');
    has(`<section><h2>Times</h2>${line}${row}</section>`, 'table-aside');
  });
  it('does not add button or live text to a note', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    for (const line of [
      '<div class="text-muted">Draft <button>Export all these rows to a file.</button></div>',
      '<div class="text-muted">Ready <p role="status">Export complete for all rows.</p></div>',
    ]) {
      lacks(`<section>${row}${line}</section>`, 'table-footnote');
      lacks(`<section><h2>Times</h2>${line}${row}</section>`, 'table-aside');
    }
  });
  it('reads only real input type and value attributes', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    const controls = [
      ['<input type="submit" title="Use value=\'Save\' for testing" value="Export">', true],
      ['<input title="Use type=\'hidden\' for testing" type="submit" value="Save">', false],
      ['<input type=submit value=Save>', false],
    ];
    for (const [control, flagged] of controls) {
      const line = `<div class="note"><p>Saving a new time notifies the observer.</p>${control}</div>`;
      const below = `<section>${row}${line}</section>`;
      const above = `<section><h2>Times</h2>${line}${row}</section>`;
      if (flagged) {
        has(below, 'table-footnote');
        has(above, 'table-aside');
      } else {
        lacks(below, 'table-footnote');
        lacks(above, 'table-aside');
      }
    }
  });
  it('uses visible button text without hidden or SVG metadata', { timeout: 1000 }, () => {
    const row = '<table><tbody><tr><td>12.5</td></tr></tbody></table>';
    for (const [control, flagged] of [
      ['<button><svg><title>Disk icon</title></svg><span>Save</span></button>', false],
      ['<button><span hidden>Save</span><span>Export</span></button>', true],
      ['<button><span aria-hidden="true">Save</span>Export</button>', true],
      ['<button><span style="display:none">Save</span>Export</button>', true],
    ]) {
      const line = `<div class="note"><p>Saving a new time notifies the observer.</p>${control}</div>`;
      const below = `<section>${row}${line}</section>`;
      const above = `<section><h2>Times</h2>${line}${row}</section>`;
      if (flagged) {
        has(below, 'table-footnote');
        has(above, 'table-aside');
      } else {
        lacks(below, 'table-footnote');
        lacks(above, 'table-aside');
      }
    }
  });
  it('keeps a note marker on an inline child after grouping its line', { timeout: 1000 }, () => {
    const line = '<div><p>Note: <small class="text-muted">Updated nightly, so yesterday stays open.</small></p><button>Export</button></div>';
    has(`<table><tr><td>12</td></tr></table>${line}`, 'table-footnote');
    has(`<h2>Totals</h2>${line}<table><tr><td>12</td></tr></table>`, 'table-aside');
  });
  it('groups inline siblings when their parent has no direct text', { timeout: 1000 }, () => {
    const feedback = '<div class="text-muted"><p><span>Saving </span><strong>a new time notifies the observer.</strong></p><button>Save</button></div>';
    const note = feedback.replace('<span>Saving </span><strong>a new time notifies the observer.</strong>',
      '<span>Updated nightly, so </span><strong>yesterday stays open.</strong>');
    for (const [line, flagged] of [[feedback, false], [note, true]]) {
      const check = flagged ? has : lacks;
      check(`<table><tr><td>12</td></tr></table>${line}`, 'table-footnote');
      check(`<h2>Totals</h2>${line}<table><tr><td>12</td></tr></table>`, 'table-aside');
    }
  });
  it('treats br as a boundary between feedback and a separate note', { timeout: 1000 }, () => {
    const line = '<div class="text-muted">Saving a new time notifies the observer.<br>Updated nightly, so yesterday stays open.<button>Save</button></div>';
    has(`<table><tr><td>12</td></tr></table>${line}`, 'table-footnote');
    has(`<h2>Totals</h2>${line}<table><tr><td>12</td></tr></table>`, 'table-aside');
  });
  it('does not match hidden controls or controls inside hidden ancestors', { timeout: 1000 }, () => {
    for (const control of ['<input hidden type="submit" value="Save">', '<span hidden><button>Save</button></span>']) {
      const line = `<div class="note"><p>Saving a new time notifies the observer.</p>${control}<button>Export</button></div>`;
      has(`<table><tr><td>12</td></tr></table>${line}`, 'table-footnote');
      has(`<h2>Totals</h2>${line}<table><tr><td>12</td></tr></table>`, 'table-aside');
    }
  });
  it('does not match selected options or textarea data as actions', { timeout: 1000 }, () => {
    for (const control of ['<select><option>Save</option><option selected>Export</option></select>',
      '<textarea>Save this note</textarea>']) {
      const line = `<div class="note"><p>Saving a new time notifies the observer.</p>${control}<button>Export</button></div>`;
      has(`<table><tr><td>12</td></tr></table>${line}`, 'table-footnote');
      has(`<h2>Totals</h2>${line}<table><tr><td>12</td></tr></table>`, 'table-aside');
    }
  });
  it('joins inline pieces of a visible button label without adding spaces', { timeout: 1000 }, () => {
    const line = '<div class="note"><p>Saving a new time notifies the observer.</p><button><b>Sa</b>ve</button></div>';
    lacks(`<table><tr><td>12</td></tr></table>${line}`, 'table-footnote');
    lacks(`<h2>Totals</h2>${line}<table><tr><td>12</td></tr></table>`, 'table-aside');
  });
  it('keeps line and block boundaries inside button labels', { timeout: 1000 }, () => {
    for (const button of ['<button>Save<br>Now</button>', '<button><div>Save</div><div>Now</div></button>']) {
      const line = `<div class="note"><p>Saving a new time notifies the observer.</p>${button}</div>`;
      lacks(`<table><tr><td>12</td></tr></table>${line}`, 'table-footnote');
      lacks(`<h2>Totals</h2>${line}<table><tr><td>12</td></tr></table>`, 'table-aside');
    }
  });
  it('keeps a separate note inside a live status wrapper', { timeout: 1000 }, () => {
    const below = '<div class="text-muted" role="status"><p>Export complete.</p><p>Updated nightly, so yesterday stays open.</p></div>';
    const above = '<div class="lede" role="status"><p>Filter updated.</p><p>Past due, or holding up a month close.</p></div>';
    has(`<table><tr><td>12</td></tr></table>${below}`, 'table-footnote');
    has(`<h2>Totals</h2>${above}<table><tr><td>12</td></tr></table>`, 'table-aside');
    lacks(`<table><tr><td>12</td></tr></table><div class="text-muted" role="status"><p>The export completed for all selected rows.</p></div>`, 'table-footnote');
    lacks(`<h2>Totals</h2><div class="lede" role="status"><p>The filter completed for all selected rows.</p></div><table><tr><td>12</td></tr></table>`, 'table-aside');
  });
  it('keeps the data note after Save or Export feedback below a table', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const feedback = '<p>Saving a new time notifies the observer.</p>';
    const dataNote = '<p>Updated nightly, so yesterday stays open.</p>';
    for (const label of ['Save', 'Export']) {
      const wrapper = `<div class="text-muted" role="status">${feedback}${dataNote}<button>${label}</button></div>`;
      const spans = scan(table + wrapper).findings.filter((finding) => finding.rule === 'table-footnote')
        .map((finding) => finding.span);
      assert.deepEqual(spans, ['under <table>: Updated nightly, so yesterday stays open.']);
    }
    lacks(table + `<div class="text-muted" role="status">${feedback}<button>Save</button></div>`, 'table-footnote');
  });
  it('keeps the data note after Save or Export feedback above a table', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const feedback = '<p>Saving a new time notifies the observer.</p>';
    const dataNote = '<p>Updated nightly, so yesterday stays open.</p>';
    for (const label of ['Save', 'Export']) {
      const wrapper = `<div class="lede" role="status">${feedback}${dataNote}<button>${label}</button></div>`;
      const spans = scan(`<h2>Totals</h2>${wrapper}${table}`).findings
        .filter((finding) => finding.rule === 'table-aside').map((finding) => finding.span);
      assert.deepEqual(spans, ['beside <h2> "Totals" above <table>: Updated nightly, so yesterday stays open.']);
    }
    lacks(`<h2>Totals</h2><div class="lede" role="status">${feedback}<button>Save</button></div>${table}`, 'table-aside');
  });
  it('keeps one live identity when status text has an inline child', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const sentence of ['The export completed for all selected rows.',
      'The export completed for <span>all selected rows.</span>']) {
      const line = `<p class="text-muted" role="status">${sentence}</p>`;
      lacks(table + line, 'table-footnote');
      lacks(`<h2>Totals</h2>${line}${table}`, 'table-aside');
    }
  });
  it('finds a data note inside a nested live wrapper in either order', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const status = '<p>Export complete.</p>';
    const note = '<p>Updated nightly, so yesterday stays open.</p>';
    for (const lines of [status + note, note + status]) {
      for (const wrap of [(content) => content, (content) => `<div>${content}</div>`]) {
        const below = wrap(`<div class="text-muted" role="status">${lines}</div>`);
        const above = wrap(`<div class="lede" role="status">${lines}</div>`);
        has(table + below, 'table-footnote');
        has(`<h2>Totals</h2>${above}${table}`, 'table-aside');
      }
    }
  });
  it('does not give an empty or short inline marker surrounding prose', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const line of [
      '<div>Updated nightly, so yesterday stays open.</div>',
      '<div>Updated nightly, so yesterday stays open.<small></small></div>',
      '<div>Total revenue across all the selected rooms: <small>EUR.</small></div>',
    ]) {
      lacks(table + line, 'table-footnote');
      lacks(`<h2>Totals</h2>${line}${table}`, 'table-aside');
    }
  });
  it('splits prose before and after a block child', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const line of [
      '<div class="text-muted">Saving a new time notifies the observer.<div>Ready</div>Updated nightly, so yesterday stays open.<button>Save</button></div>',
      '<div class="text-muted">Saving a new time notifies the observer.<div>Ready</div>Updated <span>nightly, so yesterday stays open.</span><button>Save</button></div>',
      '<div class="text-muted"><p>Saving a new time notifies the observer.</p><div>Ready</div><p>Updated nightly, so yesterday stays open.</p><button>Save</button></div>',
    ]) {
      has(table + line, 'table-footnote');
      has(`<h2>Totals</h2>${line}${table}`, 'table-aside');
    }
  });
  it('keeps the closing block boundary in a button label', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const button of ['<button><div>Save</div>now</button>', '<button>Save<div>now</div></button>']) {
      const line = `<div class="note"><p>Saving a new time notifies the observer.</p>${button}</div>`;
      lacks(table + line, 'table-footnote');
      lacks(`<h2>Totals</h2>${line}${table}`, 'table-aside');
    }
  });
  it('groups ordinary inline tags into their complete prose line', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const tag of ['span', 'abbr', 'bdi']) {
      const feedback = `<div class="text-muted"><p><${tag}>Saving</${tag}> a new time notifies the observer.</p><button>Save</button></div>`;
      const note = `<div class="text-muted"><p><${tag}>Updated nightly, so </${tag}>yesterday stays open.</p><button>Export</button></div>`;
      lacks(table + feedback, 'table-footnote');
      lacks(`<h2>Totals</h2>${feedback}${table}`, 'table-aside');
      has(table + note, 'table-footnote');
      has(`<h2>Totals</h2>${note}${table}`, 'table-aside');
    }
  });
  it('ignores empty, numeric, and control-only table asides', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const candidate of ['<div></div>', '<div>123</div>', '<div><button>Export</button></div>']) {
      lacks(`<h2>Reports</h2>${candidate}${table}`, 'table-aside');
    }
  });
  it('keeps a note split across adjacent small elements', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const whole = '<div><small>Updated nightly, so yesterday stays open.</small><button>Export</button></div>';
    const split = '<div><small>Updated nightly, so </small><small>yesterday stays open.</small><button>Export</button></div>';
    for (const candidate of [whole, split]) has(table + candidate, 'table-footnote');
    lacks(table + '<div><small>Updated nightly, so </small>yesterday stays open.<button>Export</button></div>', 'table-footnote');
  });
  it('keeps a live span separate from neighboring ordinary text', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const [status, action] of [['Ready.', 'Export'],
      ['Saving a new time notifies the observer.', 'Save']]) {
      const candidate = `<div class="text-muted"><span role="status">${status}</span> Updated nightly, so yesterday stays open.<button>${action}</button></div>`;
      has(table + candidate, 'table-footnote');
      has(`<h2>Reports</h2>${candidate}${table}`, 'table-aside');
    }
    lacks(table + '<div class="text-muted" role="status">Ready.<button>Export</button></div>', 'table-footnote');
  });
  it('keeps whitespace between marked inline pieces', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const gap of [' ', '\n']) {
      const note = `<div><small>Updated nightly, so</small>${gap}<small>yesterday stays open.</small><button>Export</button></div>`;
      for (const [html, rule] of [[table + note, 'table-footnote'],
        [`<h2>Reports</h2>${note}${table}`, 'table-aside']]) {
        const spans = scan(html).findings.filter((finding) => finding.rule === rule).map((finding) => finding.span);
        assert.ok(spans.some((span) => span.includes('Updated nightly, so yesterday stays open.')));
      }
    }
  });
  it('groups marked spans through neutral inline wrappers', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const note of [
      '<div><span class="text-muted">Updated nightly, so </span><span class="text-muted">yesterday stays open.</span><button>Export</button></div>',
      '<div><span><small>Updated nightly, so </small></span><small>yesterday stays open.</small><button>Export</button></div>',
    ]) {
      has(table + note, 'table-footnote');
      has(`<h2>Reports</h2>${note}${table}`, 'table-aside');
    }
    lacks(table + '<div><small>Updated nightly, so </small>yesterday stays open.<button>Export</button></div>', 'table-footnote');
  });
  it('keeps action feedback split across marked inline pieces', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const note of [
      '<div><small>Saving </small><small>a new time notifies the observer.</small><button>Save</button></div>',
      '<div><span class="text-muted">Saving </span><span class="text-muted">a new time notifies the observer.</span><button>Save</button></div>',
    ]) {
      lacks(table + note, 'table-footnote');
      lacks(`<h2>Reports</h2>${note}${table}`, 'table-aside');
    }
  });
  it('does not join live text to a marked ordinary note', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const status = 'The export completed for all selected rows.';
    for (const live of ['role="status"', 'role="alert"', 'aria-live="polite"']) {
      const split = `<div><small>Draft </small><small ${live}>${status}</small></div>`;
      const nested = `<div><small>Draft <span ${live}>${status}</span></small></div>`;
      for (const note of [split, nested]) {
        lacks(table + note, 'table-footnote');
        lacks(`<h2>Reports</h2>${note}${table}`, 'table-aside');
      }
    }
  });
  it('keeps a mixed-marker Save sentence as feedback', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const feedback = '<div><p><span>Saving </span><small>a new booking notifies every room participant.</small></p><button>Save</button></div>';
    assert.deepEqual(spans(table + feedback, 'table-footnote'), []);
    assert.deepEqual(spans(`<h2>Reports</h2>${feedback}${table}`, 'table-aside'), []);
    const withNote = '<div><p><span>Saving </span><small>a new booking notifies every room participant.</small></p>' +
      '<p class="text-muted">Updated nightly, so yesterday stays open.</p><button>Save</button></div>';
    assert.deepEqual(spans(table + withNote, 'table-footnote'),
      ['under <table>: Updated nightly, so yesterday stays open.']);
    assert.deepEqual(spans(`<h2>Reports</h2>${withNote}${table}`, 'table-aside'),
      ['beside <h2> "Reports" above <table>: Updated nightly, so yesterday stays open.']);
  });
  it('reports the data note after Export completion in a live wrapper', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const feedback = '<p>The export completed for <strong>all selected bookings.</strong></p>';
    const note = '<p>Updated each morning, so late bookings appear tomorrow.</p>';
    const wrapper = `<div class="text-muted" role="status">${feedback}${note}<button>Export</button></div>`;
    assert.deepEqual(spans(table + wrapper, 'table-footnote'),
      ['under <table>: Updated each morning, so late bookings appear tomorrow.']);
    assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
      ['beside <h2> "Reports" above <table>: Updated each morning, so late bookings appear tomorrow.']);
    const onlyFeedback = `<div class="text-muted" role="status">${feedback}<button>Export</button></div>`;
    assert.deepEqual(spans(table + onlyFeedback, 'table-footnote'), []);
    assert.deepEqual(spans(`<h2>Reports</h2>${onlyFeedback}${table}`, 'table-aside'), []);
  });
  it('keeps an earlier note when later groups share its marker', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = 'Updated nightly, so yesterday stays open.';
    for (const first of [note, `<span class="text-muted">${note}</span>`]) {
      const line = `<div class="text-muted">${first} <span role="status">Ready.</span> Saving a new time notifies the observer.<button>Save</button></div>`;
      assert.deepEqual(spans(table + line, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${line}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
    }
    for (const tail of ['Draft', '12']) {
      const line = `<div class="text-muted">${note} <span role="status">Ready.</span> ${tail}</div>`;
      assert.deepEqual(spans(table + line, 'table-footnote'), [`under <table>: ${note}`]);
    }
  });
  it('leaves unsupported Exporting prose visible to the table rules', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const line = '<div class="text-muted"><p><span>Exporting </span><strong>these bookings downloads a file to your device.</strong></p><button>Export</button></div>';
    const text = 'Exporting these bookings downloads a file to your device.';
    assert.deepEqual(spans(table + line, 'table-footnote'), [`under <table>: ${text}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${line}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${text}`]);
  });
  it('reports a separate note after inline Export completion', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const feedback = 'The export completed for <strong>all selected bookings in the current month.</strong>';
    const note = 'Updated each morning, so late bookings appear tomorrow.';
    const wrapper = `<div class="text-muted" role="status">${feedback}<p>${note}</p><button>Export</button></div>`;
    assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${note}`]);
    const paragraph = wrapper.replace(feedback, `<p>${feedback}</p>`);
    assert.deepEqual(spans(table + paragraph, 'table-footnote'), [`under <table>: ${note}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${paragraph}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${note}`]);
  });
  it('keeps completion words inside data notes', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const [feedback, note] of [
      ['Export complete.', 'Export includes only completed bookings from yesterday.'],
      ['Ready.', 'Export rows show whether each booking is complete.'],
    ]) {
      const wrapper = `<div class="text-muted" role="status"><p>${feedback}</p><p>${note}</p><button>Export</button></div>`;
      assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
    }
  });
  it('keeps a data sentence beside feedback in the same paragraph', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = 'Updated each morning, so late bookings appear tomorrow.';
    const feedback = 'Saving a new booking notifies every room participant.';
    for (const text of [`${note} ${feedback}`, `${feedback} ${note}`]) {
      const wrapper = `<div><p class="text-muted">${text}</p><button>Save</button></div>`;
      assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
    }
    const live = `<div class="text-muted" role="status"><p>${note} The export completed for all selected bookings.</p><button>Export</button></div>`;
    assert.deepEqual(spans(table + live, 'table-footnote'), [`under <table>: ${note}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${live}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${note}`]);
  });
  it('reads completion after an inline marked fragment', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const feedback = '<p>The export <small>for all bookings selected in this table</small> completed.</p>';
    const note = 'Updated each morning, so late bookings appear tomorrow.';
    const wrapper = `<div role="status">${feedback}<p class="text-muted">${note}</p><button>Export</button></div>`;
    assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${note}`]);
    const onlyFeedback = `<div role="status">${feedback}<p>Ready.</p><button>Export</button></div>`;
    assert.deepEqual(spans(table + onlyFeedback, 'table-footnote'), []);
    assert.deepEqual(spans(`<h2>Reports</h2>${onlyFeedback}${table}`, 'table-aside'), []);
  });
  it('scans repeated table notes with bounded growth', { timeout: 2500 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const group = '<small>Updated nightly, so yesterday stays open.</small> Extra. ';
    const small = table + '<div>' + group.repeat(300) + '</div>';
    const large = table + '<div>' + group.repeat(2400) + '</div>';
    for (const source of [small, large]) {
      assert.ok(detect(source, { level: 1, kind: 'artifact', ext: 'html' }).findings
        .some((finding) => finding.rule === 'table-footnote'));
    }
    const result = growthLimit({
      smallRun: () => detect(small, { level: 1, kind: 'artifact', ext: 'html' }),
      largeRun: () => detect(large, { level: 1, kind: 'artifact', ext: 'html' }),
      floor: 1,
      ratio: 20,
    });
    assert.ok(result.ok, `Repeated table notes grew too fast: ${JSON.stringify(result)}`);
  });
  it('keeps a numeric sentence after Export completion', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = '24 hours can pass before late bookings appear.';
    const wrapper = `<div class="text-muted" role="status">The export completed for all selected bookings. ${note}<button>Export</button></div>`;
    assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${note}`]);
  });
  it('keeps a quoted sentence after Export completion', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = '“Updated each morning, so late bookings appear tomorrow.”';
    const wrapper = `<div class="text-muted" role="status">The export completed for all selected bookings. ${note}<button>Export</button></div>`;
    assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${note}`]);
  });
  it('keeps completion words that describe data fields', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const notes = [
      'The export for this view lists only bookings marked complete.',
      'The export for this table lists bookings only when their status is complete.',
      'The export for this view shows which bookings have finished.',
      'The export for each booking shows whether payment is complete.',
    ];
    for (const note of notes) {
      const wrapper = `<div class="text-muted" role="status"><p>Ready.</p><p>${note}</p><button>Export</button></div>`;
      assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note.slice(0, 70)}`]);
    }
    const confirmed = notes[0].replace('complete', 'confirmed');
    const control = `<div class="text-muted" role="status"><p>Ready.</p><p>${confirmed}</p><button>Export</button></div>`;
    assert.deepEqual(spans(table + control, 'table-footnote'), [`under <table>: ${confirmed}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${control}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${confirmed.slice(0, 70)}`]);
  });
  it('keeps qualified Export results silent beside a data note', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = 'Updated each morning, so late bookings appear tomorrow.';
    for (const result of [
      'The export of all selected bookings completed.',
      'The export has now completed for all selected bookings.',
      'The export successfully completed for all selected bookings.',
      'The export has been completed for all selected bookings.',
    ]) {
      const pure = `<div class="text-muted" role="status"><p>${result}</p><p>Ready.</p><button>Export</button></div>`;
      assert.deepEqual(spans(table + pure, 'table-footnote'), []);
      assert.deepEqual(spans(`<h2>Reports</h2>${pure}${table}`, 'table-aside'), []);
      const withNote = `<div class="text-muted" role="status"><p>${result}</p><p>${note}</p><button>Export</button></div>`;
      assert.deepEqual(spans(table + withNote, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${withNote}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
    }
  });
  it('reports data restrictions whose completed word describes records', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const note of [
      'The export for this view excludes bookings not yet completed.',
      'The export for this view omits bookings not completed.',
      'The export for this view counts only jobs completed.',
      'The export for this view covers only tasks already completed.',
    ]) {
      const line = `<div class="text-muted" role="status"><p>Ready.</p><p>${note}</p><button>Export</button></div>`;
      assert.deepEqual(spans(table + line, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${line}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note.slice(0, 70)}`]);
    }
    const control = 'The export for this view excludes bookings not yet confirmed.';
    const line = `<div class="text-muted" role="status"><p>Ready.</p><p>${control}</p><button>Export</button></div>`;
    assert.deepEqual(spans(table + line, 'table-footnote'), [`under <table>: ${control}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${line}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${control.slice(0, 70)}`]);
    const mixed = '<div class="text-muted" role="status">Ready. The export <strong>for this view</strong> excludes <em>bookings not yet completed.</em><button>Export</button></div>';
    assert.deepEqual(spans(table + mixed, 'table-footnote'),
      ['under <table>: The export for this view excludes bookings not yet completed.']);
    assert.deepEqual(spans(`<h2>Reports</h2>${mixed}${table}`, 'table-aside'),
      ['beside <h2> "Reports" above <table>: The export for this view excludes bookings not yet completed.']);
  });
  it('keeps affirmative Export results silent beside a freshness note', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = 'Bookings refresh overnight, so late cancellations appear tomorrow.';
    for (const result of [
      'The export completed successfully for all selected bookings.',
      'The export completed without errors for all selected bookings.',
      'The export completed at noon for all selected bookings.',
      'The export for all selected bookings is complete.',
      'The export of all selected bookings has finished.',
    ]) {
      const line = `<div class="text-muted" role="status"><p>${result}</p><p>${note}</p><button>Export</button></div>`;
      assert.deepEqual(spans(table + line, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${line}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
      const pure = line.replace(note, 'Ready.');
      assert.deepEqual(spans(table + pure, 'table-footnote'), []);
      assert.deepEqual(spans(`<h2>Reports</h2>${pure}${table}`, 'table-aside'), []);
    }
    const numeric = '24 hours can pass before late bookings appear.';
    const mixed = `<div class="text-muted" role="status">The export <strong>completed successfully</strong> for all selected bookings. ${numeric}<button>Export</button></div>`;
    assert.deepEqual(spans(table + mixed, 'table-footnote'), [`under <table>: ${numeric}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${mixed}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${numeric}`]);
  });
  it('starts a data sentence at quoted lowercase and nested labels', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const note of [
      '“cancelled” bookings remain visible until the next morning.',
      '“‘Cancelled’ bookings remain visible until the next morning.”',
    ]) {
      for (const body of [
        `The export completed for all selected bookings. ${note}`,
        `<p>The export completed for all selected bookings.</p><p>${note}</p>`,
        `The export completed for all selected bookings. <strong>${note}</strong>`,
      ]) {
        const line = `<div class="text-muted" role="status">${body}<button>Export</button></div>`;
        assert.deepEqual(spans(table + line, 'table-footnote'), [`under <table>: ${note}`]);
        assert.deepEqual(spans(`<h2>Reports</h2>${line}${table}`, 'table-aside'),
          [`beside <h2> "Reports" above <table>: ${note.slice(0, 70)}`]);
      }
    }
  });
  it('keeps a data sentence after nested live feedback on the same line', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = '24 hours can pass before late bookings appear.';
    for (const [inner, outer] of [
      ['role="status"', 'role="status"'],
      ['role="status"', ''],
      ['', 'role="status"'],
    ]) {
      const line = `<div class="text-muted" ${outer}><span ${inner}>The export completed for all selected bookings.</span> ${note}<button>Export</button></div>`;
      assert.deepEqual(spans(table + line, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${line}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
    }
  });
  it('keeps short data clauses with completion words', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const note of [
      'The export for June lists bookings completed.',
      'The export for today shows payments completed.',
      'The export for today lists bookings from stays completed.',
      'The export for June includes bookings from stays completed.',
      'The export for bookings not yet completed.',
      'The export for bookings marked completed.',
    ]) {
      const wrapper = `<div class="text-muted" role="status"><p>Ready.</p><p>${note}</p><button>Export</button></div>`;
      assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note.slice(0, 70)}`]);
      const confirmed = wrapper.replace('completed.', 'confirmed.');
      assert.deepEqual(spans(table + confirmed, 'table-footnote'), [`under <table>: ${note.replace('completed.', 'confirmed.')}`]);
    }
  });
  it('accepts numeric, quoted, and longer export objects', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = '“cancelled” bookings remain visible until the next morning.';
    for (const result of [
      'The export for 12 bookings completed.',
      'The export of 24 bookings completed.',
      'The export for “cancelled” bookings completed.',
      'The export for all four selected bookings completed.',
      'The export of all four selected bookings completed.',
      'The export for all marked bookings completed.',
      'The export for “only” bookings completed.',
      'The export for only active bookings completed.',
      'The export for already settled bookings completed.',
      'The export for not yet paid bookings completed.',
      'The export for bookings marked as cancelled completed.',
    ]) {
      for (const content of [`<p>${result}</p>`, result]) {
        const wrapper = `<div class="text-muted" role="status">${content}<p>${note}</p><button>Export</button></div>`;
        assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
        assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
          [`beside <h2> "Reports" above <table>: ${note}`]);
        const onlyResult = `<div class="text-muted" role="status">${content}<p>Ready.</p><button>Export</button></div>`;
        assert.deepEqual(spans(table + onlyResult, 'table-footnote'), []);
        assert.deepEqual(spans(`<h2>Reports</h2>${onlyResult}${table}`, 'table-aside'), []);
      }
    }
  });
  it('keeps a live control result exempt when nearby text is outside its owner', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const status = '<span class="text-muted" role="status">Your file is ready to download.</span>';
    for (const outside of ['Ready.', 'Updated nightly, so yesterday stays open.']) {
      const marker = outside === 'Ready.' ? '' : ' class="text-muted"';
      const wrapper = `<div>${status} <span${marker}>${outside}</span><button>Export</button></div>`;
      const expected = outside === 'Ready.' ? [] : [`under <table>: ${outside}`];
      assert.deepEqual(spans(`<section>${table}${wrapper}</section>`, 'table-footnote'), expected);
      const aside = outside === 'Ready.' ? [] : [`beside <h2> "Reports" above <table>: ${outside}`];
      assert.deepEqual(spans(`<section><h2>Reports</h2>${wrapper}${table}</section>`, 'table-aside'), aside);
    }
  });
  it('keeps a separate note inside nested live markup', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const [inner, note] of [
      ['role="status"', '“cancelled” bookings remain visible until the next morning.'],
      ['aria-live="polite"', '24 hours can pass before late bookings appear.'],
    ]) {
      const wrapper = `<div class="text-muted" role="status">The export completed for all selected bookings. <span ${inner}>${note}</span><button>Export</button></div>`;
      assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
    }
  });
  it('keeps the full numeric note across nested and adjacent live spans', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = '24 hours can pass before late bookings appear.';
    for (const body of [
      '<span role="status">24 hours</span> can pass before late bookings appear.',
      '24 hours can <span aria-live="polite">pass before late</span> bookings appear.',
      '<span role="status">24 hours</span> <span aria-live="polite">can pass before</span> late bookings appear.',
    ]) {
      const wrapper = `<div class="text-muted" role="status">The export completed. ${body}<button>Export</button></div>`;
      assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
    }
    for (const body of [
      '<span role="status">24 hours</span> can pass before late bookings appear.',
      '24 hours can <span aria-live="polite">pass before late</span> bookings appear.',
      '<span role="status">24 hours</span> <span aria-live="polite">can pass before</span> late bookings appear.',
    ]) {
      const wrapper = `<div class="text-muted">${body}<button>Export</button></div>`;
      assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
    }
  });
  it('treats completion object nouns as nouns in both table positions', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = 'Updated each morning, so late bookings appear tomorrow.';
    for (const result of [
      'The export of all booking counts completed.',
      'The export of 12 reports completed.',
      'The export of three lists completed.',
      'The export of three shows completed.',
      'The export for booking Will completed.',
      'The export of all booking reports about June completed.',
      'The export of all booking counts across teams completed.',
      'The export of all booking reports covering June completed.',
      'The export of all booking reports on bookings completed.',
      'The export of all booking reports covering bookings completed.',
      'The export of all booking reports detailed for June completed.',
    ]) {
      for (const text of ['Ready.', note]) {
        const wrapper = `<div class="text-muted" role="status"><p>${result}</p><p>${text}</p><button>Export</button></div>`;
        const expected = text === note ? [`under <table>: ${note}`] : [];
        assert.deepEqual(spans(table + wrapper, 'table-footnote'), expected);
        assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
          text === note ? [`beside <h2> "Reports" above <table>: ${note}`] : []);
      }
    }
  });
  it('reports record clauses with listed and alternate verbs', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    for (const verb of ['lists', 'counts', 'reports', 'shows', 'summarizes', 'records', 'details', 'groups', 'identifies', 'highlights']) {
      for (const ending of ['completed', 'confirmed']) {
        const note = `The export for June ${verb} all bookings ${ending}.`;
        const wrapper = `<div class="text-muted" role="status"><p>Ready.</p><p>${note}</p><button>Export</button></div>`;
        assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
        assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
          [`beside <h2> "Reports" above <table>: ${note}`]);
      }
    }
    for (const note of [
      'The export for June lists completed bookings completed.',
      'The export for June highlights cancelled bookings completed.',
      'The export for June reports on all bookings completed.',
      'The export for June reports on bookings completed.',
      'The export for June 2026 reports on all bookings completed.',
      'The export for June and July reports on all bookings completed.',
      'The export for Q2 reports on all bookings completed.',
      'The export for June detailed all bookings completed.',
      'The export for June lists pending bookings completed.',
    ]) {
      const wrapper = `<div class="text-muted" role="status"><p>Ready.</p><p>${note}</p><button>Export</button></div>`;
      assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
      assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
        [`beside <h2> "Reports" above <table>: ${note}`]);
    }
  });
  it('keeps abbreviations and decimals inside one note', { timeout: 1000 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const note = 'Updated nightly, e.g. 3.14 hours after close, so yesterday stays open.';
    const wrapper = `<div class="text-muted"><p>${note}</p><button>Export</button></div>`;
    assert.deepEqual(spans(table + wrapper, 'table-footnote'), [`under <table>: ${note}`]);
    assert.deepEqual(spans(`<h2>Reports</h2>${wrapper}${table}`, 'table-aside'),
      [`beside <h2> "Reports" above <table>: ${note.slice(0, 70)}`]);
  });
  it('scans repeated groups in one live sentence with bounded growth', { timeout: 2500 }, () => {
    const table = '<table><tr><td>12</td></tr></table>';
    const group = '<small>all bookings selected in this table every morning</small> and ';
    const source = (count, live = true) => table +
      `<div${live ? ' role="status"' : ''}>Export for ${group.repeat(count)}records remain pending.<p>Ready.</p><button>Export</button></div>`;
    const small = source(200);
    const large = source(1600);
    for (const input of [small, large]) {
      assert.ok(detect(input, { level: 1, kind: 'artifact', ext: 'html' }).findings
        .some((finding) => finding.rule === 'table-footnote'));
    }
    const result = growthLimit({
      smallRun: () => detect(small, { level: 1, kind: 'artifact', ext: 'html' }),
      largeRun: () => detect(large, { level: 1, kind: 'artifact', ext: 'html' }),
      floor: 120,
      ratio: 12,
    });
    assert.ok(detect(source(1600, false), { level: 1, kind: 'artifact', ext: 'html' }).findings
      .some((finding) => finding.rule === 'table-footnote'));
    assert.ok(result.ok, `Repeated live groups grew too fast: ${JSON.stringify(result)}`);
  });
  it('reads one shape on both sides as one value and a changed word as a second fact', { timeout: 1000 }, () => {
    lacks('<p><span>1920 px · 1080 px</span></p>', 'middot-two-facts');
    lacks('<p><span>10 km/h · 20 km/h</span></p>', 'middot-two-facts');
    lacks('<p><span>Q1 2024 · Q2 2024</span></p>', 'middot-two-facts');
    lacks('<p><span>Step 1 · Step 2</span></p>', 'middot-two-facts');
    has('<p><span>14 · 1 lost</span></p>', 'middot-two-facts');
    has('<p><span>1 h · 30 min</span></p>', 'middot-two-facts');
  });
  it('flags two different counts and a rating joined with its review count', { timeout: 1000 }, () => {
    has('<p><span>11 services · 5 regions</span></p>', 'middot-two-facts');
    has('<p><span>14 open · 3 closed</span></p>', 'middot-two-facts');
    has('<p><span>4.5 · 2,310 reviews</span></p>', 'middot-two-facts');
  });
  it('reads a state beside a quantity as two facts, and a label or a unit as one', { timeout: 1000 }, () => {
    has('<p><span>Unpaid · 3 days overdue</span></p>', 'middot-two-facts');
    has('<p><span>Overdue · 3 days</span></p>', 'middot-two-facts');
    lacks('<p><span>radius 8 · shadow</span></p>', 'middot-two-facts');
    lacks('<p><span>us-east-1 · degraded</span></p>', 'middot-two-facts');
    lacks('<p><span>req/s · 15m avg</span></p>', 'middot-two-facts');
    lacks('<p><span>events · 24h, hourly</span></p>', 'middot-two-facts');
    lacks('<p><span>12 of 34 bookings · sorted by date</span></p>', 'middot-two-facts');
    lacks('<p><span>Dana Lim · 4 October 2026</span></p>', 'middot-two-facts');
    lacks('<p><span>Paid · 2 hours ago</span></p>', 'middot-two-facts');
  });
  // A word or two is the whole gate, so a label joined to its own value and a
  // count joined to a two-word sort order are pairs as well. Neither appears in
  // the 4,781-file sweep; both are recorded here so the reading is deliberate.
  it('reads a label joined to its value, and a count joined to a short sort order', { timeout: 1000 }, () => {
    has('<p><span>Deposit · 600 kr</span></p>', 'middot-two-facts');
    has('<p><span>12 results · Newest first</span></p>', 'middot-two-facts');
    has('<p><span>Unpaid · 1999 items</span></p>', 'middot-two-facts');
    has('<p><span>Unpaid · 3 Marchers</span></p>', 'middot-two-facts');
    has("<p><span>Wi-Fi · 3 devices</span></p>", 'middot-two-facts');
    lacks('<p><span>A/B · 3 variants</span></p>', 'middot-two-facts');
  });
  it('reads colored side-border utilities', { timeout: 1000 }, () => {
    has('<section class="border-l-4 border-purple-500">Notes</section>', 'accent-bar');
  });
  it('reads arbitrary utility values', { timeout: 1000 }, () => {
    has('<button class="ease-[cubic-bezier(.3,1.5,.4,1)]">Read notes</button>', 'bounce-easing');
    has('<div class="shadow-[0_0_24px_#a855f7]">Notes</div>', 'glow-shadow');
  });
  it('reads text clipping, stat sizes and bounce utilities', { timeout: 1000 }, () => {
    has('<h1 class="bg-gradient-to-r from-pink-500 to-purple-600 bg-clip-text">Notes</h1>', 'gradient-text');
    has('<strong class="text-6xl">99%</strong>', 'big-number-stat');
    has('<span class="animate-bounce">Notes</span>', 'bounce-easing');
  });
  it('reads color-first glow shadows', { timeout: 1000 }, () => {
    has('<section style="box-shadow:rgba(168,85,247,.5) 0 0 30px">Notes</section>', 'glow-shadow');
  });
  it('reads the serif cream and terracotta palette', { timeout: 1000 }, () => {
    has('<body style="font-family:Georgia,serif;background:#faf7f0;color:#c1653f">Notes</body>', 'stock-palette');
  });
  // Issue #111: a cream page with amber and forest-green accents and sans-serif
  // type, all set through CSS custom properties.
  it('reads the cream palette with amber and green accents through custom properties', { timeout: 1000 }, () => {
    has(fs.readFileSync(path.join(fixtures, 'slop-ui-stock-palette-cream-earth.html'), 'utf8'), 'stock-palette');
  });
  it('reads a declaration that follows a comment', { timeout: 1000 }, () => {
    has('<style>:root { --ink: #1d2a2a; /* text */ --paper: #f3efe3; /* page */ --amber: #8a5a14; /* late */ --leaf: #3f6f35; }' +
      ' body { background: var(--paper); } .a { color: var(--amber); } .b { color: var(--leaf); }</style><p class="a">Late</p><p class="b">Done</p>', 'stock-palette');
  });
  it('recognizes bounce and elastic animation names', { timeout: 1000 }, () => {
    for (const name of ['bounce', 'elastic', 'easeOutBack']) has(`<style>.item { animation: ${name} 1s; }</style><div class="item">Notes</div>`, 'bounce-easing');
  });

  const nearMisses = [
    ['gradient-text', '<style>h1 { background: linear-gradient(90deg, red, orange); }</style><h1>Notes</h1>'],
    ['ai-gradient', '<div style="background:linear-gradient(90deg, #555, #ddd)">Notes</div>'],
    ['glow-shadow', '<div style="box-shadow:0 0 24px #777">Notes</div>'],
    ['glow-shadow', '<div style="box-shadow:0 4px 24px purple">Notes</div>'],
    ['glow-shadow', '<div style="box-shadow:0 0 10px #777, 0 5px 10px #a855f7">Notes</div>'],
    ['glassmorphism', '<div style="filter:blur(4px)">Notes</div>'],
    ['nested-cards', '<div class="card">North</div><div class="card">South</div>'],
    ['bounce-easing', '<div style="transition:opacity 200ms cubic-bezier(.2,0,.8,1)">Notes</div>'],
    ['accent-bar', '<section class="card" style="border-left:4px solid #aaa">Notes</section>'],
    ['pill-radius', '<img class="avatar" style="border-radius:50%" src="a.png" alt="Portrait">'],
    ['big-number-stat', '<strong style="font-size:24px">99%</strong>'],
    ['big-number-stat', '<h1 style="font-size:64px">Station records</h1>'],
    ['big-number-stat', '<table><tr><td><span style="font-size:64px">99</span></td></tr></table>'],
    ['emoji-icon', '<p>She sent a 🚀 after the launch.</p>'],
    ['emoji-icon', '<code>🚀</code>'],
    ['emoji-icon', '<h2><span>🚀</span> Records</h2>'],
    ['family-ceiling', '<p style="font-family:Arial, Helvetica, Verdana, Tahoma, sans-serif">Notes</p>'],
    ['stock-display-face', '<p style="font-family:Inter,sans-serif;font-size:16px">Notes</p>'],
    ['mono-uppercase-label', '<code style="font-family:monospace;text-transform:uppercase;letter-spacing:.1em">GET</code>'],
    ['accent-budget', '<style>.a { color:#2563eb } .b { color:#e11d48 } .c { background:#eff6ff } .d { background:#fef2f2 }</style>'],
    ['hairline-grid', '<section style="display:grid"><div style="border:1px solid #ddd">North</div><div style="border:1px solid #ddd">South</div></section>'],
    ['double-edge', '<section style="border:1px solid #ddd;background:white">Notes</section>'],
    ['button-drift', '<button style="height:32px">Read</button><button style="height:40px">Save</button>'],
    ['everything-centred', '<p style="text-align:center">North station</p><p>Records</p>'],
    ['everything-centred', '<style>body { text-align:center } p { text-align:left }</style><p>Records</p>'],
    ['stock-palette', '<body style="background:white;color:#ccff00">Records</body>'],
    ['stock-palette', '<style>:root { --bg: #ffffff; --accent: #25566b; } body { background: var(--bg); font-family: sans-serif; } a { color: var(--accent); }</style><a href="/r">Records</a>'],
    ['stock-palette', '<style>:root { --bg: #ffffff; --warn: #875000; --ok: #2c6639; } body { background: var(--bg); } .a { color: var(--warn); } .b { color: var(--ok); }</style><p class="a">Late</p><p class="b">Done</p>'],
    ['stock-palette', '<style>body { background: #fff; } .w { background: #fef3c7; color: #92400e; } .o { background: #dcfce7; color: #166534; } p { color: #a16207; }</style><span class="w">Late</span><span class="o">Done</span><p>Notes</p>'],
    ['stock-palette', '<style>:root { --paper: #f4efe3; --warn: #875000; } body { background: var(--paper); color: #1d2a2a; } .a { color: var(--warn); }</style><p class="a">Late</p>'],
    ['middot-two-facts', '<p><span>28 March 09:40 · System</span></p>'],
    ['middot-two-facts', '<p><span>1920 px · 1080 px</span></p>'],
    ['middot-two-facts', '<p><span>3 · 4 = 12</span></p>'],
    ['middot-two-facts', '<p><span>12 of 34 bookings · sorted by date</span></p>'],
  ];
  for (const [index, [rule, source]] of nearMisses.entries()) {
    it(`${rule} leaves near miss ${index + 1} alone`, { timeout: 1000 }, () => lacks(source, rule));
  }
});


describe('UI scan bounds', { timeout: 3000 }, () => {
  it('scans 2500 nodes with inline styles within the budget', { timeout: 2500 }, () => {
    const source = '<main>' + '<p style="color:#333">Station record</p>'.repeat(2500) + '</main>';
    assert.deepEqual(scan(source).findings, []);
  });
  it('scans 200KB brace-free CSS within the budget', { timeout: 2500 }, () => {
    assert.deepEqual(scan('.unclosed-selector '.repeat(11000), 'sample.css').findings, []);
  });
  it('scans a deeply nested button within the budget', { timeout: 2500 }, () => {
    const source = '<button>' + '<div>'.repeat(18000) + 'Open settings' + '</div>'.repeat(18000) + '</button>';
    assert.equal(scan(source).findings.filter((finding) => finding.rule === 'multiword-control').length, 1);
  });
  it('scans deeply nested status badges within the budget', { timeout: 1500 }, () => {
    const source = '<main>' + '<div class="status-badge">'.repeat(6000) + 'Active' + '</div>'.repeat(6000) + '</main>';
    assert.deepEqual(scan(source).findings.filter((finding) => finding.rule === 'restated-status-badge'), []);
  });
  it('scans deeply nested count paragraphs within the budget', { timeout: 1500 }, () => {
    const source = '<main>' + '<p>'.repeat(6000) + '25 of 214 results' + '</p>'.repeat(6000) + '</main>';
    assert.deepEqual(scan(source).findings.filter((finding) => finding.rule === 'restated-table-count'), []);
  });
});

describe('table-footnote and emoji-icon boundaries', { timeout: 1000 }, () => {
  const table = '<table><tr><th>Item</th><th>Cost</th></tr><tr><td>A</td><td>10</td></tr></table>';
  it('leaves an ordinary sentence with "values in" in a list after a table alone', { timeout: 1000 }, () => {
    lacks(`<div>${table}</div><ul><li>Whether the numeric values in the returned object are bigints. Default: false.</li></ul>`, 'table-footnote');
  });
  it('still flags a basis line that opens with the noun', { timeout: 1000 }, () => {
    has(`${table}<p>Amounts in EUR, VAT excluded.</p>`, 'table-footnote');
    has(`${table}<p>All amounts in EUR, VAT excluded.</p>`, 'table-footnote');
    has(`${table}<p class="note">USD = US dollars; M = million; B = billion.</p>`, 'table-footnote');
  });
  it('skips the dingbat check mark in a table cell and flags it elsewhere', { timeout: 1000 }, () => {
    lacks('<table><tr><th>Feature</th><th>Supported</th></tr><tr><td>Export</td><td>✔</td></tr></table>', 'emoji-icon');
    has('<table><tr><td>Export</td><td>\u{1F680}</td></tr></table>', 'emoji-icon');
    has('<div><span>✔</span> Done</div>', 'emoji-icon');
  });
});

describe('mono-noncode type labels', { timeout: 1000 }, () => {
  const css = '<style>.ref{font-family:SFMono-Regular,Menlo,monospace}</style>';
  it('treats an angle-bracket type label and a type or code class as code', { timeout: 1000 }, () => {
    lacks(`${css}<a class="ref">&lt;Object&gt;</a>`, 'mono-noncode');
    lacks(`${css}<a class="ref">&lt;string[]&gt;</a>`, 'mono-noncode');
    lacks(`${css}<span class="ref type">Object</span>`, 'mono-noncode');
    lacks(`${css}<span class="ref code-ref">x</span>`, 'mono-noncode');
  });
  it('still flags monospace on a metadata line', { timeout: 1000 }, () => {
    has(`${css}<p class="ref">Updated 3 days ago by the team</p>`, 'mono-noncode');
    has(`${css}<span class="ref typewriter">Hello there</span>`, 'mono-noncode');
  });
});

describe('implied end tags', { timeout: 1000 }, () => {
  const { markupElements } = require('./lib/html');
  const css = '<style>li{border:1px solid #ccc;border-radius:8px;background:#fff}</style>';
  const parentTags = (html) => markupElements(html).map((el) => [el.tag, el.parent < 0 ? null : markupElements(html)[el.parent].tag]);
  it('does not nest an unclosed list item in the one before it', { timeout: 1000 }, () => {
    lacks(`${css}<ul><li>a<li>b<li>c</ul>`, 'nested-cards');
    lacks(`${css}<ul><li>a</li><li>b</li><li>c</li></ul>`, 'nested-cards');
    assert.deepEqual(parentTags('<ul><li>a<li>b<li>c</ul>').filter(([tag]) => tag === 'li'), [['li', 'ul'], ['li', 'ul'], ['li', 'ul']]);
  });
  it('closes p, dt, dd, tr, td, th and option the way a browser does', { timeout: 1000 }, () => {
    const sibling = (html, tag, parent) => assert.deepEqual(
      parentTags(html).filter(([name]) => name === tag).map(([, up]) => up), parent, html);
    sibling('<div><p>a<p>b</div>', 'p', ['div', 'div']);
    sibling('<dl><dt>a<dd>b<dt>c<dd>d</dl>', 'dd', ['dl', 'dl']);
    sibling('<table><tr><td>a<td>b<tr><td>c</table>', 'td', ['tr', 'tr', 'tr']);
    sibling('<table><tr><th>a<th>b<tr><td>c</table>', 'th', ['tr', 'tr']);
    sibling('<select><option>a<option>b</select>', 'option', ['select', 'select']);
    sibling('<select><option>a<optgroup><option>b</optgroup></select>', 'optgroup', ['select']);
    sibling('<select><optgroup><option>a<optgroup><option>b</select>', 'optgroup', ['select', 'select']);
  });
  it('closes an open p at a block start tag', { timeout: 1000 }, () => {
    const sibling = (html, tag) => assert.deepEqual(
      parentTags(html).filter(([name]) => name === tag).map(([, up]) => up), ['x-wrap'], html);
    for (const tag of ['address', 'article', 'aside', 'blockquote', 'details', 'div', 'dl', 'fieldset', 'figcaption',
      'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'menu', 'nav', 'ol',
      'pre', 'section', 'table', 'ul']) sibling(`<x-wrap><p>a<${tag}>b</${tag}></x-wrap>`, tag);
    sibling('<x-wrap><p>a <b>b<div>c</div></x-wrap>', 'div');
    assert.deepEqual(parentTags('<div><p><span>a</span></p></div>').filter(([name]) => name === 'span'), [['span', 'p']]);
  });
  it('sees the table after an unclosed p', { timeout: 1000 }, () => {
    const html = '<section><p>3 of the 214 payouts this year<table><thead><tr><th>Payout</th></tr></thead><tbody><tr><td>A</td></tr><tr><td>B</td></tr><tr><td>C</td></tr></tbody></table></section>';
    const rule = RULES.find((r) => r.id === 'restated-table-count');
    assert.equal(rule.test(parse(html, { ext: 'html' })).length, 1);
  });
  it('keeps a list inside a list item nested', { timeout: 1000 }, () => {
    const found = parentTags('<ul><li>a<ul><li>b<li>c</ul><li>d</ul>').filter(([tag]) => tag === 'li');
    assert.deepEqual(found, [['li', 'ul'], ['li', 'ul'], ['li', 'ul'], ['li', 'ul']]);
    const els = markupElements('<ul><li>a<ul><li>b<li>c</ul><li>d</ul>');
    assert.equal(els[3].parent, 2);
  });
});
