/**
 * Parses either synced LRC lyrics ("[00:15.20] Line...") or plain text lyrics.
 */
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

/**
 * Computes the active lyric line index for BOTH synced (.lrc) AND plain lyrics.
 * - Synced lyrics: matches exact timestamp.
 * - Plain lyrics: smoothly advances proportionally across playback progress!
 */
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

  // Plain lyrics proportional running mode
  if (!duration || duration <= 0 || currentTime <= 0) return 0;
  const ratio = Math.max(0, Math.min(0.999, currentTime / duration));
  return Math.floor(ratio * parsedLyrics.lines.length);
}

export function formatLrcTimestamp(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(safe / 60)
    .toString()
    .padStart(2, "0");
  const secs = Math.floor(safe % 60)
    .toString()
    .padStart(2, "0");
  const hundredths = Math.floor((safe % 1) * 100)
    .toString()
    .padStart(2, "0");
  return `[${mins}:${secs}.${hundredths}]`;
}

/**
 * Shifts every [mm:ss.xx] timestamp in an LRC text by deltaSeconds (clamped >= 0).
 */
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
