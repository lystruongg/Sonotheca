export default function Tabs({ activeTab, setActiveTab }) {
  const tabs = [
    { key: "playlist", label: "Playlist" },
    { key: "info", label: "Thông tin bài hát" },
    { key: "settings", label: "Cài đặt" }
  ];

  return (
    <div style={{
      display: "flex",
      background: "#222",
      padding: "5px"
    }}>
      {tabs.map(tab => (
        <button
          key={tab.key}
          style={{
            flex: 1, // Chia đều nút
            background: activeTab === tab.key ? "#444" : "transparent",
            border: "none",
            color: "white",
            padding: "10px 0",
            borderRadius: "4px",
            cursor: "pointer",
            fontSize: "14px",
            whiteSpace: "nowrap" // Không xuống dòng chữ
          }}
          onClick={() => setActiveTab(tab.key)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
