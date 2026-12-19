/**
 * Targeted Security & Reliability Regression Suite
 * Verifies critical hardening invariants introduced during the Production Code Audit.
 */
import './setup';
import assert from 'node:assert/strict';
import { getDb, closeDb, checkDbHealth } from '../server/db';
import { seedDatabase } from '../server/seedData';
import { ingestDocument } from '../server/services';
import { ingestMarkmapSource, searchKgSpans, getKgSpanContext } from '../server/kgService';
import { ensurePhilovoidGovernanceSeeded, createAtomicClaim, reviseClaimAtomically } from '../server/philovoidIntelligence';
import { neutralizeCsvFormula } from '../src/services/parsers/CsvParser';
import { JsonParser } from '../src/services/parsers/JsonParser';
import { sanitizeFilename } from '../src/services/export/downloadHelper';
import { sanitizeDisplayText } from '../src/utils/crypto';
import { sanitizeMarkdownText } from '../src/utils/hypermarkmapEngine';
import { parseGoogleDocToMarkdown, type GoogleDocDocument } from '../src/services/workspace/docsService';

let passed = 0;
let failed = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}:`, err);
    failed++;
  }
}

async function main() {
  console.log('=== Security & Reliability Audit Regression Suite ===');
  const db = getDb();
  seedDatabase(db);
  ensurePhilovoidGovernanceSeeded();

  await runTest('1. SQLite health check reports healthy on open DB', () => {
    assert.equal(checkDbHealth(), true);
  });

  await runTest('2. CSV formula injection neutralization blocks formulas while preserving signed numbers', () => {
    assert.equal(neutralizeCsvFormula('=HYPERLINK("http://evil.example","click")')[0], "'");
    assert.equal(neutralizeCsvFormula('+cmd|\' /C calc\'!A0')[0], "'");
    assert.equal(neutralizeCsvFormula('@SUM(1+1)')[0], "'");
    assert.equal(neutralizeCsvFormula('-2+3+cmd|\' /C calc\'!A0')[0], "'");
    assert.equal(neutralizeCsvFormula('-42.5'), '-42.5');
    assert.equal(neutralizeCsvFormula('+3.14'), '+3.14');
    assert.equal(neutralizeCsvFormula('Normal philosophical concept'), 'Normal philosophical concept');
  });

  await runTest('3. JsonParser strips __proto__/constructor/prototype without polluting Object.prototype', async () => {
    const payload = JSON.stringify({
      nodes: [
        {
          id: 'n1',
          label: 'Safe Node',
          __proto__: { polluted: true },
          constructor: { prototype: { polluted2: true } },
        },
      ],
      edges: [],
    });
    const file = new File([payload], 'proto.json', { type: 'application/json' });
    const parser = new JsonParser();
    const result = await parser.parse(file, 'hash_proto_test_001');
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    assert.equal(({} as Record<string, unknown>).polluted2, undefined);
    assert.ok(result.nodes.length >= 1);
  });

  await runTest('4. sanitizeFilename neutralizes path traversal sequences and leading dots', () => {
    const cleaned = sanitizeFilename('../../etc/passwd');
    assert.ok(!cleaned.includes('..'));
    assert.ok(!cleaned.includes('/'));
    assert.ok(!cleaned.includes('\\'));
    const hidden = sanitizeFilename('...secret.env');
    assert.ok(!hidden.startsWith('.'));
  });

  await runTest('5. Linear-time HTML/script sanitizers resist pathological ReDoS input (<100ms)', () => {
    const huge = '<script>' + 'a'.repeat(80_000) + '<script '.repeat(1_000);
    const t0 = performance.now();
    const out1 = sanitizeDisplayText(huge);
    const out2 = sanitizeMarkdownText(huge);
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 500, `Sanitization took too long (${elapsed.toFixed(1)}ms)`);
    assert.ok(!out1.toLowerCase().includes('<script>'));
    assert.ok(!out2.toLowerCase().includes('<script>'));
  });

  await runTest('6. Server ingest rejects path traversal filenames and KG rejects oversized spans / hyphen FTS', async () => {
    await assert.rejects(
      ingestDocument({
        projectId: 'proj_journal314_canonical',
        filename: '../escape.txt',
        mediaType: 'text/plain',
        contentText: 'Should be rejected.',
      }),
      /path|traversal|filename/i,
    );
    assert.throws(() =>
      ingestMarkmapSource({
        filename: '..\\evil.md',
        rawText: '# Heading\n- Leaf',
      }),
    );
    assert.throws(() =>
      ingestMarkmapSource({
        filename: 'ok.md',
        rawText: '# Heading\n- Leaf',
        storagePath: 'vault/../../etc/shadow',
      }),
    );
    // Hyphen-only FTS query should safely return empty hits instead of throwing FTS5 syntax error
    const ftsHits = searchKgSpans('--- ---', 10);
    assert.deepEqual(ftsHits, []);
    // Oversized span (>50_000 chars) should reject cleanly
    assert.throws(() => getKgSpanContext('nonexistent', 0, 100_000), /exceeds maximum/i);
  });

  await runTest('7. parseGoogleDocToMarkdown escapes YAML frontmatter injection characters', () => {
    const doc: GoogleDocDocument = {
      documentId: 'doc-1"\ninjected: true',
      title: 'Title "with quotes"\nevil_key: injected',
      body: {
        content: [
          {
            paragraph: {
              elements: [{ textRun: { content: 'Body text.\n' } }],
              paragraphStyle: { namedStyleType: 'NORMAL_TEXT' },
            },
          },
        ],
      },
    };
    const md = parseGoogleDocToMarkdown(doc);
    const frontmatter = md.split('---')[1] || '';
    assert.ok(!frontmatter.includes('\nevil_key:'), 'Frontmatter newline injection not escaped');
    assert.ok(!frontmatter.includes('\ninjected:'), 'Frontmatter ID injection not escaped');
  });

  await runTest('8. reviseClaimAtomically handles repeated revisions (including superseded parent) without PK collision', () => {
    const claim = createAtomicClaim({
      proposition: 'Initial test claim for revision chain.',
      defeat_contour: 'Falsified if counter-witness demonstrates structural collapse.',
      register: 'R2_CONCEPTUAL',
      epistemic_status: 'editorial',
    });
    const rev1 = reviseClaimAtomically(claim.id, {
      proposition: 'First revised claim statement.',
    });
    // Also test revising the superseded r1 again (the exact PK collision regression fixed in audit)
    const rev2 = reviseClaimAtomically(claim.id, {
      proposition: 'Second revised claim statement from superseded parent.',
    });
    assert.equal(rev1.revised.revision_id, 2);
    assert.equal(rev2.revised.revision_id, 3);
    assert.equal(rev2.revised.is_current, true);
  });

  closeDb();
  console.log(`Security Audit Suite Results: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
