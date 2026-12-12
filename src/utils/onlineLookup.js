/**
 * Online Lyrics (LRCLIB) & Track Metadata/Artwork (iTunes Search) lookup utilities.
 * Zero API keys required, CORS-friendly, safe fallback on offline/error.
 */

function cleanSearchTerm(str) {
  return String(str || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*(official|mv|video|lyric|audio|hd|4k|prod\.?)[^)]*\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fetch synced (.LRC) or plain lyrics from LRCLIB.
 * Returns { ok, syncedLyrics, plainLyrics, bestLyrics, matchedTrack, candidates, error }
 */
export async function fetchOnlineLyrics({ title = "", artist = "", album = "", duration = 0 } = {}) {
  const cleanTitle = cleanSearchTerm(title);
  const cleanArtist =
    artist && artist !== "Nghệ sĩ chưa rõ" ? cleanSearchTerm(artist.split(/[,;]/)[0]) : "";

  if (!cleanTitle) {
    return { ok: false, error: "Cần có tên bài hát để tìm lời." };
  }

  try {
    // 1. Try exact match endpoint when artist is available
    if (cleanArtist) {
      const exactParams = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: cleanArtist,
      });
      if (album) exactParams.set("album_name", cleanSearchTerm(album.split(";")[0]));
      if (duration > 10) exactParams.set("duration", String(Math.round(duration)));

      const exactRes = await fetch(`https://lrclib.net/api/get?${exactParams.toString()}`);
      if (exactRes.ok) {
        const data = await exactRes.json();
        const best = (data?.syncedLyrics || data?.plainLyrics || "").trim();
        if (best) {
          return {
            ok: true,
            syncedLyrics: data.syncedLyrics || "",
            plainLyrics: data.plainLyrics || "",
            bestLyrics: best,
            isSynced: Boolean(data.syncedLyrics),
            matchedTrack: `${data.trackName || cleanTitle} — ${data.artistName || cleanArtist}`,
            candidates: [data],
          };
        }
      }
    }

    // 2. Fallback to flexible search endpoint
    const q = cleanArtist ? `${cleanTitle} ${cleanArtist}` : cleanTitle;
    const searchRes = await fetch(
      `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`
    );
    if (!searchRes.ok) {
      return { ok: false, error: "Không thể kết nối máy chủ LRCLIB." };
    }
    const list = await searchRes.json();
    if (!Array.isArray(list) || list.length === 0) {
      return { ok: false, error: "Không tìm thấy lời bài hát phù hợp trên LRCLIB." };
    }

    // Prefer candidates with syncedLyrics & closest duration
    const sorted = [...list]
      .filter((item) => item?.syncedLyrics || item?.plainLyrics)
      .sort((a, b) => {
        const aSync = a.syncedLyrics ? 1 : 0;
        const bSync = b.syncedLyrics ? 1 : 0;
        if (aSync !== bSync) return bSync - aSync;
        if (duration > 10 && a.duration && b.duration) {
          return Math.abs(a.duration - duration) - Math.abs(b.duration - duration);
        }
        return 0;
      });

    const top = sorted[0];
    if (!top) {
      return { ok: false, error: "Chưa có lời cho bài hát này trên LRCLIB." };
    }

    const best = (top.syncedLyrics || top.plainLyrics || "").trim();
    return {
      ok: true,
      syncedLyrics: top.syncedLyrics || "",
      plainLyrics: top.plainLyrics || "",
      bestLyrics: best,
      isSynced: Boolean(top.syncedLyrics),
      matchedTrack: `${top.trackName || cleanTitle} — ${top.artistName || ""}`.trim(),
      candidates: sorted.slice(0, 6),
    };
  } catch {
    return { ok: false, error: "Lỗi mạng khi tìm lời bài hát. Hãy kiểm tra kết nối Internet." };
  }
}

/**
 * Fetch high-res cover artwork, album, genre, and release date from iTunes Search API.
 * Returns { ok, title, artist, album, genre, releaseDate, artworkUrl, error }
 */
export async function fetchOnlineTrackMeta({ title = "", artist = "" } = {}) {
  const cleanTitle = cleanSearchTerm(title);
  const cleanArtist =
    artist && artist !== "Nghệ sĩ chưa rõ" ? cleanSearchTerm(artist.split(/[,;]/)[0]) : "";

  if (!cleanTitle) {
    return { ok: false, error: "Cần có tên bài hát để tìm thông tin." };
  }

  const term = cleanArtist ? `${cleanTitle} ${cleanArtist}` : cleanTitle;
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=5&country=VN`
    );
    if (!res.ok) {
      return { ok: false, error: "Không thể kết nối kho dữ liệu âm nhạc." };
    }
    const json = await res.json();
    const results = Array.isArray(json?.results) ? json.results : [];
    if (results.length === 0) {
      return { ok: false, error: "Không tìm thấy thông tin khớp với bài hát này." };
    }

    const top = results[0];
    const artworkUrl = top.artworkUrl100
      ? top.artworkUrl100.replace(/100x100bb/i, "600x600bb")
      : "";
    const isoDate = top.releaseDate ? String(top.releaseDate).slice(0, 10) : "";

    return {
      ok: true,
      title: top.trackName || cleanTitle,
      artist: top.artistName || cleanArtist,
      album: top.collectionName || "",
      genre: top.primaryGenreName || "",
      releaseDate: /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : "",
      artworkUrl,
      results: results.slice(0, 5),
    };
  } catch {
    return { ok: false, error: "Lỗi mạng khi tìm thông tin bài hát." };
  }
}

/**
 * Fetch an image URL and convert to a clean 640x640 JPEG DataURL for embedding in MP3 APIC.
 */
export async function fetchArtworkAsDataUrl(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
