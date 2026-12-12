import { ClockIcon, DownloadIcon, SmartphoneIcon, SparklesIcon, TrashIcon } from "./Icons";
import {
  BG_EFFECT_OPTIONS,
  DOCK_COVER_STYLE_OPTIONS,
  DOCK_STYLE_OPTIONS,
  SURFACE_PRESETS,
  THEME_PRESETS,
  VINYL_STYLE_OPTIONS,
  VISUALIZER_STYLE_OPTIONS,
} from "../themePresets";

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
const SLEEP_OPTIONS = [0, 15, 30, 45, 60];

function formatBytes(bytes) {
  if (!bytes) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export default function Settings({
  fxSettings,
  updateFx,
  resetFx,
  playbackRate,
  setPlaybackRate,
  sleepRemainingSec = null,
  onSetSleepTimer,
  canInstallPwa = false,
  isStandalonePwa = false,
  onInstallPwa,
  songCount = 0,
  totalBytes = 0,
  onClearPlaylist,
}) {
  const glowPct = Math.round((fxSettings.glowIntensity / 1.4) * 100);
  const activeSleepMin = sleepRemainingSec ? Math.ceil(sleepRemainingSec / 60) : 0;

  return (
    <section className="playlist-page">
      <div className="playlist-toolbar">
        <div className="playlist-heading">
          <h1 className="playlist-heading__title">Cài đặt & Hiệu ứng</h1>
          <p className="playlist-heading__sub">
            Tùy biến bảng màu Pastel Rose, nền sáng/tối, chất liệu kính mờ, đĩa than và tiện ích phát nhạc
          </p>
        </div>

        <button type="button" className="btn-secondary" onClick={resetFx}>
          <SparklesIcon size={15} />
          <span>Khôi phục mặc định</span>
        </button>
      </div>

      <div className="settings-grid">
        {/* 1. Accent Colors (Pastel Rose #F04D7C default) + Custom Picker */}
        <div className="settings-card settings-card--wide">
          <h2 className="settings-card__title">Bảng màu điểm nhấn</h2>
          <p className="settings-card__desc">
            Màu chủ đạo mặc định là Pastel Rose (#F04D7C) — bạn cũng có thể đổi sang các sắc độ khác hoặc pha màu tự do.
          </p>

          <div className="theme-swatches">
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`theme-swatch ${
                  fxSettings.themeId === preset.id ? "theme-swatch--active" : ""
                }`}
                onClick={() => updateFx({ themeId: preset.id })}
              >
                <span
                  className="theme-swatch__dot"
                  style={{
                    background: `linear-gradient(135deg, ${preset.bright}, ${preset.deep})`,
                  }}
                />
                <span>{preset.name}</span>
              </button>
            ))}
          </div>

          <div className="custom-color-row">
            <div>
              <div className="setting-row__title">Màu tùy chỉnh tự do</div>
              <div className="setting-row__sub">
                Nhấn ô màu để tạo sắc độ độc nhất cho toàn bộ Sonotheca ({fxSettings.customColor.toUpperCase()})
              </div>
            </div>
            <input
              type="color"
              className="custom-color-input"
              value={fxSettings.customColor}
              onChange={(e) =>
                updateFx({ themeId: "custom", customColor: e.target.value })
              }
              aria-label="Chọn màu chủ đạo tùy chỉnh"
            />
          </div>
        </div>

        {/* 2. Expanded 11 Surface / Background Styles */}
        <div className="settings-card settings-card--wide">
          <h2 className="settings-card__title">Màu sắc & Phong cách nền ({SURFACE_PRESETS.length} chủ đề)</h2>
          <p className="settings-card__desc">
            Chuyển đổi đa dạng phong cách từ nền tối sâu, phòng thu cổ điển, tông trầm nghệ thuật đến giao diện sáng thanh lịch.
          </p>

          <div className="theme-swatches" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))" }}>
            {SURFACE_PRESETS.map((surface) => (
              <button
                key={surface.id}
                type="button"
                className={`option-tile ${
                  fxSettings.surfaceId === surface.id ? "option-tile--active" : ""
                }`}
                onClick={() => updateFx({ surfaceId: surface.id })}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: "6px",
                        background: surface.swatch,
                        border: "1.5px solid var(--border-strong)",
                        flexShrink: 0,
                      }}
                    />
                    <span className="option-tile__title">{surface.name}</span>
                  </div>
                  <span
                    style={{
                      fontSize: "10px",
                      fontWeight: 700,
                      padding: "1px 6px",
                      borderRadius: "999px",
                      background: "var(--surface-tint-hover)",
                      color: "var(--text-muted)",
                    }}
                  >
                    {surface.mode === "light" ? "Sáng" : "Tối"}
                  </span>
                </div>
                <span className="option-tile__desc">{surface.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 3. Ambient Background FX & Glow Intensity */}
        <div className="settings-card">
          <h2 className="settings-card__title">Hiệu ứng không gian nền</h2>
          <p className="settings-card__desc">
            Điều chỉnh bầu không khí ánh sáng và độ rực phát sáng (Glow).
          </p>

          <div className="option-grid">
            {BG_EFFECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`option-tile ${
                  fxSettings.bgEffect === opt.id ? "option-tile--active" : ""
                }`}
                onClick={() => updateFx({ bgEffect: opt.id })}
              >
                <span className="option-tile__title">{opt.name}</span>
                <span className="option-tile__desc">{opt.desc}</span>
              </button>
            ))}
          </div>

          <div className="setting-row">
            <div style={{ minWidth: "120px" }}>
              <div className="setting-row__title">Độ rực ánh sáng</div>
              <div className="setting-row__sub">{glowPct}% cường độ phát sáng</div>
            </div>
            <div className="range-slider-wrap" style={{ maxWidth: "180px" }}>
              <input
                type="range"
                className="range-slider range-slider--always-thumb"
                min="0"
                max="1.4"
                step="0.05"
                value={fxSettings.glowIntensity}
                onChange={(e) => updateFx({ glowIntensity: Number(e.target.value) })}
                style={{ "--progress": `${glowPct}%` }}
                aria-label="Độ rực ánh sáng"
              />
            </div>
          </div>
        </div>

        {/* 4. Bottom Player Dock Styles */}
        <div className="settings-card">
          <h2 className="settings-card__title">Phong cách thanh công cụ dưới cùng</h2>
          <p className="settings-card__desc">
            Kết hợp cùng hiệu ứng sóng nhạc trực tiếp & tia sáng lướt khi phát nhạc.
          </p>

          <div className="option-grid">
            {DOCK_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`option-tile ${
                  fxSettings.dockStyle === opt.id ? "option-tile--active" : ""
                }`}
                onClick={() => updateFx({ dockStyle: opt.id })}
              >
                <span className="option-tile__title">{opt.name}</span>
                <span className="option-tile__desc">{opt.desc}</span>
              </button>
            ))}
          </div>

          <div className="setting-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <div className="setting-row__title">Hiệu ứng ảnh bìa thanh phát nhạc</div>
            <div className="option-grid">
              {DOCK_COVER_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`option-tile ${
                    fxSettings.dockCoverStyle === opt.id ? "option-tile--active" : ""
                  }`}
                  onClick={() => updateFx({ dockCoverStyle: opt.id })}
                >
                  <span className="option-tile__title">{opt.name}</span>
                  <span className="option-tile__desc">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 5. Vinyl Turntable & Visualizer FX */}
        <div className="settings-card">
          <h2 className="settings-card__title">Đĩa than & Sóng nhạc trực tiếp</h2>
          <p className="settings-card__desc">
            Chọn phiên bản đĩa vinyl và kiểu sóng âm hiển thị trong màn hình Đang phát.
          </p>

          <div className="option-grid">
            {VINYL_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`option-tile ${
                  fxSettings.vinylStyle === opt.id ? "option-tile--active" : ""
                }`}
                onClick={() => updateFx({ vinylStyle: opt.id })}
              >
                <span className="option-tile__title">{opt.name}</span>
                <span className="option-tile__desc">{opt.desc}</span>
              </button>
            ))}
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-row__title">Hiển thị cần đĩa than (Tonearm)</div>
              <div className="setting-row__sub">Cần kim tự động gạt vào đĩa khi phát nhạc</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={fxSettings.showTonearm}
              className={`toggle-switch ${fxSettings.showTonearm ? "toggle-switch--on" : ""}`}
              onClick={() => updateFx({ showTonearm: !fxSettings.showTonearm })}
            >
              <span className="toggle-switch__thumb" />
            </button>
          </div>

          <div className="setting-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <div className="setting-row__title">Kiểu sóng nhạc (Audio Visualizer)</div>
            <div className="option-grid">
              {VISUALIZER_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`option-tile ${
                    fxSettings.visualizerStyle === opt.id ? "option-tile--active" : ""
                  }`}
                  onClick={() => updateFx({ visualizerStyle: opt.id })}
                >
                  <span className="option-tile__title">{opt.name}</span>
                  <span className="option-tile__desc">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 6. Playback Speed, Sleep Timer & Shortcuts */}
        <div className="settings-card">
          <h2 className="settings-card__title">Phát nhạc, Hẹn giờ & Phím tắt</h2>

          <div className="setting-row">
            <div>
              <div className="setting-row__title">Tốc độ phát</div>
              <div className="setting-row__sub">Mặc định 1x</div>
            </div>
            <div className="speed-pills">
              {SPEED_OPTIONS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  className={`speed-pill ${playbackRate === rate ? "speed-pill--active" : ""}`}
                  onClick={() => setPlaybackRate(rate)}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-row__title" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <ClockIcon size={14} />
                <span>Hẹn giờ tắt nhạc</span>
              </div>
              <div className="setting-row__sub">
                {sleepRemainingSec !== null
                  ? `Còn khoảng ${activeSleepMin} phút nữa sẽ tự dừng`
                  : "Tự động tạm dừng phát nhạc khi đi ngủ"}
              </div>
            </div>
            <div className="speed-pills">
              {SLEEP_OPTIONS.map((min) => {
                const active =
                  (min === 0 && sleepRemainingSec === null) ||
                  (min > 0 && sleepRemainingSec !== null && activeSleepMin <= min && activeSleepMin > min - 15);
                return (
                  <button
                    key={min}
                    type="button"
                    className={`speed-pill ${active ? "speed-pill--active" : ""}`}
                    onClick={() => onSetSleepTimer?.(min)}
                  >
                    {min === 0 ? "Tắt" : `${min}p`}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="shortcut-list" style={{ paddingTop: "10px", borderTop: "1px solid var(--border-subtle)" }}>
            <div className="shortcut-item">
              <span>Phát / Tạm dừng</span>
              <span className="kbd">Space</span>
            </div>
            <div className="shortcut-item">
              <span>Tua lùi / tới 5 giây</span>
              <span className="kbd">← / →</span>
            </div>
            <div className="shortcut-item">
              <span>Tắt / Bật âm thanh</span>
              <span className="kbd">M</span>
            </div>
            <div className="shortcut-item">
              <span>Menu nhanh (Xóa 1, Phát tiếp theo...)</span>
              <span className="kbd">Chuột phải</span>
            </div>
            <div className="shortcut-item">
              <span>Chọn nhiều / Chọn dải liên tiếp</span>
              <span className="kbd">Ctrl / Shift + Click</span>
            </div>
          </div>
        </div>

        {/* 7. Mobile App / PWA Installation & Gestures */}
        <div className="settings-card">
          <h2 className="settings-card__title">
            <SmartphoneIcon size={17} />
            <span>Phiên bản Mobile (PWA)</span>
          </h2>
          <p className="settings-card__desc">
            Cài Sonotheca lên màn hình chính iPhone / Android để mở toàn màn hình, nghe nhạc ngoại tuyến mượt như ứng dụng gốc.
          </p>

          <div className="setting-row">
            <div>
              <div className="setting-row__title">
                {isStandalonePwa
                  ? "Đang chạy ở chế độ Ứng dụng độc lập"
                  : canInstallPwa
                  ? "Sẵn sàng cài đặt lên thiết bị"
                  : "Cài đặt qua trình duyệt điện thoại"}
              </div>
              <div className="setting-row__sub">
                {isStandalonePwa
                  ? "Sonotheca đã được cài và hỗ trợ hoạt động offline."
                  : canInstallPwa
                  ? "Nhấn để thêm biểu tượng Sonotheca ra màn hình chính."
                  : "iOS Safari: Chia sẻ → Thêm vào MH chính • Android Chrome: Menu ⋮ → Cài đặt ứng dụng."}
              </div>
            </div>

            {canInstallPwa && !isStandalonePwa && (
              <button type="button" className="header-upload-btn" onClick={onInstallPwa}>
                <DownloadIcon size={15} />
                <span>Cài đặt</span>
              </button>
            )}
          </div>

          <div className="shortcut-list" style={{ paddingTop: "10px", borderTop: "1px solid var(--border-subtle)" }}>
            <div className="shortcut-item">
              <span>Chuyển bài trên Mini-Player</span>
              <span className="kbd">Vuốt trái / phải</span>
            </div>
            <div className="shortcut-item">
              <span>Mở trình phát đĩa than toàn màn hình</span>
              <span className="kbd">Chạm / Vuốt lên</span>
            </div>
            <div className="shortcut-item">
              <span>Mở menu thao tác bài hát</span>
              <span className="kbd">Nhấn giữ / •••</span>
            </div>
          </div>
        </div>

        {/* 8. Local Storage */}
        <div className="settings-card">
          <h2 className="settings-card__title">Bộ nhớ trình duyệt (IndexedDB)</h2>
          <p className="settings-card__desc">
            Tệp nhạc và bộ sưu tập được lưu an toàn cục bộ ngay trên máy bạn.
          </p>

          <div className="setting-row">
            <div>
              <div className="setting-row__title">{songCount} bài hát đã lưu</div>
              <div className="setting-row__sub">Tổng dung lượng: {formatBytes(totalBytes)}</div>
            </div>

            {songCount > 0 && (
              <button type="button" className="btn-ghost-danger" onClick={onClearPlaylist}>
                <TrashIcon size={15} />
                <span>Xóa tất cả</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
