// TC-R17 — UX brief P0-4 (2026-12-11): card identity + delete popup.
// An empty draft's card title is 'Untitled Draft' (the date appears
// once, on the meta line), and the delete confirmation names the
// report exactly as its card does, plus date · reviewer — never the
// module default title ('SAMPLE REVIEW RECAP').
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

const displayBody = extractFnBody(indexHtml, 'function getReportDisplayName(r)', 'getReportDisplayName');
const defaultTitleBody = extractFnBody(indexHtml, 'function isModuleDefaultTitle(title)', 'isModuleDefaultTitle');

const factory = new Function(
  'MODULE_THEMES',
  `function isModuleDefaultTitle(title) {${defaultTitleBody}}
   function getReportDisplayName(r) {${displayBody}}
   return { getReportDisplayName };`
);
const api = factory({
  'sample-review-recap': { pdfTitle: 'SAMPLE REVIEW RECAP', title: 'Recap', hub: { tagline: 'Sample Review Report' } },
  'prototype': { pdfTitle: 'PROTOTYPE SAMPLE REVIEW REPORT', title: 'Prototype', hub: { tagline: 'Sample Review Report' } },
  'pre-production': { pdfTitle: 'PRE-PRODUCTION SAMPLE REVIEW REPORT', title: 'Pre-Production', hub: { tagline: 'Sample Review Report' } },
});

describe('TC-R17 P0-4 card identity + delete confirmation', () => {
  it('TC-R17.1: empty draft (module default title + date + reviewer) → "Untitled Draft", date not duplicated into the title', () => {
    const name = api.getReportDisplayName({
      reportTitle: 'SAMPLE REVIEW RECAP', model: '', desc: '',
      date: '1-Dec-26', reviewer: 'agent',
    });
    assert.equal(name, 'Untitled Draft');
    assert.ok(!name.includes('1-Dec-26'), 'title must not repeat the meta-line date');
    assert.ok(!name.includes('RECAP'), 'title must not be the module default');
  });

  it('TC-R17.2: named report keeps Model · Description as its identity', () => {
    assert.equal(
      api.getReportDisplayName({ reportTitle: 'SAMPLE REVIEW RECAP', model: 'MD 2741', desc: 'Skylar', date: '1-Dec-26', reviewer: 'agent' }),
      'MD 2741 · Skylar'
    );
  });

  it('TC-R17.3: delete popup is wired to the card display name + date · reviewer, not getReportTitle', () => {
    assert.ok(indexHtml.includes('const delName = getReportDisplayName(r);'), 'delete popup uses the card display name');
    assert.ok(indexHtml.includes("const delMeta = [r.date, r.reviewer]"), 'delete popup carries the date · reviewer distinguisher');
    assert.ok(indexHtml.includes('Delete "${delName}'), 'delete popup message leads with the display name');
    assert.ok(!indexHtml.includes('Are you sure you want to delete "${title}"'), 'old module-title delete message is gone');
  });
});
