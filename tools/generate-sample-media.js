#!/usr/bin/env node
'use strict';

/*
 * generate-sample-media.js
 *
 * Generates a fake media library of tiny placeholder files so MovieWatch's
 * filename triage, sidebar tree, autoplay/season-crossing, movies list, and
 * unsorted bucket can be exercised without real video files, network access,
 * or ffmpeg.
 *
 * The placeholder files are NOT playable video. They contain a few bytes of
 * ASCII text and exist purely to drive filename parsing and library layout.
 *
 * Usage:
 *   node tools/generate-sample-media.js [targetDir]
 *
 * Default targetDir: ./sample-media (relative to the current working dir).
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_TARGET_DIR = './sample-media';

// One entry per file to create, relative to the target directory. Each entry
// documents which scanner parsing convention it is meant to exercise so the
// generated library hits every code path.
const SAMPLE_FILES = [
  // 1. "Show Name S01E02" style (+ season boundary for auto-advance).
  { relPath: 'Breaking Bad/Breaking.Bad.S01E01.1080p.BluRay.x264.mkv', convention: 'SxxEyy' },
  { relPath: 'Breaking Bad/Breaking.Bad.S01E02.720p.HDTV.x265.mkv', convention: 'SxxEyy' },
  { relPath: 'Breaking Bad/Breaking.Bad.S02E01.WEB-DL.mp4', convention: 'SxxEyy (season boundary)' },

  // 2. "S01x02" variant.
  { relPath: 'The Office/The Office S01x03 Health Care.mp4', convention: 'SxxXyy' },

  // 3. "1x02" style.
  { relPath: 'Firefly/Firefly 1x01 Serenity.mkv', convention: 'NxNN' },
  { relPath: 'Firefly/Firefly 1x02 The Train Job.mkv', convention: 'NxNN' },

  // 4. Verbose "Season 1 Episode 2".
  { relPath: 'Doctor Who/Doctor Who Season 1 Episode 1 Rose.mp4', convention: 'Season N Episode N' },

  // 5. Combined "- 102" style (season 1 ep 2 / season 2 ep 5).
  { relPath: 'Seinfeld/Seinfeld - 102.avi', convention: '- SEE combined number' },
  { relPath: 'Seinfeld/Seinfeld - 205.avi', convention: '- SEE combined number' },

  // 6. Folder-structure fallback (no SxxEyy in filename).
  { relPath: 'Stranger Things/Season 01/episode 1 chapter one.mkv', convention: 'folder fallback (Season NN)' },
  { relPath: 'Stranger Things/Season 02/ep 8 finale.mkv', convention: 'folder fallback (Season NN)' },

  // 7. Movies.
  { relPath: 'The Matrix (1999).mp4', convention: 'movie (Title (Year))' },
  { relPath: 'Inception.2010.1080p.BluRay.x264.mkv', convention: 'movie (Title.Year.quality)' },
  { relPath: 'Blade.Runner.2049.2017.2160p.mkv', convention: 'movie (Title with year in name)' },

  // 8. Unsorted leftovers that match no pattern.
  { relPath: 'random home video.mp4', convention: 'unsorted (no pattern)' },
  { relPath: 'vacation_clip_final_FINAL.mov', convention: 'unsorted (no pattern)' },

  // Noise / non-video files the scanner should ignore.
  { relPath: 'notes.txt', convention: 'noise (ignored: .txt)' },
  { relPath: 'poster.jpg', convention: 'noise (ignored: .jpg)' },
  { relPath: 'Breaking Bad/Breaking.Bad.S01E01.en.srt', convention: 'noise (ignored: .srt)' },
];

function placeholderContentFor(relPath) {
  const name = path.basename(relPath);
  return [
    'MovieWatch sample placeholder file.',
    'NOT a real/playable media file - for testing triage/UI only.',
    `name: ${name}`,
    '',
  ].join('\n');
}

function writeSampleFile(targetDir, entry) {
  const absPath = path.resolve(targetDir, entry.relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, placeholderContentFor(entry.relPath), 'utf8');
  return absPath;
}

function main() {
  const targetArg = process.argv[2] || DEFAULT_TARGET_DIR;
  const targetDir = path.resolve(process.cwd(), targetArg);

  fs.mkdirSync(targetDir, { recursive: true });

  let written = 0;
  for (const entry of SAMPLE_FILES) {
    writeSampleFile(targetDir, entry);
    written += 1;
  }

  const videoCount = SAMPLE_FILES.filter((e) => !e.convention.startsWith('noise')).length;
  const noiseCount = SAMPLE_FILES.length - videoCount;

  console.log(`Sample media written to: ${targetDir}`);
  console.log(`  files written : ${written}`);
  console.log(`  video-like    : ${videoCount}`);
  console.log(`  noise/ignored : ${noiseCount}`);
  console.log('Point MovieWatch\'s "Select Folder" at the path above to test triage/autoplay/shuffle/watched.');
}

main();
