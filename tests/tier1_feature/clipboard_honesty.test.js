// TC-R15 — Clipboard honesty (v4.13.16, from the 2026-11-26 clipboard
// audit; Hung approved the fixes 2026-12-01). Two defects:
// (1) copyPhotoFromTarget showed '✓ Photo copied' unconditionally while
//     the system clipboard write ran fire-and-forget and its failure
//     was ignored — the clipboard could be empty/stale while the user
//     believed the copy succeeded (in-app paste masked it via the
//     internal copy buffer). Now the toast reports the REAL write
//     result; on failure it says so and the in-app copy still works.
// (2) Ctrl+V with every cover slot full silently overwrote cover
//     slot 1. resolvePasteTarget now flags that fallback
//     (coverOverwrite) and the paste handler asks via appConfirm
//     first; declining leaves all cover photos untouched. Explicit
//     targets (hover / tap-menu paste) are not gated.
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


const copyBody = extractFnBody(indexHtml, 'async function copyPhotoFromTarget(target, element = null)', 'copyPhotoFromTarget');

function makeCopy(clipboardImpl, photoData) {
  const toasts = [];
  const factory = new Function(
    'getPhotoDataByTarget', 'copyDataUrlToClipboard', 'showToast', 'highlightTarget', 'sessionStorage',
    `let _appCopiedPhoto = null;
     async function copyPhotoFromTarget(target, element = null) {${copyBody}}
     return { copyPhotoFromTarget, getCopied: () => _appCopiedPhoto };`
  );
  const api = factory(
    () => photoData,
    clipboardImpl,
    (m) => toasts.push(m),
    () => {},
    { setItem() {}, getItem: () => null }
  );
  return { ...api, toasts };
}

const PHOTO = { original: 'data:image/jpeg;base64,ORIG', img: 'data:image/jpeg;base64,DISP' };
const TARGET = { type: 'slot', key: 'Cover_1' };

describe('TC-R15: clipboard honesty', () => {
  it('TC-R15.1: the success toast waits for a real clipboard write', async () => {
    const { copyPhotoFromTarget, toasts, getCopied } = makeCopy(async () => ({ size: 10, hash: 'h1' }), PHOTO);
    await copyPhotoFromTarget(TARGET);
    assert.deepEqual(toasts, ['✓ Photo copied (Ctrl+C)']);
    assert.equal(getCopied().clipSize, 10, 'the written blob fingerprint is stored');
    assert.equal(getCopied().clipHash, 'h1');
  });

  it('TC-R15.2: a failed write gets an honest toast, never the success one', async () => {
    const { copyPhotoFromTarget, toasts, getCopied } = makeCopy(async () => false, PHOTO);
    await copyPhotoFromTarget(TARGET);
    assert.ok(!toasts.includes('✓ Photo copied (Ctrl+C)'), 'no fake success');
    assert.deepEqual(toasts, ['System copy failed — in-app paste still works']);
    assert.equal(getCopied().original, PHOTO.original, 'the in-app copy buffer still holds the photo');
    assert.equal(getCopied().clipSize, undefined, 'no fingerprint is stored for a write that never happened');
  });

  it('TC-R15.3: a rejected write is treated exactly like a failed one', async () => {
    const { copyPhotoFromTarget, toasts } = makeCopy(async () => { throw new Error('denied'); }, PHOTO);
    await copyPhotoFromTarget(TARGET);
    assert.deepEqual(toasts, ['System copy failed — in-app paste still works']);
  });

  it('TC-R15.4: no photo still reports no photo and writes nothing', async () => {
    let writes = 0;
    const { copyPhotoFromTarget, toasts } = makeCopy(async () => { writes++; return { size: 1, hash: 'x' }; }, null);
    const ok = await copyPhotoFromTarget(TARGET);
    assert.equal(ok, false);
    assert.deepEqual(toasts, ['No photo to copy']);
    assert.equal(writes, 0);
  });

  it('TC-R15.5: the cover-overwrite fallback is flagged and gated by a confirm', () => {
    assert.ok(indexHtml.includes("return { target: { type: 'slot', key: firstSlot, containerId: 'coverGrid', section: 'cover' }, element: el, coverOverwrite: true };"),
      'the all-full fallback return carries coverOverwrite');
    assert.ok(indexHtml.includes("return { target: { type: 'slot', key: emptySlot, containerId: 'coverGrid', section: 'cover' }, element: el };"),
      'the empty-slot return stays ungated');
    assert.ok(indexHtml.includes('if (resolved.coverOverwrite) {'),
      'the paste handler checks the flag');
    assert.ok(indexHtml.includes("appConfirm('All cover photo slots are full. The pasted photo will REPLACE the photo in the first cover slot."),
      'the confirm names exactly what will be replaced');
    assert.ok(indexHtml.includes("showToast('Paste cancelled — cover photos unchanged')"),
      'declining reports that nothing changed');
  });
});
