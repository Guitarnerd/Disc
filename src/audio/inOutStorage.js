// Per-track In/Out points: one trim range per track, like an editor's
// source monitor. Stored as fractions (0-1) of the track's duration, the
// same convention marked sections use. Either end may be null (only an
// In, or only an Out). Unlike sections (any number of separate clips),
// this is the track's own trim: playback starts at In and stops at Out,
// and dragging the whole track out sends just that range.
const STORAGE_KEY = "disc.trackInOut";

export function loadTrackInOut() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveTrackInOut(map) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function hasInOut(inOut) {
  return Boolean(inOut && (inOut.inFraction != null || inOut.outFraction != null));
}

// The trim as a section-shaped object, so the existing section clip
// machinery (src/audio/sectionDrag.js) can render and cache it. The id
// carries the range itself, so a changed In/Out never reuses a stale clip.
export function inOutAsSection(inOut) {
  if (!hasInOut(inOut)) return null;
  const startFraction = inOut.inFraction ?? 0;
  const endFraction = inOut.outFraction ?? 1;
  const id = `inout-${Math.round(startFraction * 1e5)}-${Math.round(endFraction * 1e5)}`;
  return { id, startFraction, endFraction };
}
