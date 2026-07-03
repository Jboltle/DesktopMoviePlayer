'use strict';

// Standalone Node harness (no Electron) proving the filename triage in libraryScanner.js.
// Run with: node test/scanner.test.js

const assert = require('assert');
const { buildLibrary, classifyEntry } = require('../libraryScanner');

const sep = require('path').sep;
function entry(fullPath) {
  const parts = fullPath.split(/[\\/]/);
  const file = parts.pop();
  return { path: parts.concat(file).join(sep), file, dirs: parts };
}

let passed = 0;
let failed = 0;
function check(label, actual, expected) {
  try {
    assert.deepStrictEqual(actual, expected);
    console.log(`  \u2713 ${label}`);
    passed += 1;
  } catch (err) {
    console.log(`  \u2717 ${label}`);
    console.log(`      expected: ${JSON.stringify(expected)}`);
    console.log(`      actual:   ${JSON.stringify(actual)}`);
    failed += 1;
  }
}

console.log('\nFilename convention parsing:');

// 1. S01E02 dotted with episode title.
let r = classifyEntry(entry('The.Wire.S01E02.The.Detail.1080p.WEB-DL.x264.mkv'));
check('1) Show.Name.S01E02.Title', [r.type, r.show, r.season, r.episode, r.displayTitle],
  ['episode', 'The Wire', 1, 2, 'S01E02 — The Detail']);

// 1b. S01x02 variant.
r = classifyEntry(entry('Breaking Bad S02x05 Breakage.mkv'));
check('1b) S01x02 variant', [r.type, r.show, r.season, r.episode],
  ['episode', 'Breaking Bad', 2, 5]);

// 2. 1x02 style.
r = classifyEntry(entry('Firefly 1x02 The Train Job.avi'));
check('2) Show 1x02 Title', [r.type, r.show, r.season, r.episode, r.displayTitle],
  ['episode', 'Firefly', 1, 2, 'S01E02 — The Train Job']);

// 2b. resolution must NOT be read as an episode marker.
r = classifyEntry(entry('Interstellar 2014 1920x1080 BluRay.mkv'));
check('2b) 1920x1080 is not an episode', r.type, 'movie');

// 3. Verbose Season/Episode.
r = classifyEntry(entry('Sherlock Season 3 Episode 1 The Empty Hearse.mp4'));
check('3) Season 3 Episode 1 verbose', [r.type, r.show, r.season, r.episode],
  ['episode', 'Sherlock', 3, 1]);

// 4. Combined "- 102".
r = classifyEntry(entry('Seinfeld - 102 The Stakeout.mp4'));
check('4) Show - 102 combined', [r.type, r.show, r.season, r.episode],
  ['episode', 'Seinfeld', 1, 2]);

// 5. Folder-structure fallback.
r = classifyEntry(entry('Planet Earth/Season 02/03 - Mountains.mkv'));
check('5) folder fallback show/season', [r.type, r.show, r.season, r.episode],
  ['episode', 'Planet Earth', 2, 3]);

// 6. Movie with year (parenthesized and dotted).
r = classifyEntry(entry('Inception (2010) 2160p HEVC.mkv'));
check('6a) Movie Title (Year)', [r.type, r.title, r.year, r.displayTitle],
  ['movie', 'Inception', 2010, 'Inception (2010)']);
r = classifyEntry(entry('Blade.Runner.2049.2017.1080p.BluRay.x265.mkv'));
check('6b) Movie.Title.Year', [r.type, r.title, r.year],
  ['movie', 'Blade Runner 2049', 2017]);

// 7. Unsorted leftover.
r = classifyEntry(entry('random_home_video_clip.mp4'));
check('7) unsorted leftover', [r.type, r.displayTitle],
  ['unsorted', 'Random Home Video Clip']);

console.log('\nAggregate library shape + ordering:');
const lib = buildLibrary([
  entry('The Wire/The.Wire.S01E02.The.Detail.1080p.mkv'),
  entry('The Wire/The.Wire.S01E01.The.Target.mkv'),
  entry('The Wire/The.Wire.S02E01.Ebb.Tide.mkv'),
  entry('Firefly 1x02 The Train Job.avi'),
  entry('Inception (2010).mkv'),
  entry('Amelie.2001.mkv'),
  entry('random_home_video_clip.mp4'),
  entry('Planet Earth/Season 02/03 - Mountains.mkv'),
]);

check('shows sorted alphabetically', lib.shows.map((s) => s.name),
  ['Firefly', 'Planet Earth', 'The Wire']);

const wire = lib.shows.find((s) => s.name === 'The Wire');
check('The Wire has 2 seasons in order', wire.seasons.map((s) => s.seasonNumber), [1, 2]);
check('The Wire S1 episodes ordered', wire.seasons[0].episodes.map((e) => e.episode), [1, 2]);

check('movies sorted alphabetically', lib.movies.map((m) => m.displayTitle),
  ['Amelie (2001)', 'Inception (2010)']);
check('unsorted captured', lib.unsorted.map((u) => u.displayTitle),
  ['Random Home Video Clip']);

// Auto-advance across a season boundary (queue = whole show, in tree order).
console.log('\nQueue / season-boundary reasoning:');
const showQueue = [];
for (const season of wire.seasons) for (const ep of season.episodes) showQueue.push(ep);
check('season-crossing queue order',
  showQueue.map((e) => e.displayTitle),
  ['S01E01 — The Target', 'S01E02 — The Detail', 'S02E01 — Ebb Tide']);
const afterLastS1 = showQueue.findIndex((e) => e.season === 1 && e.episode === 2);
check('advance after S01E02 lands on S02E01',
  showQueue[afterLastS1 + 1].displayTitle, 'S02E01 — Ebb Tide');

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
