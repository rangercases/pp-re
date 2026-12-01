// TC-R16 — Dimensions Pending + Checklist N/A (team P1/N/A handover on
// v4.13.17, Hung approved N/A 2026-12-01; tests added by Muse per his
// instruction: 5 Dimensions Pending cases + N/A tally coverage).
// Dimensions: an unmeasured row (missing Drawing, missing Actual, 0/0,
// or a legacy row saved 'color-green' before it was ever measured) must
// resolve to 'color-pending' at render/PDF time — never print as OK.
// Checklist: 'na' is excluded from the Pass/Fail denominator, listed
// when > 0, and changes nothing when no item is N/A (REC-2 identical).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '../..');

const indexHtml = fs.readFileSync(path.resolve(projectRoot, 'index.html'), 'utf8');

function extract(source, pattern, label) {
  const match = source.match(pattern);
  assert.ok(match, `${label} must be present in index.html`);
  return match[1] !== undefined ? match[1] : match[0];
}
function extractFnBody(source, signature, label) {
  const pattern = new RegExp(signature.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([\\s\\S]*?)\\n    \\}');
  return extract(source, pattern, label);
}

const measuredBody = extractFnBody(indexHtml, 'function isDimensionMeasured(dimension)', 'isDimensionMeasured');
const resolveBody = extractFnBody(indexHtml, 'function resolveDimensionColor(dimension)', 'resolveDimensionColor');
const autoBody = extractFnBody(indexHtml, 'function getAutomaticDimensionColor(dimension)', 'getAutomaticDimensionColor');

const dimFactory = new Function(
  `function isDimensionMeasured(dimension) {${measuredBody}}
   function getAutomaticDimensionColor(dimension) {${autoBody}}
   function resolveDimensionColor(dimension) {${resolveBody}}
   return { isDimensionMeasured, resolveDimensionColor, getAutomaticDimensionColor };`
);
const dims = dimFactory();

describe('TC-R16 Dimensions Pending — unmeasured rows never resolve to OK', () => {
  it('TC-R16.1 empty row (no Drawing, no Actual) is Pending', () => {
    assert.equal(dims.isDimensionMeasured({}), false);
    assert.equal(dims.resolveDimensionColor({}), 'color-pending');
    assert.equal(dims.resolveDimensionColor({ name: 'Seat height' }), 'color-pending');
  });

  it('TC-R16.2 Drawing only is Pending', () => {
    const d = { drawing: '450', drawingUnit: 'mm' };
    assert.equal(dims.isDimensionMeasured(d), false);
    assert.equal(dims.resolveDimensionColor(d), 'color-pending');
  });

  it('TC-R16.3 Actual only is Pending', () => {
    const d = { actual: '450', actualUnit: 'mm' };
    assert.equal(dims.isDimensionMeasured(d), false);
    assert.equal(dims.resolveDimensionColor(d), 'color-pending');
  });

  it('TC-R16.4 0/0 counts as unmeasured — Pending, not OK', () => {
    const d = { drawing: '0', actual: '0' };
    assert.equal(dims.isDimensionMeasured(d), false);
    assert.equal(dims.resolveDimensionColor(d), 'color-pending');
    assert.equal(dims.getAutomaticDimensionColor(d), null);
  });

  it('TC-R16.5 legacy row saved color-green but never measured resolves to Pending at render time', () => {
    const legacy = { name: 'Width', color: 'color-green' };
    assert.equal(dims.resolveDimensionColor(legacy), 'color-pending');
    const legacyPartial = { name: 'Depth', color: 'color-green', drawing: '800' };
    assert.equal(dims.resolveDimensionColor(legacyPartial), 'color-pending');
  });

  it('TC-R16.6 measured rows keep the QA manual override', () => {
    assert.equal(dims.resolveDimensionColor({ drawing: '100', actual: '100', color: 'color-red' }), 'color-red');
    assert.equal(dims.resolveDimensionColor({ drawing: '100', actual: '100', color: 'color-orange' }), 'color-orange');
    assert.equal(dims.resolveDimensionColor({ drawing: '100', actual: '130', color: 'color-blue' }), 'color-blue');
  });

  it('TC-R16.7 measured rows without a stored colour fall back to the automatic thresholds', () => {
    assert.equal(dims.resolveDimensionColor({ drawing: '100', actual: '100' }), 'color-green');
    assert.equal(dims.resolveDimensionColor({ drawing: '100', actual: '115' }), 'color-orange');
    assert.equal(dims.resolveDimensionColor({ drawing: '100', actual: '130' }), 'color-red');
  });

  it('TC-R16.8 editor, PDF and defaults are wired through resolveDimensionColor / color-pending', () => {
    assert.ok(indexHtml.includes('renderDimStatusShape(resolveDimensionColor(d))'), 'editor badge resolves at render time');
    assert.ok(indexHtml.includes('const effColor = resolveDimensionColor(d);'), 'PDF status resolves at export time');
    assert.ok(indexHtml.includes('value="color-pending"'), 'status select offers Pending');
    assert.ok(indexHtml.includes("color: 'color-pending'"), 'new dimension rows default to Pending');
    assert.ok(indexHtml.includes("if (shapeType === 'color-pending' || shapeType === 'pending')"), 'PDF draws the neutral Pending shape');
  });
});

const summaryBody = extractFnBody(indexHtml, 'function buildRecapChecklistSummary(report)', 'buildRecapChecklistSummary');
const tallyBody = extractFnBody(indexHtml, 'function recapChecklistTallyText(summary, lang)', 'recapChecklistTallyText');

const chkFactory = new Function(
  'L',
  `function buildRecapChecklistSummary(report) {${summaryBody}}
   function recapChecklistTallyText(summary, lang) {${tallyBody}}
   return { buildRecapChecklistSummary, recapChecklistTallyText };`
);
const chk = chkFactory((vi, en) => en);

function reportWith(statuses) {
  return { checklist: [{ id: 'g1', items: statuses.map((s, i) => ({ id: 'ci_' + i, status: s })) }] };
}

describe('TC-R16 Checklist N/A — excluded from the Pass/Fail denominator', () => {
  it('TC-R16.9 summary counts N/A separately and out of pending', () => {
    const s = chk.buildRecapChecklistSummary(reportWith(['yes', 'no', 'na', null]));
    assert.deepEqual(
      { total: s.total, applicable: s.applicable, passed: s.passed, failed: s.failed, na: s.na, pending: s.pending },
      { total: 4, applicable: 3, passed: 1, failed: 1, na: 1, pending: 1 }
    );
  });

  it('TC-R16.10 with no N/A the tally is identical to REC-2', () => {
    const s = chk.buildRecapChecklistSummary(reportWith(['yes', 'yes', 'no']));
    assert.equal(s.applicable, s.total);
    assert.equal(s.na, 0);
    const text = chk.recapChecklistTallyText(s, 'en');
    assert.equal(text, 'Checklist: 2/3 passed · 1 failed');
    assert.ok(!text.includes('N/A'));
  });

  it('TC-R16.11 tally lists N/A and uses the applicable denominator', () => {
    const s = chk.buildRecapChecklistSummary(reportWith(['yes', 'no', 'na', null]));
    const text = chk.recapChecklistTallyText(s, 'en');
    assert.ok(text.includes('1/3 passed'), text);
    assert.ok(text.includes('1 N/A'), text);
    assert.ok(text.includes('1 pending'), text);
  });

  it('TC-R16.12 editor and PDF expose the N/A state', () => {
    assert.ok(indexHtml.includes("toggleChecklistStatus(${gIdx}, ${iIdx}, 'na')"), 'editor segmented control has an N/A button');
    assert.ok(indexHtml.includes('active-na'), 'N/A button has its own active style');
    assert.ok(indexHtml.includes('const colNaW = 12;'), 'PDF checklist table reserves the N/A column');
    assert.ok(indexHtml.includes("doc.text('N/A'"), 'PDF renders the N/A label');
  });

  it('TC-R16.13 module gear button is detached from the tab scroll track', () => {
    assert.ok(indexHtml.includes('id="tabsScroll"'), 'tab scroll track exists');
    assert.ok(indexHtml.includes('id="btnAddModuleTab"'), 'gear button exists in static markup');
    assert.ok(!indexHtml.includes('tabsRow.appendChild(addBtn)'), 'gear button is no longer appended inside #tabsRow');
  });
});
