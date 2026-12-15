import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { portfolioLabels, portfolioPages } from '../src/portfolio/labels.js';
import { languages } from '../src/locales.js';
import projects from '../src/portfolio/works.json' with { type: 'json' };
import papers from '../src/portfolio/publications.json' with { type: 'json' };
import photos from '../src/portfolio/snaps.json' with { type: 'json' };

async function checkWebP(path, width, height) {
  const data = await readFile(new URL('../public/' + path, import.meta.url));
  assert.equal(data.toString('ascii', 8, 12), 'WEBP', path);
  // Lossy frames store the decoded dimensions after the VP8 keyframe marker.
  const offset = data.indexOf('VP8 ');
  assert.ok(offset >= 0, path);
  assert.equal(data.readUInt16LE(offset + 14) & 0x3fff, width, path);
  assert.equal(data.readUInt16LE(offset + 16) & 0x3fff, height, path);
}

test('all interface languages name the new destinations and controls', () => {
  for (const [lang] of languages) {
    for (const key of [...portfolioPages, ...Object.keys(portfolioLabels.en)]) {
      assert.ok(portfolioLabels[lang][key]?.trim(), lang + ' / ' + key);
    }
  }
});

test('each work has its own route, bilingual summary and local gallery', async () => {
  assert.equal(new Set(projects.map(work => work.id)).size, projects.length);
  for (const work of projects) {
    assert.match(work.id, /^[a-z0-9-]+$/);
    assert.ok(work.summary && work.summaryZh && work.coverAlt && work.tags.length);
    assert.ok(work.details.every(item => item.title && item.text && item.titleZh && item.textZh));
    assert.equal(new URL(work.url).hostname, 'mingegaard.github.io');
    await checkWebP(work.cover, work.width, work.height);
    for (const width of [480, 800]) {
      await checkWebP('works/' + work.id + '-' + width + '.webp', width, Math.round(width * work.height / work.width));
    }
    for (const item of work.media) {
      assert.ok(item.alt);
      await checkWebP(item.src, item.width, item.height);
    }
  }
});

test('each paper has a single Scholar record, author credit and a paper link', () => {
  assert.equal(new Set(papers.map(p => p.doi)).size, papers.length);
  for (const paper of papers) {
    assert.ok(paper.authors.includes('Mingze Gao'));
    assert.equal(new URL(paper.scholarUrl).searchParams.get('user'), 'p05ZFekAAAAJ');
    assert.match(paper.doi, /^10[.][0-9]+\//);
    assert.ok([paper.url, paper.pdfUrl].every(url => new URL(url).protocol === 'https:'));
  }
});

test('photo contact sheet has matching, unique full-size images and previews', async () => {
  assert.equal(new Set(photos.map(photo => photo.src)).size, photos.length);
  for (const {src, thumb, width, height, alt, altZh} of photos) {
    assert.ok(alt && altZh);
    await checkWebP(src, width, height);
    await checkWebP(thumb, width / 2, height / 2);
  }
});
