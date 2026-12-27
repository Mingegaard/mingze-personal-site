import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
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
  assert.deepEqual(portfolioPages, ['publications', 'works', 'snaps']);
  assert.equal(portfolioLabels.en.publications, 'Publications');
  assert.equal(portfolioLabels.zh.works, '作品');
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
    assert.equal(work.url, undefined, 'work details should have no legacy redirect');
    await checkWebP(work.cover, work.width, work.height);
    for (const width of [480, 800]) {
      await checkWebP('works/' + work.id + '-' + width + '.webp', width, Math.round(width * work.height / work.width));
    }
  }
});

test('every chapter has bilingual content, its own images and playable media files', async () => {
  const files = new Set();
  const counts = {};
  const checkMovie = async path => {
    assert.match(path, /^works\/[a-z0-9-]+\.mp4$/);
    assert.ok((await stat(new URL('../public/' + path, import.meta.url))).size > 1024);
  };
  for (const {id, video} of projects) {
    const text = await readFile(new URL('../src/portfolio/cases/' + id + '.json', import.meta.url), 'utf8');
    assert.doesNotMatch(text, /mingegaard\.github\.io/i);
    const story = JSON.parse(text);
    assert.ok(story.subtitle && story.subtitleZh && story.intro && story.introZh);
    assert.ok(story.facts.every(f => f.label && f.value && f.labelZh && f.valueZh));
    if (video?.startsWith('works/')) await checkMovie(video);
    for (const ref of story.references ?? []) {
      assert.ok(ref.label && ref.labelZh);
      assert.equal(new URL(ref.href).protocol, 'https:');
    }
    if (story.demo) await checkMovie(story.demo);
    const start = files.size;
    for (const section of story.sections) {
      assert.ok(section.title && section.titleZh && section.blocks.length);
      for (const block of section.blocks) {
        assert.ok(block.text || block.images?.length || block.cues?.length || block.clip);
        if (block.heading) assert.ok(block.headingZh);
        if (block.text) assert.ok(block.textZh);
        if (block.clip) {
          const path = 'works/' + id + '-' + block.clip;
          await checkMovie(path + '.mp4');
          await checkWebP(path + '.webp', 800, 450);
        }
        for (const img of block.images ?? []) {
          assert.ok(img.alt && !files.has(img.src), img.src);
          await checkWebP(img.src, img.width, img.height);
          for (const width of img.previews ?? []) {
            const path = img.src.replace('works/', 'works/previews/' + width + '-');
            await checkWebP(path, width, Math.round(width * img.height / img.width));
          }
          files.add(img.src);
        }
      }
    }
    counts[id] = [story.sections.length, files.size - start];
  }
  assert.deepEqual(counts, {
    'egopoint-bench': [3, 2],
    wristp2: [10, 21],
    'shadow-play': [2, 8],
    palmtrack: [9, 23],
    pebbl: [9, 18],
    eatinter: [8, 19],
    'beyond-qomolangma': [2, 4],
    alibaba: [3, 5],
    'mercedes-benz': [3, 3],
  });
});

test('Dexterity Theatre opens six acts from one recording at Works 03', async () => {
  const work = projects[2];
  assert.equal(work.id, 'shadow-play');
  assert.equal(work.title, 'Dexterity Theatre');
  assert.equal(work.titleZh, '拿手好戏');
  assert.ok(work.coverAltZh);
  const {default: story} = await import('../src/portfolio/cases/shadow-play.json', {with: {type: 'json'}});
  assert.match(story.introZh, /灵心巧手、月泉仿生科技共同创作/);
  assert.deepEqual(story.sections.map(section => section.titleZh), ['作品展示', '搭建']);
  const {cues, images} = story.sections[0].blocks.find(block => block.cues);
  assert.equal(images.length, cues.length);
  assert.ok(images.every(image => image.altZh));
  assert.deepEqual(cues.map(cue => cue.start), [0, 60, 117, 168, 222, 276]);
  assert.deepEqual(cues.map(cue => cue.titleZh), [
    '蝴蝶 × 兔子', '蛇 × 麋鹿', '猫头鹰 × 啄木鸟', '小鸭 × 天鹅', '猴子 × 大象', '小鸟 × 小鸟',
  ]);
  assert.ok(cues.every(cue => cue.title && cue.text && cue.textZh && cue.start < work.duration));
  assert.equal(story.referencesTitleZh, '相关报道');
  assert.equal(story.references.length, 2);
  assert.deepEqual(work.videoSize, [720, 544]);
  assert.equal(work.duration, 308);
  const movie = await readFile(new URL('../public/' + work.video, import.meta.url));
  assert.ok(movie.includes('avc1') && movie.includes('mp4a'));
  assert.ok(movie.indexOf('moov') > 0 && movie.indexOf('moov') < movie.indexOf('mdat'));
});

test('paper links resolve to a project on this site', () => {
  for (const {work} of papers.filter(p => p.work)) {
    assert.ok(projects.some(project => project.id === work), work);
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

test('co-first credits match the listed authors without altering citation names', () => {
  const expected = new Map([
    ['10.1145/3772318.3790626', 2],
    ['10.1145/3831629', 3],
    ['10.48550/arXiv.2610.10370', 2],
    ['10.1145/3857986', 2],
    ['10.1145/3831976', 2]
  ]);
  for (const paper of papers) {
    assert.deepEqual(paper.coFirstAuthors ?? [], paper.authors.slice(0, expected.get(paper.doi) ?? 0));
    assert.doesNotMatch(paper.authors.join(', '), /\*/);
  }
  assert.deepEqual(papers.filter(p => p.coFirstAuthors?.includes('Mingze Gao')).map(p => p.doi),
    ['10.48550/arXiv.2610.10370']);
});

test('advisor marks match full names and stay out of citation text', () => {
  const advisors = new Set(['Yuntao Wang', 'Yuanchun Shi', 'Jianjiang Feng', 'Jie Zhou']);
  for (const paper of papers) {
    assert.deepEqual(paper.advisors ?? [], paper.authors.filter(name => advisors.has(name)), paper.doi);
    assert.doesNotMatch(paper.authors.join(', '), /†/);
  }
});

test('photo contact sheet has matching, unique full-size images and previews', async () => {
  assert.equal(new Set(photos.map(photo => photo.src)).size, photos.length);
  for (const {src, thumb, width, height, alt, altZh} of photos) {
    assert.ok(alt && altZh);
    await checkWebP(src, width, height);
    await checkWebP(thumb, Math.round(width / 2), Math.round(height / 2));
  }
});
