// TC-R18 — UX brief P0-1 + P0-3 (2026-12-11, Hung approved the
// breadcrumb/back-to-list/hash-routing proposal and lazy-create
// option (b): discard a just-created draft left completely untouched).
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

const labelBody = extractFnBody(indexHtml, 'function moduleRouteLabel(modKey)', 'moduleRouteLabel');
const hashForBody = extractFnBody(indexHtml, 'function routeHashFor(modKey, reportId)', 'routeHashFor');
const parseBody = extractFnBody(indexHtml, 'function parseRouteHash(hash)', 'parseRouteHash');
const fingerprintBody = extractFnBody(indexHtml, 'function reportContentFingerprint(r)', 'reportContentFingerprint');

const factory = new Function(
  'MODULE_THEMES', 'MODULE_ROUTE_SLUGS', 'ROUTE_SLUG_MODULES',
  `function moduleRouteLabel(modKey) {${labelBody}}
   function routeHashFor(modKey, reportId) {${hashForBody}}
   function parseRouteHash(hash) {${parseBody}}
   function reportContentFingerprint(r) {${fingerprintBody}}
   return { moduleRouteLabel, routeHashFor, parseRouteHash, reportContentFingerprint };`
);
const api = factory(
  {
    'sample-review-recap': { hub: { num: '01', title: 'Recap' } },
    'prototype': { hub: { num: '02', title: 'Prototype' } },
    'pre-production': { hub: { num: '03', title: 'Pre-Production' } },
  },
  { 'sample-review-recap': 'recap', 'prototype': 'prototype', 'pre-production': 'pre-production' },
  { 'recap': 'sample-review-recap', 'prototype': 'prototype', 'pre-production': 'pre-production' }
);

describe('TC-R18 P0-1 hash routing', () => {
  it('TC-R18.1: module hashes parse to module routes', () => {
    assert.deepEqual(api.parseRouteHash('#/recap'), { moduleId: 'sample-review-recap', reportId: null });
    assert.deepEqual(api.parseRouteHash('#/prototype'), { moduleId: 'prototype', reportId: null });
    assert.deepEqual(api.parseRouteHash('#/pre-production/'), { moduleId: 'pre-production', reportId: null });
  });

  it('TC-R18.2: report hashes parse with the report id (decoded)', () => {
    assert.deepEqual(api.parseRouteHash('#/prototype/1733900000000'), { moduleId: 'prototype', reportId: '1733900000000' });
    assert.deepEqual(api.parseRouteHash('#/recap/abc%20def'), { moduleId: 'sample-review-recap', reportId: 'abc def' });
  });

  it('TC-R18.3: unknown or empty hashes are not routes', () => {
    assert.equal(api.parseRouteHash(''), null);
    assert.equal(api.parseRouteHash('#/'), null);
    assert.equal(api.parseRouteHash('#/settings'), null);
    assert.equal(api.parseRouteHash('#recap'), null);
  });

  it('TC-R18.4: routeHashFor round-trips through parseRouteHash', () => {
    for (const [modKey, id] of [['sample-review-recap', null], ['prototype', '42'], ['pre-production', 'x y']]) {
      const hash = api.routeHashFor(modKey, id);
      assert.deepEqual(api.parseRouteHash(hash), { moduleId: modKey, reportId: id });
    }
    assert.equal(api.routeHashFor('nope', '1'), '');
  });

  it('TC-R18.5: breadcrumb/back labels are the numbered module names', () => {
    assert.equal(api.moduleRouteLabel('sample-review-recap'), '01 Recap');
    assert.equal(api.moduleRouteLabel('pre-production'), '03 Pre-Production');
    assert.equal(api.moduleRouteLabel('nope'), '');
  });

  it('TC-R18.6: breadcrumb, back-to-list button and hash sync are wired', () => {
    assert.ok(indexHtml.includes('id="moduleBreadcrumb"'), 'dashboard breadcrumb exists');
    assert.ok(indexHtml.includes('id="moduleBreadcrumbCurrent"'), 'breadcrumb current-module slot exists');
    assert.ok(indexHtml.includes('id="btnBackToList"'), 'editor back-to-list button exists');
    assert.ok(indexHtml.includes('routeHashFor(currentActiveModule, p.reportId)'), 'navPush writes the report hash');
    assert.ok(indexHtml.includes('applyInitialRoute()'), 'boot applies the initial route');
  });
});

function freshDraft() {
  return {
    id: '1733900000000', moduleType: 'sample-review-recap',
    reportTitle: 'SAMPLE REVIEW RECAP', model: '', desc: '', dim: '',
    date: '11-Dec-26', factory: '', reviewer: 'agent', numS: 1, numR: 1,
    checks: { stage: {}, sample: {}, comfort: {}, rating: {} },
    coverPhotos: {}, coverTitles: {}, prodPhotos: [], dimensions: null,
    dimNotes: '', assemblyPhotos: [], assemblyNotes: '', watchoutPhotos: [],
    watchoutNotes: '', bvRows: [{ test: 'A', result: 'pending', remark: '' }],
    testingPhotos: [], testingNotes: '',
    checklist: [{ id: 'g1', items: [{ id: 'ci_1', status: null }] }],
    checklistPhotos: [], checklistNotes: '', comparisonPhotos: [],
    comparisonNotes: '', docAttachments: [], docNotes: '',
    bvAttachments: [], bvNotes: '', greenlabelPhotos: [], greenlabelNotes: '',
    modules: [{ id: 'sec_overall', name: 'Overview', type: 'overall' }],
  };
}

describe('TC-R18 P0-3 pristine-draft fingerprint', () => {
  it('TC-R18.7: untouched content fingerprints identically (incl. DOM-sync string coercion)', () => {
    const a = freshDraft();
    const b = freshDraft();
    b.numS = '1'; // syncReportFieldsFromDOM writes DOM strings back
    b.numR = '1';
    assert.equal(api.reportContentFingerprint(a), api.reportContentFingerprint(b));
  });

  it('TC-R18.8: open-time churn (updatedAt, thumbnail, backfill flags) is not an edit', () => {
    const a = freshDraft();
    const b = freshDraft();
    b.updatedAt = Date.now();
    b.thumbSmall = 'data:image/jpeg;base64,XYZ';
    b.recapTestingBackfilled = true;
    assert.equal(api.reportContentFingerprint(a), api.reportContentFingerprint(b));
  });

  it('TC-R18.9: any real edit changes the fingerprint', () => {
    const base = api.reportContentFingerprint(freshDraft());
    const edited = [
      { model: 'MD 2741' },
      { desc: 'Skylar' },
      { factory: 'NHAN HOANG' },
      { coverPhotos: { Cover_1: 'data:image/jpeg;base64,AAA' } },
      { checklist: [{ id: 'g1', items: [{ id: 'ci_1', status: 'yes' }] }] },
      { watchoutNotes: 'note' },
      { modules: [{ id: 'sec_overall', name: 'Renamed', type: 'overall' }] },
    ];
    for (const patch of edited) {
      const d = Object.assign(freshDraft(), patch);
      assert.notEqual(api.reportContentFingerprint(d), base, JSON.stringify(patch));
    }
  });

  it('TC-R18.10: discard is hooked into goHome and armed by newReport after open', () => {
    assert.ok(indexHtml.includes('const discardedPristine = await discardPristineDraftIfAny();'), 'goHome checks pristine before flushing');
    assert.ok(indexHtml.includes('pristineDraft = { id: id, fingerprint: reportContentFingerprint(D) };'), 'newReport arms the pristine baseline after opening');
  });
});
