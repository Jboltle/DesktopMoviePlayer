'use strict';

const api = window.movieWatch;

const WATCH_THRESHOLD = 0.9;
const SEEK_STEP = 10;
const VOLUME_STEP = 0.05;
const SEEK_RESOLUTION = 1000;

const el = {
  chooseFolder: document.getElementById('chooseFolder'),
  folderPath: document.getElementById('folderPath'),
  search: document.getElementById('search'),
  playAll: document.getElementById('playAll'),
  shuffleAll: document.getElementById('shuffleAll'),
  tree: document.getElementById('tree'),
  emptyHint: document.getElementById('emptyHint'),
  video: document.getElementById('video'),
  videoShell: document.getElementById('videoShell'),
  poster: document.getElementById('poster'),
  nowPlaying: document.getElementById('nowPlaying'),
  npTitle: document.getElementById('npTitle'),
  seek: document.getElementById('seek'),
  buffered: document.getElementById('buffered'),
  curTime: document.getElementById('curTime'),
  durTime: document.getElementById('durTime'),
  playBtn: document.getElementById('playBtn'),
  prevBtn: document.getElementById('prevBtn'),
  nextBtn: document.getElementById('nextBtn'),
  muteBtn: document.getElementById('muteBtn'),
  volume: document.getElementById('volume'),
  speed: document.getElementById('speed'),
  autoplayBtn: document.getElementById('autoplayBtn'),
  skipBtn: document.getElementById('skipBtn'),
  shuffleBtn: document.getElementById('shuffleBtn'),
  fullscreenBtn: document.getElementById('fullscreenBtn'),
};

let settings = {
  lastFolder: null,
  autoplay: true,
  skipWatched: true,
  shuffle: false,
  volume: 1,
  playbackRate: 1,
};
let watched = {};
let library = { shows: [], movies: [], unsorted: [] };

// Precomputed queue contexts (arrays of { path, label } items).
let showQueues = new Map();
let moviesQueue = [];
let unsortedQueue = [];
let allItems = [];

const rowsByPath = new Map();

// Active playback state.
let queue = [];
let order = [];
let orderPos = -1;
let currentItem = null;

function isWatched(path) {
  return Boolean(watched[path]);
}

function persistSettings() {
  api.setSettings(settings);
}

function persistWatched() {
  api.setWatched(watched);
}

function formatTime(seconds) {
  let t = seconds;
  if (!Number.isFinite(t) || t < 0) t = 0;
  const s = Math.floor(t % 60);
  const m = Math.floor(t / 60) % 60;
  const h = Math.floor(t / 3600);
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

// ---------- Library / queue building ----------

function makeShowItem(showName, episode) {
  return { path: episode.path, label: `${showName} — ${episode.displayTitle}` };
}

function rebuildQueues() {
  showQueues = new Map();
  moviesQueue = [];
  unsortedQueue = [];
  allItems = [];

  for (const show of library.shows) {
    const items = [];
    for (const season of show.seasons) {
      for (const ep of season.episodes) items.push(makeShowItem(show.name, ep));
    }
    showQueues.set(show.name, items);
    allItems.push(...items);
  }

  moviesQueue = library.movies.map((m) => ({ path: m.path, label: m.displayTitle }));
  unsortedQueue = library.unsorted.map((u) => ({ path: u.path, label: u.displayTitle }));
  allItems.push(...moviesQueue, ...unsortedQueue);
}

// ---------- Tree rendering ----------

function watchDot(path) {
  const dot = document.createElement('button');
  dot.className = `watch-dot${isWatched(path) ? ' on' : ''}`;
  dot.type = 'button';
  dot.title = 'Toggle watched';
  dot.setAttribute('aria-label', 'Toggle watched');
  dot.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleWatched(path);
  });
  return dot;
}

function makeRow({ path, labelHtml, prefixHtml, onOpen }) {
  const row = document.createElement('div');
  row.className = 'row';
  row.tabIndex = 0;
  if (path) row.dataset.path = path;

  if (prefixHtml !== undefined) {
    const twisty = document.createElement('span');
    twisty.className = 'twisty';
    twisty.textContent = '▾';
    row.appendChild(twisty);
  }

  const label = document.createElement('span');
  label.className = 'row-label';
  label.innerHTML = labelHtml;
  row.appendChild(label);

  if (path) {
    const dot = watchDot(path);
    row.appendChild(dot);
    if (isWatched(path)) row.classList.add('watched');
    rowsByPath.set(path, { row, dot });
    row.addEventListener('click', onOpen);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') onOpen();
    });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      toggleWatched(path);
    });
  }
  return row;
}

function makeBranch(headerRow) {
  const node = document.createElement('div');
  node.className = 'node';
  node.appendChild(headerRow);
  const children = document.createElement('div');
  children.className = 'children';
  node.appendChild(children);
  headerRow.addEventListener('click', () => node.classList.toggle('collapsed'));
  return { node, children };
}

function renderTree() {
  rowsByPath.clear();
  el.tree.innerHTML = '';

  const hasContent =
    library.shows.length || library.movies.length || library.unsorted.length;
  if (!hasContent) {
    const hint = document.createElement('p');
    hint.className = 'empty-hint';
    hint.textContent = settings.lastFolder
      ? 'No playable video files found in this folder.'
      : 'Choose a folder to build your library.';
    el.tree.appendChild(hint);
    return;
  }

  if (library.shows.length) {
    const label = document.createElement('div');
    label.className = 'group-label';
    label.textContent = 'Shows';
    el.tree.appendChild(label);

    for (const show of library.shows) {
      const epCount = show.seasons.reduce((n, s) => n + s.episodes.length, 0);
      const showHead = makeRow({
        prefixHtml: '',
        labelHtml: `<span class="show-name">${escapeHtml(show.name)}</span> <span class="count">${epCount}</span>`,
      });
      const showBranch = makeBranch(showHead);
      const showItems = showQueues.get(show.name);

      for (const season of show.seasons) {
        const seasonHead = makeRow({
          prefixHtml: '',
          labelHtml: `<span class="season-label"><span class="reel-num">S${pad2(season.seasonNumber)}</span> Season ${season.seasonNumber}</span> <span class="count">${season.episodes.length}</span>`,
        });
        const seasonBranch = makeBranch(seasonHead);

        for (const ep of season.episodes) {
          const epRow = makeRow({
            path: ep.path,
            labelHtml: `<span class="ep-num">E${pad2(ep.episode)}</span> ${escapeHtml(ep.title || ep.displayTitle)}`,
            onOpen: () => startQueue(showItems, ep.path, false),
          });
          seasonBranch.children.appendChild(epRow);
        }
        showBranch.children.appendChild(seasonBranch.node);
      }
      el.tree.appendChild(showBranch.node);
    }
  }

  if (library.movies.length) {
    const label = document.createElement('div');
    label.className = 'group-label';
    label.textContent = 'Movies';
    el.tree.appendChild(label);
    for (const movie of library.movies) {
      const row = makeRow({
        path: movie.path,
        labelHtml: escapeHtml(movie.displayTitle),
        onOpen: () => startQueue(moviesQueue, movie.path, false),
      });
      el.tree.appendChild(row);
    }
  }

  if (library.unsorted.length) {
    const label = document.createElement('div');
    label.className = 'group-label';
    label.textContent = 'Unsorted';
    el.tree.appendChild(label);
    for (const item of library.unsorted) {
      const row = makeRow({
        path: item.path,
        labelHtml: escapeHtml(item.displayTitle),
        onOpen: () => startQueue(unsortedQueue, item.path, false),
      });
      el.tree.appendChild(row);
    }
  }

  applySearch(el.search.value);
  highlightPlaying();
}

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ---------- Search filter ----------

function applySearch(term) {
  const q = term.trim().toLowerCase();
  const rows = el.tree.querySelectorAll('.row');
  if (!q) {
    rows.forEach((r) => {
      r.style.display = '';
    });
    el.tree.querySelectorAll('.node').forEach((n) => n.classList.remove('collapsed'));
    return;
  }

  // Leaf rows (with data-path) match by their own text; branch rows show if any
  // descendant leaf matches.
  el.tree.querySelectorAll('.node').forEach((node) => {
    const leaves = node.querySelectorAll('.row[data-path]');
    let anyMatch = false;
    leaves.forEach((leaf) => {
      const match = leaf.textContent.toLowerCase().includes(q);
      leaf.style.display = match ? '' : 'none';
      if (match) anyMatch = true;
    });
    const header = node.querySelector(':scope > .row');
    if (header && !header.dataset.path) {
      header.style.display = anyMatch ? '' : 'none';
      node.classList.toggle('collapsed', !anyMatch);
    }
  });

  // Top-level standalone leaves (movies / unsorted).
  el.tree.querySelectorAll(':scope > .row[data-path]').forEach((leaf) => {
    leaf.style.display = leaf.textContent.toLowerCase().includes(q) ? '' : 'none';
  });
}

// ---------- Watched ----------

function toggleWatched(path) {
  if (watched[path]) delete watched[path];
  else watched[path] = true;
  persistWatched();
  updateWatchedUi(path);
}

function markWatched(path) {
  if (!path || watched[path]) return;
  watched[path] = true;
  persistWatched();
  updateWatchedUi(path);
}

function updateWatchedUi(path) {
  const ref = rowsByPath.get(path);
  if (!ref) return;
  const on = isWatched(path);
  ref.dot.classList.toggle('on', on);
  ref.row.classList.toggle('watched', on);
}

// ---------- Playback ----------

function shuffleIndices(indices, avoidFirstPath) {
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  if (
    avoidFirstPath &&
    indices.length > 1 &&
    queue[indices[0]] &&
    queue[indices[0]].path === avoidFirstPath
  ) {
    [indices[0], indices[1]] = [indices[1], indices[0]];
  }
}

function buildOrder(anchorPath) {
  const indices = queue.map((_, i) => i);
  if (settings.shuffle) shuffleIndices(indices, anchorPath);
  order = indices;
}

function startQueue(items, path, keepShuffleAnchor) {
  queue = items.slice();
  buildOrder(keepShuffleAnchor ? path : null);
  orderPos = order.findIndex((qi) => queue[qi].path === path);
  if (orderPos < 0) orderPos = 0;
  loadAndPlay(queue[order[orderPos]]);
}

function loadAndPlay(item) {
  if (!item) return;
  currentItem = item;
  el.video.src = api.toFileUrl(item.path);
  el.poster.classList.add('hidden');
  el.npTitle.textContent = item.label;
  el.nowPlaying.classList.add('show');
  el.video.load();
  const play = el.video.play();
  if (play && typeof play.catch === 'function') play.catch(() => {});
  highlightPlaying();
}

function highlightPlaying() {
  el.tree.querySelectorAll('.row.playing').forEach((r) => r.classList.remove('playing'));
  if (!currentItem) return;
  const ref = rowsByPath.get(currentItem.path);
  if (ref) {
    ref.row.classList.add('playing');
    let node = ref.row.closest('.node');
    while (node) {
      node.classList.remove('collapsed');
      node = node.parentElement ? node.parentElement.closest('.node') : null;
    }
    ref.row.scrollIntoView({ block: 'nearest' });
  }
}

// Autoplay advancement: honours autoskip (skip watched), wrapping once.
function advanceAuto() {
  if (!queue.length) return false;
  const n = order.length;
  for (let step = 1; step <= n; step += 1) {
    const pos = (orderPos + step) % n;
    const item = queue[order[pos]];
    if (!settings.skipWatched || !isWatched(item.path)) {
      orderPos = pos;
      loadAndPlay(item);
      return true;
    }
  }
  return false;
}

// Manual prev/next always plays regardless of watched state.
function manualStep(delta) {
  if (!queue.length) return;
  const n = order.length;
  orderPos = ((orderPos + delta) % n + n) % n;
  loadAndPlay(queue[order[orderPos]]);
}

function playAll(shuffle) {
  if (!allItems.length) return;
  if (shuffle !== settings.shuffle) {
    settings.shuffle = shuffle;
    reflectToggles();
    persistSettings();
  }
  queue = allItems.slice();
  buildOrder(null);
  orderPos = 0;
  loadAndPlay(queue[order[0]]);
}

// ---------- Controls wiring ----------

function togglePlay() {
  if (!currentItem) return;
  if (el.video.paused) el.video.play().catch(() => {});
  else el.video.pause();
}

function updatePlayButton() {
  el.playBtn.textContent = el.video.paused ? '▶' : '❚❚';
}

function updateMuteButton() {
  el.muteBtn.textContent = el.video.muted || el.video.volume === 0 ? '🔇' : '🔊';
}

function reflectToggles() {
  el.autoplayBtn.setAttribute('aria-pressed', String(settings.autoplay));
  el.skipBtn.setAttribute('aria-pressed', String(settings.skipWatched));
  el.shuffleBtn.setAttribute('aria-pressed', String(settings.shuffle));
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else el.videoShell.requestFullscreen().catch(() => {});
}

function wireControls() {
  el.chooseFolder.addEventListener('click', chooseFolder);
  el.playAll.addEventListener('click', () => playAll(false));
  el.shuffleAll.addEventListener('click', () => playAll(true));
  el.search.addEventListener('input', (e) => applySearch(e.target.value));

  el.playBtn.addEventListener('click', togglePlay);
  el.prevBtn.addEventListener('click', () => manualStep(-1));
  el.nextBtn.addEventListener('click', () => manualStep(1));

  el.muteBtn.addEventListener('click', () => {
    el.video.muted = !el.video.muted;
    updateMuteButton();
  });

  el.volume.addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    el.video.volume = v;
    el.video.muted = v === 0;
    settings.volume = v;
    persistSettings();
    updateMuteButton();
  });

  el.speed.addEventListener('change', (e) => {
    const rate = parseFloat(e.target.value);
    el.video.playbackRate = rate;
    settings.playbackRate = rate;
    persistSettings();
  });

  el.seek.addEventListener('input', (e) => {
    if (!el.video.duration) return;
    const frac = parseFloat(e.target.value) / SEEK_RESOLUTION;
    el.video.currentTime = frac * el.video.duration;
  });

  el.autoplayBtn.addEventListener('click', () => {
    settings.autoplay = !settings.autoplay;
    reflectToggles();
    persistSettings();
  });
  el.skipBtn.addEventListener('click', () => {
    settings.skipWatched = !settings.skipWatched;
    reflectToggles();
    persistSettings();
  });
  el.shuffleBtn.addEventListener('click', () => {
    settings.shuffle = !settings.shuffle;
    reflectToggles();
    persistSettings();
    if (queue.length) {
      const anchor = currentItem ? currentItem.path : null;
      buildOrder(anchor);
      orderPos = order.findIndex((qi) => queue[qi].path === anchor);
      if (orderPos < 0) orderPos = 0;
    }
  });

  el.fullscreenBtn.addEventListener('click', toggleFullscreen);
}

function wireVideo() {
  el.video.addEventListener('play', updatePlayButton);
  el.video.addEventListener('pause', updatePlayButton);
  el.video.addEventListener('volumechange', updateMuteButton);
  el.video.addEventListener('click', togglePlay);

  el.video.addEventListener('loadedmetadata', () => {
    el.video.playbackRate = settings.playbackRate;
    el.video.volume = settings.volume;
    el.durTime.textContent = formatTime(el.video.duration);
  });

  el.video.addEventListener('timeupdate', () => {
    const { currentTime, duration } = el.video;
    el.curTime.textContent = formatTime(currentTime);
    if (duration > 0) {
      const frac = currentTime / duration;
      el.seek.value = String(Math.round(frac * SEEK_RESOLUTION));
      el.seek.style.setProperty('--progress', `${frac * 100}%`);
      if (frac >= WATCH_THRESHOLD && currentItem) markWatched(currentItem.path);
    }
  });

  el.video.addEventListener('progress', () => {
    const { buffered, duration } = el.video;
    if (buffered.length && duration > 0) {
      const end = buffered.end(buffered.length - 1);
      el.buffered.style.width = `${(end / duration) * 100}%`;
    }
  });

  el.video.addEventListener('ended', () => {
    if (currentItem) markWatched(currentItem.path);
    if (settings.autoplay) advanceAuto();
  });
}

function wireShortcuts() {
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    switch (e.key) {
      case ' ':
        e.preventDefault();
        togglePlay();
        break;
      case 'ArrowRight':
        e.preventDefault();
        el.video.currentTime = Math.min(el.video.duration || 0, el.video.currentTime + SEEK_STEP);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        el.video.currentTime = Math.max(0, el.video.currentTime - SEEK_STEP);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setVolume(el.video.volume + VOLUME_STEP);
        break;
      case 'ArrowDown':
        e.preventDefault();
        setVolume(el.video.volume - VOLUME_STEP);
        break;
      case 'f':
      case 'F':
        toggleFullscreen();
        break;
      case 'm':
      case 'M':
        el.video.muted = !el.video.muted;
        updateMuteButton();
        break;
      default:
        break;
    }
  });
}

function setVolume(v) {
  const clamped = Math.min(1, Math.max(0, v));
  el.video.volume = clamped;
  el.video.muted = clamped === 0;
  el.volume.value = String(clamped);
  settings.volume = clamped;
  persistSettings();
  updateMuteButton();
}

// ---------- Folder / init ----------

async function chooseFolder() {
  const folder = await api.selectFolder();
  if (!folder) return;
  settings.lastFolder = folder;
  persistSettings();
  await loadFolder(folder);
}

async function loadFolder(folder) {
  el.folderPath.textContent = folder;
  el.folderPath.title = folder;
  library = await api.scanLibrary(folder);
  rebuildQueues();
  renderTree();
}

async function init() {
  settings = await api.getSettings();
  watched = (await api.getWatched()) || {};

  el.volume.value = String(settings.volume);
  el.video.volume = settings.volume;
  el.video.playbackRate = settings.playbackRate;
  el.speed.value = String(settings.playbackRate);
  reflectToggles();
  updatePlayButton();
  updateMuteButton();

  wireControls();
  wireVideo();
  wireShortcuts();

  if (settings.lastFolder) {
    await loadFolder(settings.lastFolder);
  }
}

init();
