import { Directory, File, Paths } from "expo-file-system";

export function makeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

export function splitMultiValues(input, splitComma = false) {
  if (Array.isArray(input)) {
    return [...new Set(input.map((v) => String(v || "").trim()).filter(Boolean))];
  }
  const raw = String(input || "").trim();
  if (!raw) return [];
  const regex = splitComma ? /[;,]+/ : /[;]+/;
  return [...new Set(raw.split(regex).map((v) => v.trim()).filter(Boolean))];
}

export function parseFileMeta(fileName) {
  const clean = String(fileName || "").replace(/\.[^/.]+$/, "").trim();
  const dashIdx = clean.indexOf(" - ");
  if (dashIdx > 0 && dashIdx < clean.length - 3) {
    const artistPart = clean.slice(0, dashIdx).trim();
    const artists = splitMultiValues(artistPart, true);
    return {
      title: clean.slice(dashIdx + 3).trim(),
      artists: artists.length ? artists : [artistPart],
    };
  }
  return {
    title: clean || "Không rõ",
    artists: [],
  };
}

export function parseReleaseDate(input) {
  const raw = String(input || "").trim();
  if (!raw) return { year: "", month: "", day: "", iso: "" };
  const m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(raw);
  if (m) {
    const year = m[1];
    const month = m[2] ? m[2].padStart(2, "0") : "";
    const day = m[3] ? m[3].padStart(2, "0") : "";
    const iso = day && month ? `${year}-${month}-${day}` : month ? `${year}-${month}` : year;
    return { year, month, day, iso };
  }
  const yr = /(\d{4})/.exec(raw);
  if (yr) return { year: yr[1], month: "", day: "", iso: yr[1] };
  return { year: "", month: "", day: "", iso: "" };
}

export function composeReleaseDate({ year = "", month = "", day = "" }) {
  const y = String(year || "").replace(/\D/g, "").slice(0, 4);
  if (y.length !== 4) return "";
  const m = String(month || "").replace(/\D/g, "");
  const d = String(day || "").replace(/\D/g, "");
  if (m) {
    const mm = m.padStart(2, "0");
    if (d) return `${y}-${mm}-${d.padStart(2, "0")}`;
    return `${y}-${mm}`;
  }
  return y;
}

export function formatReleaseDateDisplay(input) {
  const { year, month, day } = parseReleaseDate(input);
  if (!year) return "";
  if (day && month) return `${day}/${month}/${year}`;
  if (month) return `${month}/${year}`;
  return year;
}

export function parseLyrics(rawText) {
  const lines = String(rawText || "").split(/\r?\n/);
  const lrcRegex = /^\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$/;
  let hasTimestamps = false;

  const parsed = lines
    .map((line) => {
      const m = lrcRegex.exec(line.trim());
      if (m) {
        hasTimestamps = true;
        const mins = Number(m[1]);
        const secs = Number(m[2]);
        const frac = m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0;
        return { time: mins * 60 + secs + frac, text: m[4] || "♪" };
      }
      return { time: null, text: line };
    })
    .filter((item) => item.time !== null || item.text.trim() !== "");

  return { hasTimestamps, lines: parsed };
}

export function getActiveLyricIndex(parsedLyrics, currentTime, duration) {
  if (!parsedLyrics?.lines?.length) return -1;
  if (parsedLyrics.hasTimestamps) {
    let active = -1;
    for (let i = 0; i < parsedLyrics.lines.length; i++) {
      const t = parsedLyrics.lines[i].time;
      if (t !== null && t <= currentTime + 0.15) active = i;
    }
    return active;
  }
  if (!duration || duration <= 0 || currentTime <= 0) return 0;
  const ratio = Math.max(0, Math.min(0.999, currentTime / duration));
  return Math.floor(ratio * parsedLyrics.lines.length);
}

export function formatLrcTimestamp(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(safe / 60).toString().padStart(2, "0");
  const secs = Math.floor(safe % 60).toString().padStart(2, "0");
  const hundredths = Math.floor((safe % 1) * 100).toString().padStart(2, "0");
  return `[${mins}:${secs}.${hundredths}]`;
}

export function shiftLrcTimestamps(rawText, deltaSeconds) {
  if (!rawText || !deltaSeconds) return rawText || "";
  return String(rawText).replace(
    /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g,
    (_match, mStr, sStr, fStr) => {
      const mins = Number(mStr);
      const secs = Number(sStr);
      const frac = fStr ? Number(fStr.padEnd(3, "0")) / 1000 : 0;
      const total = Math.max(0, mins * 60 + secs + frac + deltaSeconds);
      return formatLrcTimestamp(total);
    }
  );
}

/**
 * Copies a picked file (audio or cover image) into persistent app document storage
 * so it remains playable/visible across Expo restarts.
 */
export async function persistPickedUri(sourceUri, folderName, extension = "mp3") {
  try {
    const dir = new Directory(Paths.document, folderName);
    if (!dir.exists) {
      dir.create({ idempotent: true, intermediates: true });
    }
    const safeExt = String(extension || "dat").replace(/[^a-z0-9]/gi, "") || "dat";
    const dest = new File(dir, `${makeId()}.${safeExt}`);
    const src = new File(sourceUri);
    await src.copy(dest);
    return dest.uri;
  } catch {
    return sourceUri;
  }
}

/**
 * Downloads a remote image URL (e.g., iTunes cover art) into persistent local storage
 * so it stays offline-ready and can be embedded into .mp3 ID3v2.3 tags.
 */
export async function persistRemoteImageToDisk(imageUrl, folderName = "sonotheca_covers") {
  if (!imageUrl) return null;
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) return imageUrl;
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length < 100) return imageUrl;
    const dir = new Directory(Paths.document, folderName);
    if (!dir.exists) {
      dir.create({ idempotent: true, intermediates: true });
    }
    const dest = new File(dir, `${makeId()}.jpg`);
    dest.write(bytes);
    return dest.uri;
  } catch {
    return imageUrl;
  }
}

/**
 * Permanently deletes a local file URI stored on the device (e.g. sonotheca_audio/ or sonotheca_covers/).
 */
export function deletePersistedFile(uri) {
  if (!uri || typeof uri !== "string" || !uri.startsWith("file://")) return false;
  try {
    const target = new File(uri);
    if (target.exists) {
      target.delete();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
