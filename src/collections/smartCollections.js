// Smart Scan + generated collections.
//
// Smart Scan reads each track's embedded tags (genre, mood, energy, BPM,
// year, artist, album, duration — see "disc:read-metadata" in
// electron/main.js) and caches them here, keyed by track id with the file
// size so a changed file gets re-read. Generated collections are then
// derived from that cache plus the file names, live, every time the
// library changes: they're never stored, never synced (Studio Sync only
// sees the user's own collections), and can't be edited — the user's
// custom collections always stay at the top of the list.

const METADATA_KEY = "disc.trackMetadata";
const BATCH_SIZE = 20;
const MIN_TRACKS = 3; // a "collection" of one or two tracks isn't useful

export function loadTrackMetadata() {
  try {
    const raw = localStorage.getItem(METADATA_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveTrackMetadata(map) {
  try {
    localStorage.setItem(METADATA_KEY, JSON.stringify(map));
  } catch (err) {
    console.error("Disc: couldn't save Smart Scan results", err);
  }
}

// Tracks with no cached metadata, or whose file changed size since.
export function tracksNeedingScan(tracks, metadata) {
  return tracks.filter(
    (t) => t.fileType !== "video" && (!metadata[t.id] || metadata[t.id].sizeBytes !== t.sizeBytes)
  );
}

// Reads tags for the given tracks in batches, calling onProgress(done,
// total) after each and onBatch(entries) with the new cache entries, so the
// caller can show progress and save as it goes.
export async function runSmartScan(tracks, { onProgress, onBatch, isCancelled } = {}) {
  let done = 0;
  for (let i = 0; i < tracks.length; i += BATCH_SIZE) {
    if (isCancelled?.()) return;
    const batch = tracks.slice(i, i + BATCH_SIZE);
    const results = (await window.disc.readMetadata(batch.map((t) => t.filePath))) || [];
    const entries = {};
    batch.forEach((t, j) => {
      // A file that couldn't be read still gets an (empty) entry, so it
      // isn't retried on every scan; a size change will retry it.
      entries[t.id] = { ...(results[j] || {}), sizeBytes: t.sizeBytes };
    });
    done += batch.length;
    onBatch?.(entries);
    onProgress?.(done, tracks.length);
  }
}

// --- Generating collections -------------------------------------------

const CATEGORY_ORDER = ["Mood", "Genre", "Energy", "Tempo", "Length", "Franchise & theme", "Artist", "Era", "Type"];

// Words in titles/file names that say nothing about the music itself.
const STOPWORDS = new Set(
  `the and for with from that this your you are was were into over under feat featuring
  music theme themes song songs soundtrack original ost official audio track tracks version
  remix remastered remaster edit extended full hour hours minutes min mix mixes cover covers
  main title game games video videos sound sounds effect effects sfx free download copyright
  royalty background instrumental part vol volume high quality kbps 320kbps 128kbps 160k mp3
  wav ogg getmp3 pro youtube lyrics epidemic jamendo compound clip clips super time new best
  normal medium low`
    .split(/\s+/)
    .filter(Boolean)
);

function titleCase(word) {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function normalizeLabel(value) {
  return String(value).trim().replace(/\s+/g, " ").split(" ").map(titleCase).join(" ");
}

function stripExt(name) {
  return name.replace(/\.[^./\\]+$/, "");
}

function wordsOf(text) {
  return (text || "")
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*(kbps|getmp3|official|audio|video)[^)]*\)/g, " ")
    .split(/[^a-z0-9']+/)
    .map((w) => w.replace(/^'+|'+$/g, "").replace(/'s$/, ""))
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !STOPWORDS.has(w));
}

function jaccard(a, b) {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

// Returns [{ id, name, category, trackIds, generated: true }], grouped by
// category in CATEGORY_ORDER, largest first within each. trackDurations
// (optional) fills in lengths Smart Scan couldn't read (from decoded
// waveforms).
export function generateCollections(tracks, metadata, trackDurations = {}) {
  const groups = new Map(); // `${category}::${label}` -> { category, name, ids:Set }
  function add(category, name, trackId) {
    const key = `${category}::${name.toLowerCase()}`;
    if (!groups.has(key)) groups.set(key, { category, name, ids: new Set() });
    groups.get(key).ids.add(trackId);
  }

  const audioTracks = tracks.filter((t) => t.fileType !== "video");
  const wordTracks = new Map(); // word -> Set(trackId)

  for (const t of audioTracks) {
    const m = metadata[t.id] || {};

    for (const mood of m.moods || []) add("Mood", normalizeLabel(mood), t.id);
    for (const genre of m.genres || []) add("Genre", normalizeLabel(genre), t.id);
    if (m.energy) add("Energy", `${titleCase(m.energy)} energy`, t.id);

    if (m.bpm) {
      const tempo =
        m.bpm < 90 ? "Slow (under 90 BPM)" : m.bpm < 120 ? "Moderate (90–119 BPM)" : m.bpm < 140 ? "Upbeat (120–139 BPM)" : "Fast (140+ BPM)";
      add("Tempo", tempo, t.id);
    }

    const duration = m.duration ?? trackDurations[t.id] ?? null;
    if (duration) {
      if (duration < 30) add("Length", "Stingers & short cues (under 30s)", t.id);
      else if (duration < 90) add("Length", "Short (30s–1:30)", t.id);
      if (duration >= 900) add("Length", "Mixes & compilations (15+ min)", t.id);
      else if (duration >= 360) add("Length", "Long (6+ min)", t.id);
    }

    if (m.artist) add("Artist", m.artist.trim(), t.id);
    if (m.year) add("Era", `${Math.floor(m.year / 10) * 10}s`, t.id);

    const name = stripExt(t.fileName);
    if (/\bloop(s|ed|able)?\b/i.test(`${name} ${m.title || ""}`)) add("Type", "Loops", t.id);

    // Franchise/theme words: from the title tag, the file name and the album
    // (not the folder — folders are already in the sidebar).
    const words = new Set([...wordsOf(m.title), ...wordsOf(name), ...wordsOf(m.album)]);
    for (const w of words) {
      if (!wordTracks.has(w)) wordTracks.set(w, new Set());
      wordTracks.get(w).add(t.id);
    }
  }

  // Theme words: shared by at least 4 tracks but not so common they mean
  // nothing (over a quarter of the library). Words that always travel
  // together ("legend" + "zelda") collapse into one, keeping the more
  // specific (fewer-track, then longer) word's set under the bigger name.
  const minWord = 4;
  const maxWord = Math.max(minWord + 1, Math.floor(audioTracks.length * 0.25));
  const candidates = [...wordTracks.entries()]
    .filter(([, ids]) => ids.size >= minWord && ids.size <= maxWord)
    .sort((a, b) => b[1].size - a[1].size || b[0].length - a[0].length);
  // A word that's really just an artist's name ("Arthur" for Arthur
  // Benson) would duplicate that artist's own collection.
  const artistSets = [...groups.values()].filter((g) => g.category === "Artist").map((g) => g.ids);
  const kept = [];
  for (const [word, ids] of candidates) {
    if (kept.some((k) => jaccard(k.ids, ids) >= 0.7)) continue;
    if (artistSets.some((a) => jaccard(a, ids) >= 0.7)) continue;
    kept.push({ word, ids });
  }
  for (const { word, ids } of kept.slice(0, 20)) {
    for (const id of ids) add("Franchise & theme", titleCase(word), id);
  }

  const perCategoryCap = { Artist: 12, Genre: 15, Mood: 15 };
  const byCategory = new Map(CATEGORY_ORDER.map((c) => [c, []]));
  for (const g of groups.values()) {
    if (g.ids.size < MIN_TRACKS) continue;
    if (g.category === "Artist" && g.ids.size < 4) continue;
    byCategory.get(g.category).push(g);
  }

  const out = [];
  for (const category of CATEGORY_ORDER) {
    const list = byCategory
      .get(category)
      .sort((a, b) => b.ids.size - a.ids.size || a.name.localeCompare(b.name))
      .slice(0, perCategoryCap[category] ?? 20);
    for (const g of list) {
      out.push({
        id: `generated:${category}:${g.name.toLowerCase()}`,
        name: g.name,
        category,
        trackIds: [...g.ids],
        generated: true,
      });
    }
  }
  return out;
}
