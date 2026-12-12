import { useState, useEffect, useRef, useMemo } from "react";
import {
  BackIcon,
  EditIcon,
  HeartIcon,
  LyricsIcon,
  SonothecaLogo,
} from "./Icons";
import { formatReleaseDateDisplay } from "../utils/id3";
import { getActiveLyricIndex, parseLyrics } from "../utils/lyrics";

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return "Không rõ";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

const BAR_COUNT = 24;

/**
 * Dedicated Full-Screen Now Playing Page (NOT a modal, and NOT a tab!).
 * - Pure, crisp, unobstructed Vinyl Turntable on the left.
 * - Clean side-by-side Running Lyrics studio panel on the right (never overlaid on top of the vinyl!).
 */
export default function SongInfo({
  onBack,
  songInfo,
  isPlaying,
  currentTime = 0,
  duration = 0,
  isLiked,
  onToggleLike,
  onFilterByTag,
  onEditSong,
  onSeekTo,
  analyserRef,
  vinylStyle = "classic",
  visualizerStyle = "bars",
  showTonearm = true,
}) {
  const [bars, setBars] = useState(() => Array(BAR_COUNT).fill(14));
  const [bassPulse, setBassPulse] = useState(1);
  const lyricsScrollRef = useRef(null);
  const activeLyricRef = useRef(null);

  const parsedLyrics = useMemo(
    () => parseLyrics(songInfo?.metadata?.lyrics || ""),
    [songInfo?.metadata?.lyrics]
  );

  const activeLyricIndex = useMemo(
    () =>
      getActiveLyricIndex(
        parsedLyrics,
        currentTime,
        duration || songInfo?.metadata?.duration || 0
      ),
    [parsedLyrics, currentTime, duration, songInfo?.metadata?.duration]
  );

  // Scroll ONLY inside the lyrics box (never moves the outer page or jumps layout!)
  useEffect(() => {
    const container = lyricsScrollRef.current;
    const el = activeLyricRef.current;
    if (!container || !el || activeLyricIndex < 0) return;
    const targetTop = Math.max(
      0,
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2
    );
    container.scrollTo({ top: targetTop, behavior: "smooth" });
  }, [activeLyricIndex]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onBack?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack]);

  useEffect(() => {
    if (!isPlaying) {
      setBars(Array(BAR_COUNT).fill(12));
      setBassPulse(1);
      return;
    }

    let rafId;
    let phase = 0;

    const tick = () => {
      phase += 0.085;
      const analyser = analyserRef?.current;
      let nextBars;
      let energy = 0;

      if (analyser) {
        const bufferLen = analyser.frequencyBinCount;
        const data = new Uint8Array(bufferLen);
        analyser.getByteFrequencyData(data);

        const step = Math.max(1, Math.floor((bufferLen * 0.65) / BAR_COUNT));
        nextBars = [];
        for (let i = 0; i < BAR_COUNT; i++) {
          const v = data[i * step] || 0;
          const pct = Math.max(12, Math.min(100, Math.round((v / 255) * 100)));
          nextBars.push(pct);
          if (i < 5) energy += v;
        }
        energy = energy / (5 * 255);
      }

      const hasRealSignal = nextBars && nextBars.some((v) => v > 15);
      if (!hasRealSignal) {
        nextBars = Array.from({ length: BAR_COUNT }, (_, i) => {
          const wave =
            Math.sin(phase * 1.4 + i * 0.45) * 0.5 +
            Math.cos(phase * 0.9 - i * 0.3) * 0.5;
          return Math.round(24 + Math.abs(wave) * 68);
        });
        energy = 0.25 + Math.abs(Math.sin(phase * 0.8)) * 0.35;
      }

      setBars(nextBars);
      setBassPulse(1 + energy * 0.14);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, analyserRef]);

  if (!songInfo) {
    return (
      <section className="now-playing-page">
        <div className="empty-library-card" style={{ margin: "24px auto", maxWidth: 480 }}>
          <SonothecaLogo size={46} />
          <h2 style={{ fontSize: "20px", fontWeight: 800 }}>Chưa có bài hát đang phát</h2>
          <button type="button" className="header-upload-btn" onClick={onBack}>
            <BackIcon size={15} />
            <span>Quay lại thư viện</span>
          </button>
        </div>
      </section>
    );
  }

  const title = songInfo.metadata?.title || songInfo.name?.replace(/\.[^/.]+$/, "") || "Không rõ";
  const artistsList = songInfo.metadata?.artists?.length
    ? songInfo.metadata.artists
    : songInfo.metadata?.artist && songInfo.metadata.artist !== "Nghệ sĩ chưa rõ"
    ? [songInfo.metadata.artist]
    : [];
  const albumsList = songInfo.metadata?.albums?.length
    ? songInfo.metadata.albums
    : songInfo.metadata?.album
    ? [songInfo.metadata.album]
    : [];
  const genresList = songInfo.metadata?.genres?.length
    ? songInfo.metadata.genres
    : songInfo.metadata?.genre
    ? [songInfo.metadata.genre]
    : [];

  const releaseType = songInfo.metadata?.releaseType;
  const releaseDateDisplay = formatReleaseDateDisplay(
    songInfo.metadata?.releaseDate || songInfo.metadata?.year || ""
  );
  const picture = songInfo.metadata?.picture;
  const totalDuration = duration || songInfo.metadata?.duration || 0;
  const extMatch = songInfo.name?.match(/\.([^.]+)$/);
  const formatLabel = extMatch ? extMatch[1].toUpperCase() : "AUDIO";

  return (
    <section className="now-playing-page" aria-label="Màn hình Đang phát Sonotheca">
      {/* Top Bar of the Dedicated Screen */}
      <div className="now-playing-page__topbar">
        <button type="button" className="btn-secondary" onClick={onBack}>
          <BackIcon size={15} />
          <span>Quay lại</span>
        </button>

        <span className="now-playing-kicker">
          <span className={`eq-bars ${!isPlaying ? "eq-bars--paused" : ""}`} style={{ height: "12px" }}>
            <span />
            <span />
            <span />
          </span>
          {isPlaying ? "Đang phát trên Sonotheca" : "Đang tạm dừng"}
        </span>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onEditSong?.(songInfo)}
          >
            <EditIcon size={15} />
            <span>Sửa thông tin</span>
          </button>

          <button
            type="button"
            className={`btn-secondary ${isLiked ? "btn-secondary--active" : ""}`}
            onClick={onToggleLike}
          >
            <HeartIcon filled={isLiked} size={15} />
            <span>{isLiked ? "Đã thích" : "Thích"}</span>
          </button>
        </div>
      </div>

      {/* Dedicated 2-Column Studio Stage: Clean Unobstructed Vinyl + Track Info (Left) | Synced Lyrics (Right) */}
      <div className="now-playing-studio">
        <div className="now-playing-studio__vinyl-col">
          {/* Pure, Unobstructed Photorealistic Vinyl Turntable */}
          <div className="turntable-deck turntable-deck--hero">
            <div
              className={`vinyl-glow ${isPlaying ? "vinyl-glow--playing" : ""}`}
              style={{ transform: `scale(${bassPulse.toFixed(3)})` }}
            />

            <div className="vinyl-platter">
              <div
                className={`vinyl-disc vinyl-disc--${vinylStyle} ${
                  isPlaying ? "vinyl-disc--spinning" : ""
                }`}
              >
                <div className="vinyl-runout" />
                <div className="vinyl-disc__label">
                  {picture ? <img src={picture} alt={title} /> : <SonothecaLogo size={54} />}
                </div>
                <div className="vinyl-disc__spindle" />
              </div>
              <div className="vinyl-sheen" />
            </div>

            {showTonearm && (
              <div className="tonearm-assembly" aria-hidden="true">
                <div className="tonearm-base" />
                <svg
                  className={`tonearm-arm ${isPlaying ? "tonearm-arm--engaged" : ""}`}
                  viewBox="0 0 110 185"
                  fill="none"
                >
                  <defs>
                    <linearGradient id="arm-metal" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#f0f0f8" />
                      <stop offset="48%" stopColor="#8d8da4" />
                      <stop offset="100%" stopColor="#3c3c4e" />
                    </linearGradient>
                  </defs>
                  <rect x="92" y="-8" width="14" height="22" rx="4" fill="#2c2c3a" stroke="rgba(255,255,255,0.22)" />
                  <path
                    d="M99 6 C96 58, 92 102, 54 146"
                    stroke="url(#arm-metal)"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />
                  <g transform="translate(46, 148) rotate(36)">
                    <rect
                      x="-7"
                      y="-6"
                      width="15"
                      height="26"
                      rx="3.5"
                      fill="#1c1c28"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="1.2"
                    />
                    <rect x="-3" y="16" width="7" height="5" rx="1.5" fill="var(--accent-bright)" />
                    {isPlaying && (
                      <circle cx="0.5" cy="19" r="6" fill="var(--accent)" fillOpacity="0.45" />
                    )}
                  </g>
                </svg>
              </div>
            )}

            <div className="turntable-led">
              <span className={`turntable-led__dot ${isPlaying ? "turntable-led__dot--on" : ""}`} />
              <span>{isPlaying ? "33⅓ RPM • ACTIVE" : "STANDBY"}</span>
            </div>
          </div>

          {/* Song Metadata, Visualizer & Audio Specs */}
          <div className="now-playing-studio__meta">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              {releaseType && <span className="release-pill">{releaseType}</span>}
              {releaseDateDisplay && (
                <span style={{ fontSize: "12px", color: "var(--text-muted)", fontWeight: 600 }}>
                  Phát hành {releaseDateDisplay}
                </span>
              )}
            </div>

            <h1 className="now-playing-title">{title}</h1>

            <div className="meta-chips-row">
              {artistsList.length > 0 ? (
                artistsList.map((art) => (
                  <button
                    key={art}
                    type="button"
                    className="meta-chip"
                    onClick={() => {
                      onBack?.();
                      onFilterByTag?.(art);
                    }}
                  >
                    {art}
                  </button>
                ))
              ) : (
                <span className="now-playing-artist" style={{ marginTop: 0 }}>
                  Nghệ sĩ chưa rõ
                </span>
              )}
              {albumsList.map((alb) => (
                <button
                  key={`alb-${alb}`}
                  type="button"
                  className="meta-chip"
                  onClick={() => {
                    onBack?.();
                    onFilterByTag?.(alb);
                  }}
                >
                  Album: {alb}
                </button>
              ))}
              {genresList.map((g) => (
                <button
                  key={`g-${g}`}
                  type="button"
                  className="meta-chip"
                  onClick={() => {
                    onBack?.();
                    onFilterByTag?.(g);
                  }}
                >
                  #{g}
                </button>
              ))}
            </div>

            {visualizerStyle !== "off" && (
              <div
                className={`visualizer-stage visualizer-stage--${visualizerStyle}`}
                aria-hidden="true"
              >
                {bars.map((val, idx) => (
                  <span
                    key={idx}
                    className="visualizer-bar"
                    style={
                      visualizerStyle === "dots"
                        ? {
                            transform: `translateY(-${Math.round((val / 100) * 34)}px)`,
                            opacity: isPlaying ? 0.95 : 0.3,
                          }
                        : {
                            height: `${isPlaying ? val : 14}%`,
                            opacity: isPlaying ? 0.92 : 0.28,
                          }
                    }
                  />
                ))}
              </div>
            )}

            <div className="meta-grid">
              <div className="meta-card">
                <div className="meta-card__label">Tiến trình</div>
                <div className="meta-card__value">
                  {formatTime(currentTime)} / {formatTime(totalDuration)}
                </div>
              </div>

              <div className="meta-card">
                <div className="meta-card__label">Định dạng</div>
                <div className="meta-card__value">{formatLabel}</div>
              </div>

              <div className="meta-card">
                <div className="meta-card__label">Dung lượng</div>
                <div className="meta-card__value">{formatSize(songInfo.size)}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Dedicated Clean Running Lyrics Panel (Side-by-side, NEVER overlapping the vinyl!) */}
        <aside className="now-playing-lyrics-panel" aria-label="Lời bài hát">
          <div className="now-playing-lyrics-panel__head">
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <LyricsIcon size={16} />
              <h2>Lời bài hát</h2>
              {parsedLyrics.lines.length > 0 && (
                <span className="release-pill">
                  {parsedLyrics.hasTimestamps ? "Đồng bộ .LRC" : "Văn bản"}
                </span>
              )}
            </div>

            <button
              type="button"
              className="btn-secondary"
              style={{ padding: "5px 11px", fontSize: "12px" }}
              onClick={() => onEditSong?.(songInfo)}
            >
              <EditIcon size={13} />
              <span>{parsedLyrics.lines.length > 0 ? "Sửa lời" : "Thêm lời"}</span>
            </button>
          </div>

          {parsedLyrics.lines.length === 0 ? (
            <div className="now-playing-lyrics-panel__empty">
              <LyricsIcon size={30} />
              <p>Chưa có lời bài hát cho bản nhạc này.</p>
              <span>
                Nhấn "Thêm lời" để dán lời thường hoặc lời .LRC có mốc thời gian để chạy karaoke đồng bộ.
              </span>
              <button
                type="button"
                className="btn-secondary"
                style={{ marginTop: "6px" }}
                onClick={() => onEditSong?.(songInfo)}
              >
                <EditIcon size={14} />
                <span>Thêm lời bài hát</span>
              </button>
            </div>
          ) : (
            <div ref={lyricsScrollRef} className="now-playing-lyrics-panel__scroll hide-scrollbar">
              {parsedLyrics.lines.map((line, idx) => {
                const isCurrent = idx === activeLyricIndex;
                const isPast = activeLyricIndex >= 0 && idx < activeLyricIndex;
                const clickable = line.time !== null;
                return (
                  <button
                    key={idx}
                    type="button"
                    ref={isCurrent ? activeLyricRef : null}
                    disabled={!clickable}
                    onClick={() => clickable && onSeekTo?.(line.time)}
                    className={`studio-lyric-line ${
                      isCurrent
                        ? "studio-lyric-line--active"
                        : isPast
                        ? "studio-lyric-line--past"
                        : ""
                    }`}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
