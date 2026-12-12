import { HeartIcon, LayersIcon, PlaylistIcon, SettingsIcon } from "./Icons";

export default function MobileBottomNav({
  activeTab,
  setActiveTab,
  songCount = 0,
  collectionCount = 0,
  likedCount = 0,
}) {
  const tabs = [
    { key: "playlist", label: "Thư viện", icon: PlaylistIcon, badge: songCount },
    { key: "collections", label: "Bộ sưu tập", icon: LayersIcon, badge: collectionCount },
    { key: "favorites", label: "Yêu thích", icon: HeartIcon, badge: likedCount },
    { key: "settings", label: "Cài đặt", icon: SettingsIcon },
  ];

  return (
    <nav className="mobile-bottom-nav" aria-label="Điều hướng di động">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            className={`mobile-nav-item ${isActive ? "mobile-nav-item--active" : ""}`}
            onClick={() => setActiveTab(tab.key)}
            aria-current={isActive ? "page" : undefined}
          >
            <span className="mobile-nav-item__icon-wrap">
              <Icon size={21} filled={tab.key === "favorites" && isActive} />
              {typeof tab.badge === "number" && tab.badge > 0 && (
                <span className="mobile-nav-item__dot">{tab.badge > 99 ? "99+" : tab.badge}</span>
              )}
            </span>
            <span className="mobile-nav-item__label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
