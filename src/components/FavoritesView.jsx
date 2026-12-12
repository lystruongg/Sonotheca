import { useMemo, useState } from "react";
import {
  CloseIcon,
  EditIcon,
  HeartIcon,
  PlayIcon,
  PlaylistIcon,
  SearchIcon,
  ShuffleIcon,
  SonothecaLogo,
} from "./Icons";
import { formatMultiValues, formatReleaseDateDisplay } from "../utils/id3";

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "--:--";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

export default function FavoritesView({
  playlist = [],
  likedIds = [],
  playStats = null,
  currentSongIndex,
  isPlaying,
  onPlaySong,
  onPlayShuffleSong,
  toggleLike,
  onEditSong,
  onGoToLibrary,
  onOpenStats,
}) {
  const [query, setQuery] = useState("");

  const recap = useMemo(() => {
    const byId = playStats?.bySongId || {};
    const entries = playlist
      .map((song, idx) => ({
        song,
        idx,
        plays: byId[song.id]?.plays || 0,
        lastPlayedAt: byId[song.id]?.lastPlayedAt || 0,
      }))
      .filter((e) => e.plays > 0);

    if (entries.length === 0) return null;

    const totalPlays = entries.reduce((sum, e) => sum + e.plays, 0);
    const totalMinutes = Math.max(1, Math.round((playStats?.totalListenSec || 0) / 60));
    const topTrack = [...entries].sort((a, b) => b.plays - a.plays)[0];

    const artistCounts = new Map();
    for (const e of entries) {
      const artists = e.song.metadata?.artists?.length
        ? e.song.metadata.artists
        : e.song.metadata?.artist && e.song.metadata.artist !== "Nghệ sĩ chưa rõ"
        ? [e.song.metadata.artist]
        : [];
      for (const a of artists) {
        artistCounts.set(a, (artistCounts.get(a) || 0) + e.plays);
      }
    }
    let topArtist = null;
    for (const [name, count] of artistCounts.entries()) {
      if (!topArtist || count > topArtist.count) topArtist = { name, count };
    }

    const recentTracks = [...entries]
      .filter((e) => e.lastPlayedAt > 0)
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, 5);

    return { totalPlays, totalMinutes, topTrack, topArtist, recentTracks };
  }, [playlist, playStats]);

  const favoriteSongs = useMemo(() => {
    const likedSet = new Set(likedIds);
    const q = query.trim().toLowerCase();
    return playlist
      .map((song, idx) => ({ ...song, originalIndex: idx }))
      .filter((song) => {
        if (!likedSet.has(song.id)) return false;
        if (!q) return true;
        return (
          (song.metadata?.title || song.name).toLowerCase().includes(q) ||
          formatMultiValues(song.metadata?.artists || song.metadata?.artist).toLowerCase().includes(q) ||
          formatMultiValues(song.metadata?.albums || song.metadata?.album).toLowerCase().includes(q)
        );
      });
  }, [playlist, likedIds, query]);

  const totalSec = useMemo(
    () => favoriteSongs.reduce((sum, s) => sum + (s.metadata?.duration || 0), 0),
    [favoriteSongs]
  );

  return (
    <section className="playlist-page">
      {/* Favorites Hero Header */}
      <div className="collection-detail-hero">
        <div
          className="collection-detail-hero__cover"
          style={{
            width: 146,
            height: 146,
            background: "linear-gradient(135deg, var(--accent-bright) 0%, var(--accent) 55%, var(--accent-deep) 100%)",
          }}
        >
          <HeartIcon filled size={60} />
        </div>

        <div className="collection-detail-hero__info">
          <span className="release-pill" style={{ alignSelf: "flex-start" }}>
            BỘ SƯU TẬP TỰ ĐỘNG
          </span>
          <h1 className="collection-detail-hero__title">Bài hát yêu thích</h1>
          <p className="collection-detail-hero__artist">
            {favoriteSongs.length} bài hát
            {totalSec > 0 ? ` • ${Math.max(1, Math.round(totalSec / 60))} phút` : ""}
          </p>

          <div className="collection-hero__actions" style={{ marginTop: "6px" }}>
            {favoriteSongs.length > 0 && (
              <>
                <button
                  type="button"
                  className="header-upload-btn"
                  onClick={() => onPlaySong(favoriteSongs[0].originalIndex)}
                >
                  <PlayIcon size={15} />
                  <span>Phát tất cả</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    const rand = favoriteSongs[Math.floor(Math.random() * favoriteSongs.length)];
                    onPlayShuffleSong?.(rand.originalIndex);
                  }}
                >
                  <ShuffleIcon size={15} />
                  <span>Phát ngẫu nhiên</span>
                </button>
              </>
            )}

            {likedIds.length > 0 && (
              <div className="search-box" style={{ maxWidth: "250px" }}>
                <span className="search-box__icon">
                  <SearchIcon size={15} />
                </span>
                <input
                  type="text"
                  className="search-box__input"
                  placeholder="Tìm trong yêu thích..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button
                    type="button"
                    className="search-box__clear"
                    onClick={() => setQuery("")}
                    aria-label="Xóa tìm kiếm"
                  >
                    <CloseIcon size={12} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Warm Editorial Listening Recap ("Góc nghe của bạn") */}
      {recap && (
        <div className="recap-banner">
          <div className="recap-banner__lead">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
              <div className="recap-banner__eyebrow">GÓC NGHE CỦA BẠN</div>
              {onOpenStats && (
                <button
                  type="button"
                  className="recap-stats-link"
                  onClick={onOpenStats}
                >
                  Xem thống kê & lịch sử →
                </button>
              )}
            </div>
            <div className="recap-banner__headline">
              {recap.totalMinutes >= 60
                ? `${Math.floor(recap.totalMinutes / 60)} giờ ${recap.totalMinutes % 60} phút đắm chìm`
                : `${recap.totalMinutes} phút đắm chìm`}{" "}
              <span>• {recap.totalPlays} lượt phát</span>
            </div>
            {recap.topArtist && (
              <div className="recap-banner__sub">
                Giọng ca đồng hành nhiều nhất:{" "}
                <strong>{recap.topArtist.name}</strong> ({recap.topArtist.count} lượt)
              </div>
            )}
          </div>

          {recap.topTrack && (
            <button
              type="button"
              className="recap-top-track"
              onClick={() => onPlaySong(recap.topTrack.idx)}
              title="Phát bài hát nghe nhiều nhất"
            >
              <div className="recap-top-track__art">
                {recap.topTrack.song.metadata?.picture ? (
                  <img
                    src={recap.topTrack.song.metadata.picture}
                    alt={recap.topTrack.song.metadata?.title || recap.topTrack.song.name}
                  />
                ) : (
                  <SonothecaLogo size={22} />
                )}
              </div>
              <div className="recap-top-track__meta">
                <span className="recap-top-track__label">
                  Nghe nhiều nhất • {recap.topTrack.plays} lượt
                </span>
                <span className="recap-top-track__title">
                  {recap.topTrack.song.metadata?.title ||
                    recap.topTrack.song.name.replace(/\.[^/.]+$/, "")}
                </span>
                <span className="recap-top-track__artist">
                  {formatMultiValues(
                    recap.topTrack.song.metadata?.artists || recap.topTrack.song.metadata?.artist,
                    "Nghệ sĩ chưa rõ"
                  )}
                </span>
              </div>
              <span className="recap-top-track__play">
                <PlayIcon size={14} />
              </span>
            </button>
          )}

          {recap.recentTracks.length > 0 && (
            <div className="recap-recent">
              <span className="recap-recent__label">Vừa nghe gần đây</span>
              <div className="recap-recent__chips">
                {recap.recentTracks.map((item) => (
                  <button
                    key={item.song.id}
                    type="button"
                    className="recap-recent-chip"
                    onClick={() => onPlaySong(item.idx)}
                  >
                    <PlayIcon size={10} />
                    <span>
                      {item.song.metadata?.title ||
                        item.song.name.replace(/\.[^/.]+$/, "")}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Favorite Track List */}
      {favoriteSongs.length === 0 ? (
        <div className="empty-library-card">
          <div className="dropzone__icon" style={{ width: 66, height: 66, borderRadius: 20 }}>
            <HeartIcon size={30} />
          </div>
          <h2 style={{ fontSize: "19px", fontWeight: 800 }}>
            {likedIds.length === 0 ? "Chưa có bài hát yêu thích nào" : "Không tìm thấy bài hát phù hợp"}
          </h2>
          <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", maxWidth: "400px" }}>
            Nhấn biểu tượng trái tim ♥ trên bất kỳ bài hát nào trong thư viện hoặc trên thanh phát nhạc để lưu vào đây.
          </p>
          {likedIds.length === 0 && (
            <button type="button" className="header-upload-btn" onClick={onGoToLibrary}>
              <PlaylistIcon size={16} />
              <span>Khám phá thư viện</span>
            </button>
          )}
        </div>
      ) : (
        <div className="playlist-card">
          <div className="track-table-head">
            <span>Bài hát / Nghệ sĩ</span>
            <span>Album</span>
            <span className="track-head-release">Phát hành</span>
            <span style={{ textAlign: "right" }}>Thời lượng</span>
          </div>

          {favoriteSongs.map((song) => {
            const isActive = song.originalIndex === currentSongIndex;
            const title = song.metadata?.title || song.name.replace(/\.[^/.]+$/, "");
            const artist = formatMultiValues(
              song.metadata?.artists || song.metadata?.artist,
              "Nghệ sĩ chưa rõ"
            );
            const albumsArr = song.metadata?.albums?.length
              ? song.metadata.albums
              : song.metadata?.album
              ? [song.metadata.album]
              : [];
            const relDate = formatReleaseDateDisplay(
              song.metadata?.releaseDate || song.metadata?.year || ""
            );

            return (
              <div
                key={song.id}
                className={`track-row track-row--grid ${isActive ? "track-row--active" : ""}`}
                onClick={() => onPlaySong(song.originalIndex)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && onPlaySong(song.originalIndex)}
              >
                <div className="track-cell-main">
                  <div className="track-row__art">
                    {song.metadata?.picture ? (
                      <img src={song.metadata.picture} alt={title} />
                    ) : (
                      <SonothecaLogo size={22} />
                    )}
                    <div className="track-row__play-overlay">
                      {isActive ? (
                        <span className={`eq-bars ${!isPlaying ? "eq-bars--paused" : ""}`} aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                      ) : (
                        <PlayIcon size={16} />
                      )}
                    </div>
                  </div>
                  <div className="track-row__meta">
                    <div className="track-row__title" title={title}>
                      {title}
                    </div>
                    <div className="track-row__artist" title={artist}>
                      {artist}
                    </div>
                  </div>
                </div>

                <div
                  className={`track-cell-album ${!albumsArr[0] ? "track-cell-album--empty" : ""}`}
                  title={albumsArr.join(" • ")}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                    {albumsArr[0] || "—"}
                  </span>
                  {albumsArr.length > 1 && (
                    <span className="album-extra-badge">+{albumsArr.length - 1}</span>
                  )}
                </div>

                <div className="track-cell-release">
                  {song.metadata?.releaseType && (
                    <span className="release-pill">{song.metadata.releaseType}</span>
                  )}
                  {relDate ? <span>{relDate}</span> : !song.metadata?.releaseType ? "—" : null}
                </div>

                <div className="track-cell-end">
                  <button
                    type="button"
                    className="track-row__action track-row__action--edit"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditSong?.(song);
                    }}
                    title="Chỉnh sửa bài hát"
                    aria-label="Chỉnh sửa bài hát"
                  >
                    <EditIcon size={14} />
                  </button>

                  <button
                    type="button"
                    className="track-row__action track-row__action--heart track-row__action--liked"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleLike(song.id);
                    }}
                    title="Bỏ yêu thích"
                    aria-label="Bỏ yêu thích"
                  >
                    <HeartIcon filled size={15} />
                  </button>

                  <span className="track-row__duration">
                    {formatDuration(song.metadata?.duration)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
