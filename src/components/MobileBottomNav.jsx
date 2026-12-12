import { ChartBarIcon, HeartIcon, LayersIcon, PlaylistIcon, SettingsIcon } from "./Icons";

export default function MobileBottomNav({
  activeTab,
  setActiveTab,
}) {
  const tabs = [
    { key: "playlist", label: "Thư viện", icon: PlaylistIcon },
    { key: "collections", label: "Bộ sưu tập", icon: LayersIcon },
    { key: "favorites", label: "Yêu thích", icon: HeartIcon },
    { key: "stats", label: "Thống kê", icon: ChartBarIcon },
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
              <Icon size={19} filled={tab.key === "favorites" && isActive} />
            </span>
            <span className="mobile-nav-item__label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
