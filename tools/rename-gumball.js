const fs = require('fs');
const path = require('path');

const SHOW = 'The Amazing World of Gumball';
const ROOT = 'C:/Users/Jon/Videos/Movies/The Amazing World of Gumball';
const APPLY = process.argv.includes('--apply');

const NOISE = /\b(1080p|720p|2160p|480p|x264|x265|h\s?264|h\s?265|hevc|web[-\s]?dl|webrip|bluray|hdtv|aac|ac3|ddp?\s?5|dts|amzn|proper|repack|extended|rcvr|ctrlhd)\b/i;

function cleanTitle(raw) {
  let t = raw.replace(/[._]+/g, ' ');
  t = t.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ');
  const m = t.match(NOISE);
  if (m) t = t.slice(0, m.index);
  t = t.replace(/^[\s\-–—]+/, '').replace(/[\s\-–—]+$/, '');
  return t.replace(/\s+/g, ' ').trim();
}

function parse(file, seasonFromFolder) {
  const ext = path.extname(file);
  const base = file.slice(0, file.length - ext.length);

  const sxe = base.match(/S(\d{1,2})[\s._-]*E(\d{1,3})/i);
  if (sxe) {
    const season = parseInt(sxe[1], 10);
    const episode = parseInt(sxe[2], 10);
    const title = cleanTitle(base.slice(sxe.index + sxe[0].length));
    return { season, episode, title, ext };
  }

  const verbose = base.match(/Season\s*(\d+)\s*Ep(?:isode)?\s*(\d+)/i);
  if (verbose) {
    const season = parseInt(verbose[1], 10);
    const episode = parseInt(verbose[2], 10);
    const title = cleanTitle(base.slice(verbose.index + verbose[0].length));
    return { season, episode, title, ext };
  }

  return null;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function targetName({ season, episode, title, ext }) {
  const tag = `S${pad(season)}E${pad(episode)}`;
  const titlePart = title ? ` - ${title}` : '';
  return `${SHOW} - ${tag}${titlePart}${ext}`;
}

const renames = [];
const skipped = [];

for (const dir of fs.readdirSync(ROOT)) {
  const dirPath = path.join(ROOT, dir);
  if (!fs.statSync(dirPath).isDirectory()) continue;

  for (const file of fs.readdirSync(dirPath)) {
    const full = path.join(dirPath, file);
    if (!fs.statSync(full).isFile()) continue;

    const parsed = parse(file, dir);
    if (!parsed) {
      skipped.push({ file, reason: 'no pattern matched' });
      continue;
    }
    const newName = targetName(parsed);
    if (newName === file) {
      skipped.push({ file, reason: 'already correct' });
      continue;
    }
    renames.push({ dir, from: file, to: newName, fromPath: full, toPath: path.join(dirPath, newName) });
  }
}

let currentSeason = null;
for (const r of renames) {
  if (r.dir !== currentSeason) {
    currentSeason = r.dir;
    console.log(`\n=== ${r.dir} ===`);
  }
  console.log(`  ${r.from}\n    -> ${r.to}`);
}

if (skipped.length) {
  console.log('\n--- Skipped ---');
  for (const s of skipped) console.log(`  ${s.file} (${s.reason})`);
}

console.log(`\n${renames.length} to rename, ${skipped.length} skipped. Mode: ${APPLY ? 'APPLY' : 'DRY-RUN'}`);

if (APPLY) {
  const log = [];
  let done = 0;
  for (const r of renames) {
    if (fs.existsSync(r.toPath)) {
      console.log(`  ! collision, skipping: ${r.to}`);
      continue;
    }
    fs.renameSync(r.fromPath, r.toPath);
    log.push({ dir: r.dir, from: r.from, to: r.to });
    done++;
  }
  fs.writeFileSync(path.join(__dirname, 'rename-gumball.log.json'), JSON.stringify(log, null, 2));
  console.log(`\nRenamed ${done} files. Revert log written to tools/rename-gumball.log.json`);
}
