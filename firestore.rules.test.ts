import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesSource = fs.readFileSync('firestore.rules', 'utf8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));

test('firestore.rules starts with rules_version 2 and default-deny safety net', () => {
  assert.match(rulesSource, /rules_version = '2';/);
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('every collection in firebase-blueprint.json has an explicit match block', () => {
  const paths = Object.keys(blueprint.firestore);
  for (const path of paths) {
    assert.ok(
      rulesSource.includes(`match ${path}`),
      `Missing match block for collection ${path}`
    );
  }
});

test('enforces email_verified check, strict keys hasOnly, and no get/exists inside allow list', () => {
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /data\.keys\(\)\.hasOnly\(/);
  const listLines = rulesSource
    .split('\n')
    .filter((line) => line.trim().startsWith('allow list:'));
  assert.ok(listLines.length >= 16);
  for (const line of listLines) {
    assert.ok(!line.includes('get('), `Forbidden get() in allow list: ${line}`);
    assert.ok(!line.includes('exists('), `Forbidden exists() in allow list: ${line}`);
  }
});

test('enforces double-entry invariant drLedger != crLedger and balanced reconciliation', () => {
  assert.match(rulesSource, /data\.drLedger != data\.crLedger/);
  assert.match(rulesSource, /data\.statementBalance == data\.clearedBalance/);
});
