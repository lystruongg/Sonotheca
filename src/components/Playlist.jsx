export default function Playlist({
  playlist,
  handlePlaySong,
  handleClearPlaylist,
  currentSongIndex,
}) {
  const pink = "#ea7fc1";

  // Thêm originalIndex để giữ index gốc
  const sortedPlaylist = playlist
    .map((song, index) => ({ ...song, originalIndex: index }))
    .sort((a, b) =>
      a.name.localeCompare(b.name, "vi", { sensitivity: "base" })
    );

  // Gom nhóm theo chữ cái đầu, số (0-9), ký tự đặc biệt (#)
  const groupedPlaylist = sortedPlaylist.reduce((groups, song) => {
    const firstChar = song.name[0].toUpperCase();

    let groupKey;
    if (/[0-9]/.test(firstChar)) {
      groupKey = "0-9";
    } else if (/\p{L}/u.test(firstChar)) {
      // chữ cái Unicode, loại bỏ dấu để gom nhóm
      groupKey = firstChar.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } else {
      groupKey = "#";
    }

    if (!groups[groupKey]) groups[groupKey] = [];
    groups[groupKey].push(song);
    return groups;
  }, {});

  // Sắp xếp nhóm theo: 0-9 → A-Z → # (tiếng Việt chuẩn)
  const sortedGroupKeys = Object.keys(groupedPlaylist).sort((a, b) => {
    if (a === "0-9") return -1;
    if (b === "0-9") return 1;
    if (a === "#") return 1;
    if (b === "#") return -1;
    return a.localeCompare(b, "vi", { sensitivity: "base" });
  });

  return (
    <div
      style={{
        padding: "10px",
        background: "rgba(234, 127, 193, 0.05)",
        border: "1px solid " + pink,
        borderRadius: "6px",
        margin: "10px",
        maxHeight: "calc(100vh - 20px)",
        overflowY: "scroll",
        paddingBottom: "50px",
      }}
      className="hide-scrollbar"
    >

      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "8px",
        }}
      >
        <h2 style={{ color: pink, margin: 0 }}>
          Danh sách bài hát ({playlist.length})
        </h2>
        <button
          onClick={handleClearPlaylist}
          style={{
            background: "#ff4d4d",
            color: "white",
            border: "none",
            padding: "6px 10px",
            borderRadius: "4px",
            cursor: "pointer",
          }}
        >
          Xóa
        </button>
      </div>

      {playlist.length === 0 && <p style={{ color: "#aaa" }}>Chưa có bài nào.</p>}

      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {sortedGroupKeys.map((groupKey) => (
          <div key={groupKey}>
            {/* Header nhóm */}
            <div style={{ padding: "6px 0", fontWeight: "bold", color: pink }}>
              {groupKey}
            </div>

            {/* Danh sách bài hát trong nhóm */}
            <div style={{ display: "flex", flexDirection: "column" }}>
              {groupedPlaylist[groupKey].map((song, index) => {
                const isPlaying = song.originalIndex === currentSongIndex;
                return (
                  <div
                    key={song.id || index}
                    onClick={() => handlePlaySong(song.originalIndex)}
                    style={{
                      cursor: "pointer",
                      padding: "8px",
                      borderBottom: "1px solid #444",
                      color: isPlaying ? pink : "white",
                      fontWeight: isPlaying ? "bold" : "normal",
                      transition: "background 0.2s",
                      background: isPlaying ? pink + "22" : "transparent",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                    onMouseOver={(e) =>
                      !isPlaying && (e.currentTarget.style.background = pink + "33")
                    }
                    onMouseOut={(e) =>
                      !isPlaying && (e.currentTarget.style.background = "transparent")
                    }
                  >
                    <span
                      style={{
                        flex: 1,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {song.name.replace(/\.[^/.]+$/, "")}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
