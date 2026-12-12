import { useMemo, useState } from "react";
import {
  ChartBarIcon,
  CloseIcon,
  FlameIcon,
  HistoryIcon,
  PlayIcon,
  PlaylistIcon,
  SearchIcon,
  SonothecaLogo,
  SparklesIcon,
  TrashIcon,
} from "./Icons";
import {
  computeListeningInsights,
  formatListenDuration,
} from "../utils/listeningStats";

const RANGE_OPTIONS = [
  { id: "today", label: "Hôm nay" },
  { id: "7d", label: "7 ngày" },
  { id: "30d", label: "30 ngày" },
  { id: "all", label: "Tất cả" },
];

export default function StatsView({
  playlist = [],
  playStats,
  artistProfiles = {},
  currentSongIndex,
  isPlaying,
  onPlaySong,
  onPlaySequence,
  onFilterByArtist,
  onRemoveHistoryItem,
  onClearHistory,
  onResetStats,
  onGoToLibrary,
}) {
  const [subView, setSubView] = useState("overview"); // "overview" | "history"
  const [range, setRange] = useState("all"); // "today" | "7d" | "30d" | "all"
  const [historyQuery, setHistoryQuery] = useState("");
  const [hoveredDay, setHoveredDay] = useState(null);

  const insights = useMemo(
    () => computeListeningInsights(playStats, playlist, artistProfiles, range, historyQuery),
    [playStats, playlist, artistProfiles, range, historyQuery]
  );

  const maxDayMetric = useMemo(() => {
    const vals = insights.last7Days.map((d) => (d.sec > 0 ? d.sec : d.plays * 30));
    return Math.max(1, ...vals);
  }, [insights.last7Days]);

  const maxHourVal = useMemo(() => Math.max(1, ...insights.hourBuckets), [insights.hourBuckets]);
  const topTrackMaxPlays = insights.topTracks[0]?.plays || 1;
  const topTrackHero = insights.topTracks[0] || null;
  const playableTopIndices = useMemo(
    () => insights.topTracks.filter((t) => t.originalIndex >= 0).map((t) => t.originalIndex),
    [insights.topTracks]
  );

  const activeDayPreview = hoveredDay || insights.last7Days[insights.last7Days.length - 1];

  return (
    <section className="playlist-page stats-page">
      {/* Header & Controls */}
      <div className="playlist-toolbar stats-toolbar">
        <div className="playlist-heading">
          <h1 className="playlist-heading__title">Thống kê & Lịch sử</h1>
          <p className="playlist-heading__sub">
            Hồ sơ thưởng thức âm nhạc, nhịp nghe theo ngày và nhật ký phát lại của riêng bạn
          </p>
        </div>

        <div className="stats-header-controls">
          <div className="stats-segmented" role="tablist" aria-label="Chế độ xem thống kê">
            <button
              type="button"
              role="tab"
              aria-selected={subView === "overview"}
              className={`stats-seg-btn ${subView === "overview" ? "stats-seg-btn--active" : ""}`}
              onClick={() => setSubView("overview")}
            >
              <ChartBarIcon size={15} />
              <span>Tổng quan</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === "history"}
              className={`stats-seg-btn ${subView === "history" ? "stats-seg-btn--active" : ""}`}
              onClick={() => setSubView("history")}
            >
              <HistoryIcon size={15} />
              <span>Lịch sử nghe</span>
              {insights.totalHistoryCount > 0 && (
                <span className="stats-seg-count">{insights.totalHistoryCount}</span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Time Range Filter Strip */}
      <div className="stats-range-bar">
        <div className="stats-range-pills" role="group" aria-label="Khoảng thời gian">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`stats-range-pill ${range === opt.id ? "stats-range-pill--active" : ""}`}
              onClick={() => setRange(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {insights.hasAnyData && (
          <div className="stats-range-actions">
            {subView === "history" && insights.totalHistoryCount > 0 && (
              <button type="button" className="btn-ghost-danger" onClick={onClearHistory}>
                <TrashIcon size={14} />
                <span>Xóa lịch sử</span>
              </button>
            )}
            {subView === "overview" && (
              <button type="button" className="btn-secondary" onClick={onResetStats}>
                <TrashIcon size={14} />
                <span>Đặt lại thống kê</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Empty State */}
      {!insights.hasAnyData ? (
        <div className="empty-library-card">
          <div className="dropzone__icon" style={{ width: 68, height: 68, borderRadius: 22 }}>
            <ChartBarIcon size={30} />
          </div>
          <h2 style={{ fontSize: "20px", fontWeight: 800 }}>
            Chưa có dữ liệu nghe nhạc
          </h2>
          <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", maxWidth: "430px" }}>
            Hãy phát vài bản nhạc yêu thích trong Sonotheca — hệ thống sẽ tự động vẽ chân dung gu nhạc, biểu đồ 7 ngày, chuỗi ngày nghe và lưu lịch sử phát chi tiết cho bạn.
          </p>
          <button type="button" className="header-upload-btn" onClick={onGoToLibrary}>
            <PlaylistIcon size={16} />
            <span>Mở thư viện nhạc</span>
          </button>
        </div>
      ) : subView === "overview" ? (
        <div className="stats-overview-flow">
          {/* 1. Editorial Persona, Streak & #1 Spotlight Hero */}
          <div className="stats-hero">
            <div className="stats-hero__main">
              <div className="stats-hero__eyebrow">
                <SparklesIcon size={13} />
                <span>CHÂN DUNG NGƯỜI NGHE</span>
                <span className="stats-style-pill">{insights.persona.styleTag}</span>
              </div>

              <h2 className="stats-hero__persona">{insights.persona.title}</h2>
              <p className="stats-hero__desc">{insights.persona.subtitle}</p>

              <div className="stats-hero__metrics">
                <div className="stats-inline-metric">
                  <span className="stats-inline-metric__val">
                    {formatListenDuration(insights.totalListenSec)}
                  </span>
                  <span className="stats-inline-metric__lbl">Thời gian đắm chìm</span>
                </div>
                <span className="stats-inline-sep" aria-hidden="true" />
                <div className="stats-inline-metric">
                  <span className="stats-inline-metric__val">{insights.totalPlays}</span>
                  <span className="stats-inline-metric__lbl">Lượt phát</span>
                </div>
                <span className="stats-inline-sep" aria-hidden="true" />
                <div className="stats-inline-metric">
                  <span className="stats-inline-metric__val">{insights.uniqueTracksCount}</span>
                  <span className="stats-inline-metric__lbl">Bài hát đã nghe</span>
                </div>
                <span className="stats-inline-sep" aria-hidden="true" />
                <div className="stats-inline-metric">
                  <span className="stats-inline-metric__val">{insights.uniqueArtistsCount}</span>
                  <span className="stats-inline-metric__lbl">Ca sĩ đồng hành</span>
                </div>
              </div>
            </div>

            <div className="stats-hero__side">
              {/* Streak Medallion */}
              <div className="stats-streak-card">
                <div className="stats-streak-icon">
                  <FlameIcon size={22} />
                </div>
                <div className="stats-streak-text">
                  <div className="stats-streak-value">
                    {insights.streak.current} ngày liên tiếp
                  </div>
                  <div className="stats-streak-sub">
                    Kỷ lục dài nhất: {insights.streak.longest} ngày
                    {insights.streak.activeToday ? " • Đã nghe hôm nay" : ""}
                  </div>
                </div>
              </div>

              {/* #1 Track Spotlight */}
              {topTrackHero && (
                <button
                  type="button"
                  className="stats-spotlight-track"
                  disabled={topTrackHero.originalIndex < 0}
                  onClick={() =>
                    topTrackHero.originalIndex >= 0 && onPlaySong(topTrackHero.originalIndex)
                  }
                >
                  <div className="stats-spotlight-track__art">
                    {topTrackHero.picture ? (
                      <img src={topTrackHero.picture} alt={topTrackHero.title} />
                    ) : (
                      <SonothecaLogo size={24} />
                    )}
                    <span className="stats-rank-crown">#1</span>
                  </div>
                  <div className="stats-spotlight-track__meta">
                    <span className="stats-spotlight-track__eyebrow">
                      BÀI TỦ SỐ 1 • {topTrackHero.plays} LƯỢT
                    </span>
                    <span className="stats-spotlight-track__title">{topTrackHero.title}</span>
                    <span className="stats-spotlight-track__artist">{topTrackHero.artist}</span>
                  </div>
                  {topTrackHero.originalIndex >= 0 && (
                    <span className="stats-spotlight-track__play">
                      <PlayIcon size={14} />
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* 2. Activity 7-Day Chart & Daily Rhythm 24h */}
          <div className="stats-charts-grid">
            <div className="stats-card">
              <div className="stats-card__head">
                <div>
                  <h3 className="stats-card__title">Nhịp nghe 7 ngày gần nhất</h3>
                  <p className="stats-card__sub">
                    {activeDayPreview
                      ? `${activeDayPreview.label} (${activeDayPreview.shortDate}): ${formatListenDuration(
                          activeDayPreview.sec
                        )} • ${activeDayPreview.plays} lượt`
                      : "Di chuột qua từng cột để xem chi tiết"}
                  </p>
                </div>
              </div>

              <div className="stats-week-chart" role="img" aria-label="Biểu đồ nghe nhạc 7 ngày">
                {insights.last7Days.map((day) => {
                  const metric = day.sec > 0 ? day.sec : day.plays * 30;
                  const pct = metric > 0 ? Math.max(12, Math.round((metric / maxDayMetric) * 100)) : 5;
                  const isFocused = hoveredDay?.key === day.key;
                  return (
                    <div
                      key={day.key}
                      className={`stats-week-col ${day.isToday ? "stats-week-col--today" : ""} ${
                        isFocused ? "stats-week-col--active" : ""
                      }`}
                      onMouseEnter={() => setHoveredDay(day)}
                      onMouseLeave={() => setHoveredDay(null)}
                    >
                      <span className="stats-week-val">
                        {day.sec >= 60
                          ? `${Math.round(day.sec / 60)}p`
                          : day.plays > 0
                          ? `${day.plays}`
                          : ""}
                      </span>
                      <div className="stats-week-track">
                        <div
                          className={`stats-week-bar ${metric === 0 ? "stats-week-bar--empty" : ""}`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="stats-week-label">{day.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="stats-card">
              <div className="stats-card__head">
                <div>
                  <h3 className="stats-card__title">Khung giờ bạn hay nghe</h3>
                  <p className="stats-card__sub">
                    Cao điểm: <strong>{insights.persona.peakLabel}</strong>
                  </p>
                </div>
              </div>

              <div className="stats-periods-list">
                {insights.dayPeriods.map((period) => (
                  <div key={period.id} className="stats-period-row">
                    <div className="stats-period-meta">
                      <span className="stats-period-name">{period.label}</span>
                      <span className="stats-period-time">{period.sub}</span>
                    </div>
                    <div className="stats-period-bar-wrap">
                      <div
                        className="stats-period-bar-fill"
                        style={{ width: `${Math.max(period.pct > 0 ? 6 : 0, period.pct)}%` }}
                      />
                    </div>
                    <span className="stats-period-pct">{period.pct}%</span>
                  </div>
                ))}
              </div>

              {/* Subtle 24-hour acoustic pulse strip */}
              <div className="stats-hour-strip" title="Phân bố theo 24 giờ trong ngày (0h → 23h)">
                {insights.hourBuckets.map((val, hour) => {
                  const hPct = val > 0 ? Math.max(18, Math.round((val / maxHourVal) * 100)) : 8;
                  return (
                    <div
                      key={hour}
                      className={`stats-hour-bar ${val > 0 ? "stats-hour-bar--lit" : ""}`}
                      style={{ height: `${hPct}%` }}
                      title={`${String(hour).padStart(2, "0")}:00 — ${val} lượt phát`}
                    />
                  );
                })}
              </div>
              <div className="stats-hour-axis">
                <span>00h</span>
                <span>06h</span>
                <span>12h</span>
                <span>18h</span>
                <span>23h</span>
              </div>
            </div>
          </div>

          {/* 3. Top Tracks Chart */}
          {insights.topTracks.length > 0 && (
            <div className="stats-card">
              <div className="stats-card__head">
                <div>
                  <h3 className="stats-card__title">Bảng xếp hạng bài hát của bạn</h3>
                  <p className="stats-card__sub">
                    {insights.topTracks.length} bản thu được bật nhiều nhất trong khoảng thời gian đã chọn
                  </p>
                </div>

                {playableTopIndices.length > 0 && (
                  <button
                    type="button"
                    className="header-upload-btn"
                    onClick={() => onPlaySequence?.(playableTopIndices)}
                  >
                    <PlayIcon size={14} />
                    <span>Phát Top này</span>
                  </button>
                )}
              </div>

              <div className="stats-rank-list">
                {insights.topTracks.map((track, idx) => {
                  const isActive = track.originalIndex >= 0 && track.originalIndex === currentSongIndex;
                  const ratioPct = Math.max(8, Math.round((track.plays / topTrackMaxPlays) * 100));
                  return (
                    <div
                      key={track.songId}
                      className={`stats-rank-row ${isActive ? "stats-rank-row--active" : ""} ${
                        track.originalIndex < 0 ? "stats-rank-row--disabled" : ""
                      }`}
                      onClick={() => track.originalIndex >= 0 && onPlaySong(track.originalIndex)}
                      role="button"
                      tabIndex={track.originalIndex >= 0 ? 0 : -1}
                      onKeyDown={(e) =>
                        e.key === "Enter" &&
                        track.originalIndex >= 0 &&
                        onPlaySong(track.originalIndex)
                      }
                    >
                      <span className={`stats-rank-num ${idx < 3 ? "stats-rank-num--top" : ""}`}>
                        {idx + 1}
                      </span>

                      <div className="stats-rank-art">
                        {track.picture ? (
                          <img src={track.picture} alt={track.title} />
                        ) : (
                          <SonothecaLogo size={20} />
                        )}
                        {isActive && (
                          <div className="track-row__play-overlay" style={{ opacity: 1 }}>
                            <span
                              className={`eq-bars ${!isPlaying ? "eq-bars--paused" : ""}`}
                              aria-hidden="true"
                            >
                              <span />
                              <span />
                              <span />
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="stats-rank-info">
                        <div className="stats-rank-title">{track.title}</div>
                        <div className="stats-rank-artist">
                          {track.artist}
                          {track.album ? ` • ${track.album}` : ""}
                        </div>
                        <div className="stats-rank-bar">
                          <div className="stats-rank-bar__fill" style={{ width: `${ratioPct}%` }} />
                        </div>
                      </div>

                      <div className="stats-rank-metrics">
                        <span className="stats-rank-plays">{track.plays} lượt</span>
                        {track.listenSec > 0 && (
                          <span className="stats-rank-dur">
                            {formatListenDuration(track.listenSec)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Top Artists & Genre Mix */}
          {(insights.topArtists.length > 0 || insights.topGenres.length > 0) && (
            <div className="stats-charts-grid">
              {insights.topArtists.length > 0 && (
                <div className="stats-card">
                  <div className="stats-card__head">
                    <div>
                      <h3 className="stats-card__title">Nghệ sĩ nghe nhiều nhất</h3>
                      <p className="stats-card__sub">Chạm để lọc nhanh bài hát của nghệ sĩ</p>
                    </div>
                  </div>

                  <div className="stats-artists-grid">
                    {insights.topArtists.map((artist, idx) => (
                      <button
                        key={artist.key}
                        type="button"
                        className="stats-artist-tile"
                        onClick={() => onFilterByArtist?.(artist.name)}
                      >
                        <div className="stats-artist-avatar">
                          {artist.avatar ? (
                            <img src={artist.avatar} alt={artist.name} />
                          ) : (
                            <span>{(artist.name || "?")[0].toUpperCase()}</span>
                          )}
                          <span className="stats-artist-rank">{idx + 1}</span>
                        </div>
                        <div className="stats-artist-name">{artist.name}</div>
                        <div className="stats-artist-sub">
                          {artist.plays} lượt • {artist.songCount} bài
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {insights.topGenres.length > 0 && (
                <div className="stats-card">
                  <div className="stats-card__head">
                    <div>
                      <h3 className="stats-card__title">Sắc màu thể loại (Gu nhạc)</h3>
                      <p className="stats-card__sub">
                        Phân bổ thể loại theo lượt nghe của bạn
                      </p>
                    </div>
                  </div>

                  <div className="stats-genres-list">
                    {insights.topGenres.map((genre) => (
                      <div key={genre.name} className="stats-genre-row">
                        <div className="stats-genre-top">
                          <span className="stats-genre-name">{genre.name}</span>
                          <span className="stats-genre-meta">
                            {genre.pct}% • {genre.plays} lượt
                          </span>
                        </div>
                        <div className="stats-period-bar-wrap">
                          <div
                            className="stats-period-bar-fill"
                            style={{ width: `${Math.max(6, genre.pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* HISTORY TIMELINE VIEW */
        <div className="stats-history-wrap">
          <div className="stats-history-toolbar">
            <div className="search-box" style={{ maxWidth: "360px", flex: 1 }}>
              <span className="search-box__icon">
                <SearchIcon size={15} />
              </span>
              <input
                type="text"
                className="search-box__input"
                placeholder="Tìm bài hát, ca sĩ, album trong lịch sử..."
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
              />
              {historyQuery && (
                <button
                  type="button"
                  className="search-box__clear"
                  onClick={() => setHistoryQuery("")}
                  aria-label="Xóa tìm kiếm"
                >
                  <CloseIcon size={12} />
                </button>
              )}
            </div>

            <span className="stats-history-summary">
              {insights.historyGroups.reduce((s, g) => s + g.items.length, 0)} lần phát
            </span>
          </div>

          {insights.historyGroups.length === 0 ? (
            <div className="empty-library-card" style={{ padding: "44px 20px" }}>
              <div className="dropzone__icon" style={{ width: 56, height: 56, borderRadius: 18 }}>
                <HistoryIcon size={24} />
              </div>
              <h3 style={{ fontSize: "17px", fontWeight: 800 }}>
                {historyQuery
                  ? "Không tìm thấy bản ghi khớp từ khóa"
                  : "Chưa có lịch sử trong khoảng thời gian này"}
              </h3>
              <p style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                Mỗi lần bạn bật nhạc, Sonotheca sẽ ghi lại thời điểm phát và thời lượng nghe tại đây.
              </p>
            </div>
          ) : (
            <div className="stats-history-days">
              {insights.historyGroups.map((group) => (
                <div key={group.dateKey} className="stats-history-day">
                  <div className="stats-history-day__head">
                    <span className="stats-history-day__label">{group.label}</span>
                    <span className="stats-history-day__line" />
                    <span className="stats-history-day__count">{group.items.length} lượt</span>
                  </div>

                  <div className="playlist-card stats-history-list">
                    {group.items.map((item) => {
                      const isActive =
                        item.available && item.originalIndex === currentSongIndex;
                      return (
                        <div
                          key={item.id}
                          className={`stats-history-row ${
                            isActive ? "stats-history-row--active" : ""
                          } ${!item.available ? "stats-history-row--removed" : ""}`}
                          onClick={() => item.available && onPlaySong(item.originalIndex)}
                          role="button"
                          tabIndex={item.available ? 0 : -1}
                          onKeyDown={(e) =>
                            e.key === "Enter" && item.available && onPlaySong(item.originalIndex)
                          }
                        >
                          <span className="stats-history-time">{item.timeLabel}</span>

                          <div className="stats-rank-art">
                            {item.picture ? (
                              <img src={item.picture} alt={item.title} />
                            ) : (
                              <SonothecaLogo size={19} />
                            )}
                          </div>

                          <div className="stats-history-meta">
                            <div className="stats-rank-title">{item.title}</div>
                            <div className="stats-rank-artist">
                              {item.artist}
                              {item.album ? ` • ${item.album}` : ""}
                              {!item.available ? " • (Đã gỡ khỏi thư viện)" : ""}
                            </div>
                          </div>

                          <div className="stats-history-right">
                            {item.durationSec > 0 && (
                              <span className="stats-history-dur">
                                Nghe {formatListenDuration(item.durationSec)}
                              </span>
                            )}
                            <button
                              type="button"
                              className="icon-btn icon-btn--xs stats-history-del"
                              title="Gỡ khỏi lịch sử"
                              aria-label="Gỡ khỏi lịch sử"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveHistoryItem?.(item.id);
                              }}
                            >
                              <CloseIcon size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
