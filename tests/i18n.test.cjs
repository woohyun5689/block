const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../dist/i18n.js');
const catalogs = [require('../dist/challenges.js'), require('../dist/easy-challenges.js')];
const read = name => fs.readFileSync(path.join(__dirname, '..', 'dist', name), 'utf8');
const placeholders = text => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]))].sort();

test('language resolution respects URL, saved choice, regional device locales, and fallback', () => {
  assert.equal(I.resolveLanguage({ query: 'ja-JP', saved: 'en', preferred: ['ko-KR'] }), 'ja');
  assert.equal(I.resolveLanguage({ query: 'bad', saved: 'en-GB', preferred: ['ko'] }), 'en');
  assert.equal(I.resolveLanguage({ saved: 'bad', preferred: ['fr-FR', 'zh-TW', 'en-US'] }), 'zh-Hans');
  assert.equal(I.resolveLanguage({ preferred: ['fr-FR'] }), 'ko');
  assert.equal(I.resolveLanguage({ query: '<script>' }), 'ko');
  assert.equal(I.normalize('constructor'), null);
  assert.equal(I.normalize('zh_CN'), 'zh-Hans');
});

test('all translations retain the source placeholders and contain no untranslated Korean', () => {
  for (const lang of ['en', 'ja', 'zh-Hans']) {
    for (const [key, translated] of Object.entries(I.dictionaries[lang])) {
      assert.ok(typeof translated === 'string' && translated.length, `${lang}: ${key}`);
      assert.deepEqual(placeholders(translated), placeholders(key), `${lang}: ${key}`);
      assert.doesNotMatch(translated, /[가-힣]/, `${lang}: ${key}`);
    }
  }
});

test('every chapter, stage, objective, and hint is translated without changing the puzzle catalog', () => {
  const original = JSON.stringify(catalogs);
  for (const language of ['en', 'ja', 'zh-Hans']) {
    I.setLanguage(language, false);
    const content = catalogs.flatMap(catalog => catalog.chapters.flatMap(c => [c.title, c.difficulty, c.description])
      .concat(catalog.stages.flatMap(s => [s.title, s.subtitle, s.hint, ...s.goals.map(g => g.label)])));
    for (const text of content) assert.doesNotMatch(I.t(text), /[가-힣]|\{\w+\}/, `${language}: ${text}`);
  }
  assert.equal(JSON.stringify(catalogs), original);
  I.setLanguage('ko', false);
});

test('static HTML and dynamic message keys have translations', () => {
  const html = read('index.html').replace(/<select[^>]*data-language-select[^>]*>[\s\S]*?<\/select>/g, '');
  const text = [...html.matchAll(/>([^<>]+)</g)].map(m => m[1].trim());
  const attrs = [...html.matchAll(/(?:aria-label|alt|title|content)="([^"]*)"/g)].map(m => m[1]);
  const dynamic = [...read('game.js').matchAll(/\bt\('([^']*)'/g)].map(m => m[1]);
  I.setLanguage('en', false);
  for (const key of [...text, ...attrs, ...dynamic].filter(s => /[가-힣]/.test(s))) {
    assert.doesNotMatch(I.t(key), /[가-힣]/, key);
  }
  I.setLanguage('ko', false);
});

test('language changes interpolate values safely and preserve the Korean source', () => {
  I.setLanguage('ja', false);
  assert.equal(I.t('{score}점', { score: I.number(1234) }), '1,234点');
  assert.equal(I.t('{color} 블록', { color: '$&' }), '$&のブロック');
  assert.equal(I.setLanguage('invalid'), false);
  assert.equal(I.language, 'ja');
  I.setLanguage('ko', false);
  assert.equal(I.t('{count}개 스테이지', { count: 200 }), '200개 스테이지');
  assert.equal(I.t('교차 점화 001'), '교차 점화 001');
});

test('CSS-generated content cannot bypass localization with Korean labels', () => {
  const content = [...read('style.css').matchAll(/\bcontent\s*:\s*([^;}]+)/g)].map(match => match[1]);
  for (const value of content) assert.doesNotMatch(value, /[가-힣]/);
});

test('each supported language ships a distinct, valid logo for offline use', () => {
  const hashes = new Set();
  const { createHash } = require('node:crypto');
  for (const language of I.languages) {
    const bytes = fs.readFileSync(path.join(__dirname, '..', 'dist', language.logo));
    assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a',language.code);
    assert.equal(bytes.readUInt32BE(16),1774,language.code);
    assert.equal(bytes.readUInt32BE(20),887,language.code);
    assert.equal(bytes[25],6,'Logos must include an alpha channel');
    hashes.add(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(hashes.size,I.languages.length);
});
