'use strict';

// Pure library scanner for MovieWatch.
// No Electron APIs are used here so the module can be unit-tested with plain Node.
// It walks a folder (fs only) and classifies each video file into shows / movies /
// unsorted purely from its filename and folder context.

const fs = require('fs');
const path = require('path');

const VIDEO_EXTENSIONS = new Set([
  '.mp4', '.mkv', '.avi', '.mov', '.webm',
  '.m4v', '.wmv', '.flv', '.mpg', '.mpeg', '.ts',
]);

// Release-tag noise stripped from any derived title.
const NOISE = /\b(?:1080p|720p|480p|540p|2160p|4k|uhd|x264|x265|h264|h265|hevc|avc|web[-.\s]?dl|web[-.\s]?rip|webrip|web|hdrip|bluray|blu[-.\s]?ray|brrip|bdrip|dvdrip|dvd|hdtv|pdtv|hdr|sdr|hdr10|dolby|atmos|truehd|10bit|8bit|aac|ac3|eac3|dd5[.\s]?1|ddp5[.\s]?1|dts(?:[-.\s]?hd)?|flac|mp3|proper|repack|extended|remastered|remux|uncut|unrated|internal|limited|imax|dubbed|subbed|multi|complete|xvid|divx|amzn|nf|dsnp|hmax|atvp|yify|yts|rarbg|eztv|ettv|ntb|fgt|evo)\b/gi;

const SEASON_FOLDER = /^\s*(?:season|series)\s*[-_ ]*(\d{1,3})\s*$/i;
const SHORT_SEASON_FOLDER = /^\s*s(\d{1,3})\s*$/i;

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

function stripExtension(fileName) {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

function titleCase(str) {
  return str.replace(/[^\s]+/g, (word) => {
    if (/^[0-9]+$/.test(word)) return word;
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });
}

// Normalize separators without discarding structural markers (SxxEyy, years).
function normalizeName(name) {
  return name
    .replace(/[._]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanTitle(raw) {
  let s = String(raw);
  s = s.replace(/[._]+/g, ' ');
  s = s.replace(/[[({][^\])}]*[\])}]/g, ' '); // drop [..] (..) {..} groups
  s = s.replace(NOISE, ' ');
  s = s.replace(/\s[-–]\s/g, ' ');
  s = s.replace(/[\s_-]+$/g, '');
  s = s.replace(/^[\s_-]+/g, '');
  s = s.replace(/\s{2,}/g, ' ').trim();
  return titleCase(s);
}

function showFromDirs(dirs) {
  for (let i = dirs.length - 1; i >= 0; i -= 1) {
    const dir = dirs[i];
    if (SEASON_FOLDER.test(dir) || SHORT_SEASON_FOLDER.test(dir)) continue;
    const cleaned = cleanTitle(dir);
    if (cleaned) return cleaned;
  }
  return '';
}

function makeEpisode(entry, season, episode, showRaw, titleRaw) {
  let show = cleanTitle(showRaw);
  if (!show) show = showFromDirs(entry.dirs) || 'Unknown Show';
  const title = cleanTitle(titleRaw || '');
  const label = `S${pad2(season)}E${pad2(episode)}`;
  const displayTitle = title ? `${label} — ${title}` : label;
  return {
    type: 'episode',
    show,
    path: entry.path,
    file: entry.file,
    season,
    episode,
    title,
    displayTitle,
  };
}

// Priority 1-4: markers embedded in the filename itself.
function parseInlineEpisode(entry, norm) {
  // 1. S01E02 / S01.E02 / S01xE02 / S1E2 (also S01x02 via the x branch).
  let m = norm.match(/s(\d{1,2})[ ._-]?[ex](\d{1,3})/i);
  if (m) {
    return makeEpisode(entry, +m[1], +m[2], norm.slice(0, m.index), norm.slice(m.index + m[0].length));
  }

  // 2. 1x02 (guarded against resolutions like 1920x1080 by the 1-2 digit season).
  m = norm.match(/\b(\d{1,2})x(\d{1,3})\b/i);
  if (m) {
    return makeEpisode(entry, +m[1], +m[2], norm.slice(0, m.index), norm.slice(m.index + m[0].length));
  }

  // 3. Verbose "Season 1 Episode 2".
  m = norm.match(/season\s*(\d{1,3})\D*?episode\s*(\d{1,3})/i);
  if (m) {
    return makeEpisode(entry, +m[1], +m[2], norm.slice(0, m.index), norm.slice(m.index + m[0].length));
  }

  // 4. "Show - 102" combined single-digit season + 2-digit episode.
  m = norm.match(/[-–]\s*(\d{1,2})(\d{2})(?!\d)/);
  if (m) {
    return makeEpisode(entry, +m[1], +m[2], norm.slice(0, m.index), norm.slice(m.index + m[0].length));
  }

  return null;
}

// Priority 5: infer show/season from folder layout, episode from any filename number.
function parseFolderEpisode(entry, norm) {
  const dirs = entry.dirs || [];
  let season = null;
  let seasonIdx = -1;
  for (let i = 0; i < dirs.length; i += 1) {
    const sm = dirs[i].match(SEASON_FOLDER) || dirs[i].match(SHORT_SEASON_FOLDER);
    if (sm) {
      season = +sm[1];
      seasonIdx = i;
    }
  }
  if (season === null) return null;

  const numMatch = norm.match(/(\d{1,3})/);
  if (!numMatch) return null;
  const episode = +numMatch[1];

  const showRaw = seasonIdx > 0 ? dirs[seasonIdx - 1] : dirs[0] || '';
  const titleRaw = norm.replace(numMatch[0], ' ');
  return makeEpisode(entry, season, episode, showRaw, titleRaw);
}

// Priority 6: movie with a year. Prefer a parenthesized year, otherwise the last
// year-like token (release year usually trails a year that is part of the title,
// e.g. "Blade Runner 2049 2017").
function parseMovie(entry, norm) {
  const paren = norm.match(/\((19|20)\d{2}\)/);
  let year;
  let index;
  if (paren) {
    year = +paren[0].replace(/[()]/g, '');
    index = paren.index;
  } else {
    const bare = [...norm.matchAll(/\b(?:19|20)\d{2}\b/g)];
    if (!bare.length) return null;
    const last = bare[bare.length - 1];
    year = +last[0];
    index = last.index;
  }

  let title = cleanTitle(norm.slice(0, index));
  if (!title) title = cleanTitle(norm.replace(/\b(?:19|20)\d{2}\b/, ' '));
  const displayTitle = title ? `${title} (${year})` : `(${year})`;
  return {
    type: 'movie',
    path: entry.path,
    file: entry.file,
    title,
    year,
    displayTitle,
  };
}

function classifyEntry(entry) {
  const name = stripExtension(entry.file);
  const norm = normalizeName(name);

  const inline = parseInlineEpisode(entry, norm);
  if (inline) return inline;

  const folder = parseFolderEpisode(entry, norm);
  if (folder) return folder;

  const movie = parseMovie(entry, norm);
  if (movie) return movie;

  return {
    type: 'unsorted',
    path: entry.path,
    file: entry.file,
    displayTitle: cleanTitle(name) || name,
  };
}

// Pure: turn a flat list of { path, file, dirs } entries into the library shape.
function buildLibrary(entries) {
  const showsMap = new Map();
  const movies = [];
  const unsorted = [];

  for (const entry of entries) {
    const result = classifyEntry(entry);
    if (result.type === 'episode') {
      if (!showsMap.has(result.show)) showsMap.set(result.show, new Map());
      const seasons = showsMap.get(result.show);
      if (!seasons.has(result.season)) seasons.set(result.season, []);
      seasons.get(result.season).push({
        path: result.path,
        file: result.file,
        season: result.season,
        episode: result.episode,
        title: result.title,
        displayTitle: result.displayTitle,
      });
    } else if (result.type === 'movie') {
      movies.push({
        path: result.path,
        file: result.file,
        title: result.title,
        year: result.year,
        displayTitle: result.displayTitle,
      });
    } else {
      unsorted.push({
        path: result.path,
        file: result.file,
        displayTitle: result.displayTitle,
      });
    }
  }

  const shows = [...showsMap.entries()]
    .map(([name, seasons]) => ({
      name,
      seasons: [...seasons.entries()]
        .map(([seasonNumber, episodes]) => ({
          seasonNumber,
          episodes: episodes.sort(
            (a, b) => a.episode - b.episode || a.title.localeCompare(b.title),
          ),
        }))
        .sort((a, b) => a.seasonNumber - b.seasonNumber),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  movies.sort((a, b) => (a.title || a.displayTitle).localeCompare(b.title || b.displayTitle));
  unsorted.sort((a, b) => a.displayTitle.localeCompare(b.displayTitle));

  return { shows, movies, unsorted };
}

function walk(root, dir, out) {
  let items;
  try {
    items = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const item of items) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      walk(root, full, out);
    } else if (item.isFile()) {
      const ext = path.extname(item.name).toLowerCase();
      if (VIDEO_EXTENSIONS.has(ext)) {
        const rel = path.relative(root, dir);
        const dirs = rel ? rel.split(path.sep).filter(Boolean) : [];
        out.push({ path: full, file: item.name, dirs });
      }
    }
  }
}

// Public entry point invoked from main.js over IPC.
function scanFolder(rootPath) {
  const entries = [];
  walk(rootPath, rootPath, entries);
  return buildLibrary(entries);
}

module.exports = {
  scanFolder,
  buildLibrary,
  classifyEntry,
  cleanTitle,
  titleCase,
  VIDEO_EXTENSIONS,
};
