import {
  HeartIcon,
  LayersIcon,
  PlaylistIcon,
  SettingsIcon,
  SonothecaLogo,
  UploadIcon,
} from "./Icons";

export default function Tabs({
  activeTab,
  setActiveTab,
  songCount = 0,
  collectionCount = 0,
  likedCount = 0,
  onTriggerUpload,
}) {
  const tabs = [
    { key: "playlist", label: "Thư viện", icon: PlaylistIcon, badge: songCount },
    { key: "collections", label: "Bộ sưu tập", icon: LayersIcon, badge: collectionCount },
    { key: "favorites", label: "Yêu thích", icon: HeartIcon, badge: likedCount },
    { key: "settings", label: "Cài đặt", icon: SettingsIcon },
  ];

  return (
    <header className="top-header">
      <div className="top-header__inner">
        <div
          className="brand"
          onClick={() => setActiveTab("playlist")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && setActiveTab("playlist")}
          title="Sonotheca — Thư viện âm nhạc"
        >
          <div className="brand__logo">
            <SonothecaLogo size={26} />
          </div>
          <div className="brand__text">
            <span className="brand__name">Sonotheca</span>
            <span className="brand__tag">Hi-Fi Audio</span>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Điều hướng chính">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                className={`nav-tab ${isActive ? "nav-tab--active" : ""}`}
                onClick={() => setActiveTab(tab.key)}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon size={16} filled={tab.key === "favorites" && isActive} />
                <span>{tab.label}</span>
                {typeof tab.badge === "number" && tab.badge > 0 && (
                  <span className="nav-tab__badge">{tab.badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          className="header-upload-btn"
          onClick={onTriggerUpload}
          title="Thêm tệp âm thanh vào thư viện"
        >
          <UploadIcon size={16} />
          <span>Thêm nhạc</span>
        </button>
      </div>
    </header>
  );
}
