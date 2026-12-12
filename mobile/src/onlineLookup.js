/**
 * Mobile Online Lyrics (LRCLIB) & Track Metadata/Artwork (iTunes Search) lookup utilities.
 */

function cleanSearchTerm(str) {
  return String(str || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*(official|mv|video|lyric|audio|hd|4k|prod\.?)[^)]*\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchOnlineLyrics({ title = "", artist = "", album = "", duration = 0 } = {}) {
  const cleanTitle = cleanSearchTerm(title);
  const cleanArtist =
    artist && artist !== "Nghệ sĩ chưa rõ" ? cleanSearchTerm(artist.split(/[,;]/)[0]) : "";

  if (!cleanTitle) {
    return { ok: false, error: "Cần có tên bài hát để tìm lời." };
  }

  try {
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
            bestLyrics: best,
            isSynced: Boolean(data.syncedLyrics),
            matchedTrack: `${data.trackName || cleanTitle} — ${data.artistName || cleanArtist}`,
          };
        }
      }
    }

    const q = cleanArtist ? `${cleanTitle} ${cleanArtist}` : cleanTitle;
    const searchRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`);
    if (!searchRes.ok) return { ok: false, error: "Không thể kết nối LRCLIB." };
    const list = await searchRes.json();
    if (!Array.isArray(list) || list.length === 0) {
      return { ok: false, error: "Không tìm thấy lời phù hợp trên LRCLIB." };
    }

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
    if (!top) return { ok: false, error: "Chưa có lời cho bài hát này." };
    return {
      ok: true,
      bestLyrics: (top.syncedLyrics || top.plainLyrics || "").trim(),
      isSynced: Boolean(top.syncedLyrics),
      matchedTrack: `${top.trackName || cleanTitle} — ${top.artistName || ""}`.trim(),
    };
  } catch {
    return { ok: false, error: "Lỗi mạng khi tìm lời bài hát." };
  }
}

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
    if (!res.ok) return { ok: false, error: "Không thể kết nối kho nhạc trực tuyến." };
    const json = await res.json();
    const results = Array.isArray(json?.results) ? json.results : [];
    if (!results.length) return { ok: false, error: "Không tìm thấy thông tin khớp bài hát." };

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
    };
  } catch {
    return { ok: false, error: "Lỗi mạng khi tìm thông tin bài hát." };
  }
}
