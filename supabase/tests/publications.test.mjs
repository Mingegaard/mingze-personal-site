import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROFILE } from '../functions/personal-chat/profile.ts';

test('the public chat profile matches Publications on venue, status and shared authorship', () => {
  const catalog = JSON.parse(readFileSync(new URL('../../public-site/src/portfolio/publications.json', import.meta.url), 'utf8'));
  const lines = PROFILE.split('\n');
  assert.ok(!/CHI 2026 under review/i.test(PROFILE), 'Outdated CHI submission status');
  for (const paper of catalog) {
    const entry = lines.find(line => line.includes(paper.title));
    assert.ok(entry, `Missing paper: ${paper.title}`);
    const status = paper.venue === 'arXiv' ? 'arXiv preprint' : `Published in ${paper.venue} ${paper.year}`;
    assert.ok(entry.includes(status), `Check publication status: ${paper.title}`);
    const coFirst = paper.coFirstAuthors ?? [];
    assert.equal(entry.includes('Co-first authors:'), coFirst.length > 0, paper.title);
    if (coFirst.length) assert.ok(entry.endsWith(`Co-first authors: ${coFirst.join(', ')}.`), paper.title);
  }
});
