import { useState, useRef, useMemo, useEffect } from "react";
import {
  ChevronDownIcon,
  CloseIcon,
  EditIcon,
  EqIcon,
  HeartIcon,
  LyricsIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  ShuffleIcon,
  SonothecaLogo,
} from "./Icons";
import { EQ_BANDS, EQ_PRESETS } from "../themePresets";
import { formatMultiValues } from "../utils/id3";
import { getActiveLyricIndex, parseLyrics } from "../utils/lyrics";

function formatTime(time) {
  if (!Number.isFinite(time) || time < 0) return "0:00";
  const m = Math.floor(time / 60);
  const s = Math.floor(time % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}

/**
 * Pure, single-focus Mobile Now Playing Sheet (NO 3-tab clutter!).
 * - Running lyrics live directly on the Vinyl Turntable stage.
 * - Up-Next Queue & 5-Band EQ open smoothly as sleek bottom drawers from the bottom utility strip.
 */
export default function MobilePlayerSheet({
  open,
  onClose,
  currentSong,
  nextUpTitle = "",
  isPlaying,
  currentTime = 0,
  duration = 0,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  shuffle,
  onToggleShuffle,
  repeatMode,
  onCycleRepeat,
  isLiked,
  onToggleLike,
  onEditCurrentSong,
  vinylStyle = "classic",
  showTonearm = true,
  eqGains = [0, 0, 0, 0, 0],
  onChangeEqGains,
  upNextSongs = [],
  onPlayQueuedSong,
  onRemoveFromQueue,
  onClearQueue,
}) {
  const [lyricsOnVinyl, setLyricsOnVinyl] = useState(false);
  const [drawer, setDrawer] = useState(null); // null | "queue" | "eq"
  const [dragY, setDragY] = useState(0);
  const touchStartYRef = useRef(null);
  const lyricsScrollRef = useRef(null);
  const activeLyricRef = useRef(null);

  const parsedLyrics = useMemo(
    () => parseLyrics(currentSong?.metadata?.lyrics || ""),
    [currentSong?.metadata?.lyrics]
  );

  const activeLyricIdx = useMemo(
    () => getActiveLyricIndex(parsedLyrics, currentTime, duration),
    [parsedLyrics, currentTime, duration]
  );
  const activeLyricLine =
    activeLyricIdx >= 0 ? parsedLyrics.lines[activeLyricIdx]?.text : "";

  useEffect(() => {
    const container = lyricsScrollRef.current;
    const el = activeLyricRef.current;
    if (!open || !lyricsOnVinyl || !container || !el || activeLyricIdx < 0) return;
    const targetTop = Math.max(
      0,
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2
    );
    container.scrollTo({ top: targetTop, behavior: "smooth" });
  }, [open, lyricsOnVinyl, activeLyricIdx]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open || !currentSong) return null;

  const songTitle = currentSong.metadata?.title || currentSong.name.replace(/\.[^/.]+$/, "");
  const songArtist = formatMultiValues(
    currentSong.metadata?.artists || currentSong.metadata?.artist,
    "Nghệ sĩ chưa rõ"
  );
  const songAlbum = formatMultiValues(currentSong.metadata?.albums || currentSong.metadata?.album);
  const songPicture = currentSong.metadata?.picture || null;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleTouchStart = (e) => {
    touchStartYRef.current = e.touches[0].clientY;
  };
  const handleTouchMove = (e) => {
    if (touchStartYRef.current === null) return;
    const delta = e.touches[0].clientY - touchStartYRef.current;
    if (delta > 0) setDragY(delta);
  };
  const handleTouchEnd = () => {
    if (dragY > 95) onClose();
    setDragY(0);
    touchStartYRef.current = null;
  };

  return (
    <div
      className="mobile-sheet-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Trình phát toàn màn hình Sonotheca"
      style={{
        transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
        transition: dragY > 0 ? "none" : undefined,
      }}
    >
      {songPicture && (
        <div
          className="mobile-sheet-bg-art"
          style={{ backgroundImage: `url(${songPicture})` }}
          aria-hidden="true"
        />
      )}
      <div className="mobile-sheet-bg-scrim" aria-hidden="true" />

      {/* Clean Single-Focus Header (No 3-Tab Clutter!) */}
      <div
        className="mobile-sheet-header"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div className="mobile-sheet-handle" />
        <div className="mobile-sheet-topbar">
          <button
            type="button"
            className="dock-icon-btn"
            onClick={onClose}
            aria-label="Thu gọn trình phát"
          >
            <ChevronDownIcon size={22} />
          </button>

          <div style={{ textAlign: "center", minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: "10.5px", fontWeight: 800, letterSpacing: "0.12em", color: "var(--accent-text)", textTransform: "uppercase" }}>
              Đang phát
            </div>
            {songAlbum && (
              <div style={{ fontSize: "12px", color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {songAlbum}
              </div>
            )}
          </div>

          <button
            type="button"
            className="dock-icon-btn"
            onClick={() => onEditCurrentSong?.(currentSong)}
            title="Sửa thông tin bài hát"
            aria-label="Sửa thông tin bài hát"
          >
            <EditIcon size={18} />
          </button>
        </div>
      </div>

      {/* Single Center Stage: Clean Vinyl Turntable OR Dedicated Lyrics View (Never overlapping the disc!) */}
      <div className="mobile-sheet-body">
        {!lyricsOnVinyl ? (
          <div className="mobile-sheet-vinyl-wrap" style={{ flexDirection: "column", gap: "14px" }}>
            <div className="turntable-deck mobile-turntable">
              <div className={`vinyl-glow ${isPlaying ? "vinyl-glow--playing" : ""}`} />
              <div className="vinyl-platter">
                <div
                  className={`vinyl-disc vinyl-disc--${vinylStyle} ${
                    isPlaying ? "vinyl-disc--spinning" : ""
                  }`}
                >
                  <div className="vinyl-runout" />
                  <div className="vinyl-disc__label">
                    {songPicture ? <img src={songPicture} alt={songTitle} /> : <SonothecaLogo size={46} />}
                  </div>
                  <div className="vinyl-disc__spindle" />
                </div>
                <div className="vinyl-sheen" />
              </div>

              {showTonearm && (
                <div className="tonearm-assembly" style={{ transform: "scale(0.82)", transformOrigin: "top right" }} aria-hidden="true">
                  <div className="tonearm-base" />
                  <svg
                    className={`tonearm-arm ${isPlaying ? "tonearm-arm--engaged" : ""}`}
                    viewBox="0 0 110 185"
                    fill="none"
                  >
                    <path d="M99 6 C96 58, 92 102, 54 146" stroke="#c8c8da" strokeWidth="5.5" strokeLinecap="round" />
                    <g transform="translate(46, 148) rotate(36)">
                      <rect x="-7" y="-6" width="15" height="26" rx="3.5" fill="#1c1c28" stroke="rgba(255,255,255,0.3)" />
                      <rect x="-3" y="16" width="7" height="5" rx="1.5" fill="var(--accent-bright)" />
                    </g>
                  </svg>
                </div>
              )}

              <div className="turntable-led">
                <span className={`turntable-led__dot ${isPlaying ? "turntable-led__dot--on" : ""}`} />
                <span>{isPlaying ? "33⅓ RPM • ACTIVE" : "STANDBY"}</span>
              </div>
            </div>

            {activeLyricLine && (
              <button
                type="button"
                className="mobile-lyric-ticker"
                onClick={() => setLyricsOnVinyl(true)}
                title="Nhấn để xem toàn bộ lời bài hát"
              >
                <LyricsIcon size={13} />
                <span>{activeLyricLine}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mobile-sheet-lyrics-card">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
              <span style={{ fontSize: "12px", fontWeight: 800, color: "var(--accent-text)", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                Lời bài hát
              </span>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: "4px 10px", fontSize: "11.5px" }}
                onClick={() => setLyricsOnVinyl(false)}
              >
                Về đĩa than
              </button>
            </div>
            {parsedLyrics.lines.length === 0 ? (
              <div className="vinyl-lyrics-empty">
                <LyricsIcon size={24} />
                <p>Chưa có lời bài hát</p>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "6px 12px", fontSize: "12px" }}
                  onClick={() => onEditCurrentSong?.(currentSong)}
                >
                  + Thêm lời
                </button>
              </div>
            ) : (
              <div ref={lyricsScrollRef} className="now-playing-lyrics-panel__scroll hide-scrollbar">
                {parsedLyrics.lines.map((line, idx) => {
                  const isCurrent = idx === activeLyricIdx;
                  const isPast = activeLyricIdx >= 0 && idx < activeLyricIdx;
                  const clickable = line.time !== null;
                  return (
                    <button
                      key={idx}
                      type="button"
                      ref={isCurrent ? activeLyricRef : null}
                      disabled={!clickable}
                      onClick={() => clickable && onSeek?.(line.time)}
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
          </div>
        )}
      </div>

      {/* Bottom Ergonomic Transport Console + Clever Queue Peek Bar */}
      <div className="mobile-sheet-footer">
        <div className="mobile-sheet-meta">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="mobile-sheet-title">{songTitle}</div>
            <div className="mobile-sheet-artist">{songArtist}</div>
          </div>
          <button
            type="button"
            className={`dock-like-btn ${isLiked ? "dock-like-btn--active" : ""}`}
            style={{ width: 42, height: 42 }}
            onClick={onToggleLike}
            aria-label={isLiked ? "Bỏ yêu thích" : "Yêu thích"}
          >
            <HeartIcon filled={isLiked} size={22} />
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div className="range-slider-wrap" style={{ height: 24 }}>
            <input
              type="range"
              className="range-slider range-slider--always-thumb"
              min="0"
              max={duration || 0}
              step="0.1"
              value={currentTime}
              onChange={(e) => onSeek?.(Number(e.target.value))}
              style={{ "--progress": `${progressPct}%` }}
              aria-label="Thanh tua bài hát"
            />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "var(--text-secondary)", fontVariantNumeric: "tabular-nums" }}>
            <span>{formatTime(currentTime)}</span>
            <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
          </div>
        </div>

        <div className="mobile-sheet-controls">
          <button
            type="button"
            className={`dock-icon-btn ${shuffle ? "dock-icon-btn--active" : ""}`}
            style={{ width: 44, height: 44 }}
            onClick={onToggleShuffle}
            aria-label="Phát ngẫu nhiên"
          >
            <ShuffleIcon size={20} />
          </button>

          <button
            type="button"
            className="dock-icon-btn dock-skip-btn"
            style={{ width: 48, height: 48 }}
            onClick={onPrev}
            aria-label="Bài trước"
          >
            <PrevIcon size={26} />
          </button>

          <div className="dock-play-wrap">
            <span className="dock-play-halo" aria-hidden="true" />
            <button
              type="button"
              className="dock-play-btn"
              style={{ width: 64, height: 64 }}
              onClick={onTogglePlay}
              aria-label={isPlaying ? "Tạm dừng" : "Phát nhạc"}
            >
              {isPlaying ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
            </button>
          </div>

          <button
            type="button"
            className="dock-icon-btn dock-skip-btn"
            style={{ width: 48, height: 48 }}
            onClick={onNext}
            aria-label="Bài tiếp theo"
          >
            <NextIcon size={26} />
          </button>

          <button
            type="button"
            className={`dock-icon-btn ${repeatMode !== "off" ? "dock-icon-btn--active" : ""}`}
            style={{ width: 44, height: 44 }}
            onClick={onCycleRepeat}
            aria-label="Lặp lại"
          >
            <RepeatIcon size={20} one={repeatMode === "one"} />
          </button>
        </div>

        {/* Clever Bottom Utility Bar: Lyrics Toggle + Up-Next Peek Pill + EQ */}
        <div className="mobile-sheet-utility-bar">
          <button
            type="button"
            className={`dock-icon-btn ${lyricsOnVinyl ? "dock-icon-btn--active" : ""}`}
            onClick={() => setLyricsOnVinyl((v) => !v)}
            title="Chạy lời trên đĩa than"
            aria-label="Bật tắt lời bài hát"
          >
            <LyricsIcon size={19} />
          </button>

          <button
            type="button"
            className="upnext-peek-pill"
            onClick={() => setDrawer("queue")}
          >
            <QueueIcon size={14} />
            <span className="upnext-peek-pill__text">
              {upNextSongs.length > 0
                ? `Hàng chờ (${upNextSongs.length}): ${
                    upNextSongs[0].metadata?.title || upNextSongs[0].name
                  }`
                : nextUpTitle
                ? `Tiếp theo: ${nextUpTitle}`
                : "Danh sách phát tiếp theo"}
            </span>
          </button>

          <button
            type="button"
            className={`dock-icon-btn ${drawer === "eq" ? "dock-icon-btn--active" : ""}`}
            onClick={() => setDrawer("eq")}
            title="Bộ chỉnh âm EQ"
            aria-label="Mở Equalizer"
          >
            <EqIcon size={18} />
          </button>
        </div>
      </div>

      {/* Clever Slide-Up Sub-Sheet for Queue or EQ */}
      {drawer && (
        <div className="action-sheet-backdrop" onClick={() => setDrawer(null)}>
          <div className="action-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-sheet-handle" style={{ marginBottom: "10px" }} />

            {drawer === "queue" && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                  <span style={{ fontWeight: 800, fontSize: "15.5px" }}>
                    Hàng chờ phát tiếp ({upNextSongs.length})
                  </span>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    {upNextSongs.length > 0 && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "5px 10px", fontSize: "12px" }}
                        onClick={onClearQueue}
                      >
                        Xóa hết
                      </button>
                    )}
                    <button type="button" className="dock-icon-btn" onClick={() => setDrawer(null)}>
                      <CloseIcon size={16} />
                    </button>
                  </div>
                </div>

                {upNextSongs.length === 0 ? (
                  <div className="combo-empty" style={{ padding: "26px 10px" }}>
                    {nextUpTitle
                      ? `Bài tự động tiếp theo: "${nextUpTitle}". Nhấn ••• trên bài bất kỳ để chèn vào hàng chờ ưu tiên.`
                      : "Hàng chờ đang trống."}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {upNextSongs.map((song, idx) => (
                      <div key={`${song.id}-${idx}`} className="queue-item" style={{ background: "var(--surface-tint)" }}>
                        <button
                          type="button"
                          style={{ flex: 1, minWidth: 0, textAlign: "left" }}
                          onClick={() => {
                            onPlayQueuedSong?.(idx);
                            setDrawer(null);
                          }}
                        >
                          <div style={{ fontSize: "14px", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {song.metadata?.title || song.name.replace(/\.[^/.]+$/, "")}
                          </div>
                          <div style={{ fontSize: "12px", color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {formatMultiValues(song.metadata?.artists || song.metadata?.artist, "Nghệ sĩ chưa rõ")}
                          </div>
                        </button>
                        <button type="button" className="dock-icon-btn" onClick={() => onRemoveFromQueue?.(idx)}>
                          <CloseIcon size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {drawer === "eq" && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                  <span style={{ fontWeight: 800, fontSize: "15.5px" }}>Equalizer 5 băng tần</span>
                  <button type="button" className="dock-icon-btn" onClick={() => setDrawer(null)}>
                    <CloseIcon size={16} />
                  </button>
                </div>
                <div className="eq-presets-row" style={{ marginBottom: "12px" }}>
                  {EQ_PRESETS.map((preset) => {
                    const matched = preset.gains.every((g, i) => Math.abs(g - eqGains[i]) < 0.2);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`speed-pill ${matched ? "speed-pill--active" : ""}`}
                        onClick={() => onChangeEqGains?.([...preset.gains])}
                      >
                        {preset.name}
                      </button>
                    );
                  })}
                </div>
                <div className="eq-sliders-grid">
                  {EQ_BANDS.map((band, idx) => {
                    const val = eqGains[idx] || 0;
                    const pct = ((val + 12) / 24) * 100;
                    return (
                      <div key={band.freq} className="eq-band">
                        <span className="eq-band__db">{val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)}</span>
                        <div className="eq-band__track">
                          <input
                            type="range"
                            className="eq-vertical-slider"
                            min="-12"
                            max="12"
                            step="0.5"
                            value={val}
                            onChange={(e) => {
                              const next = [...eqGains];
                              next[idx] = Number(e.target.value);
                              onChangeEqGains?.(next);
                            }}
                            style={{ "--progress": `${pct}%` }}
                          />
                        </div>
                        <span className="eq-band__freq">{band.label}</span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
