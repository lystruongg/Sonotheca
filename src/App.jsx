import { useState, useEffect } from "react";
import { openDB } from "idb";
import Tabs from "./components/Tabs";
import Playlist from "./components/Playlist";
import FooterPlayer from "./components/FooterPlayer";

export default function App() {
  const [activeTab, setActiveTab] = useState("playlist");
  const [playlist, setPlaylist] = useState([]);
  const [currentSongIndex, setCurrentSongIndex] = useState(null);

  // Khởi tạo DB và load playlist khi mở app
  useEffect(() => {
    (async () => {
      const db = await openDB("MusicDB", 1, {
        upgrade(db) {
          if (!db.objectStoreNames.contains("songs")) {
            db.createObjectStore("songs", { keyPath: "id" });
          }
        },
      });
      const allSongs = await db.getAll("songs");
      if (allSongs.length > 0) {
        const restored = allSongs.map((song) => ({
          id: song.id,
          name: song.name,
          url: URL.createObjectURL(song.file),
          metadata: song.metadata,
        }));
        setPlaylist(restored);
        setCurrentSongIndex(0);
      }
    })();
  }, []);

  // Upload bài hát mới
  const handleFileChange = async (e) => {
    let files = Array.from(e.target.files);
    if (files.length > 15) {
      alert("Chỉ tải tối đa 15 bài mỗi lần. Đang tải 15 bài đầu tiên.");
      files = files.slice(0, 15);
    }

    const db = await openDB("MusicDB", 1);

    for (const file of files) {
      await db.put("songs", {
        id: crypto.randomUUID(),
        name: file.name,
        file,
        metadata: { title: file.name, artist: "Unknown" },
      });
    }

    const allSongs = await db.getAll("songs");
    const updated = allSongs.map((song) => ({
      id: song.id,
      name: song.name,
      url: URL.createObjectURL(song.file),
      metadata: song.metadata,
    }));
    setPlaylist(updated);

    if (currentSongIndex === null && updated.length > 0) {
      setCurrentSongIndex(0);
    }
  };

  const handlePlaySong = (index) => {
    setCurrentSongIndex(index);
  };

  const nextSong = () => {
    if (playlist.length > 0) {
      setCurrentSongIndex((prev) => (prev + 1) % playlist.length);
    }
  };

  const prevSong = () => {
    if (playlist.length > 0) {
      setCurrentSongIndex((prev) => (prev - 1 + playlist.length) % playlist.length);
    }
  };

  const handleClearPlaylist = async () => {
    if (window.confirm("Bạn có chắc muốn xóa toàn bộ playlist?")) {
      const db = await openDB("MusicDB", 1);
      await db.clear("songs");
      setPlaylist([]);
      setCurrentSongIndex(null);
    }
  };

  return (
    <div style={{ minHeight: "100vh", paddingBottom: "90px", background: "#111" }}>
      <Tabs activeTab={activeTab} setActiveTab={setActiveTab} />

      {activeTab === "playlist" && (
        <div style={{ padding: "10px" }}>
          <input type="file" accept="audio/*" multiple onChange={handleFileChange} />
          <Playlist
            playlist={playlist}
            handlePlaySong={handlePlaySong}
            handleClearPlaylist={handleClearPlaylist}
            currentSongIndex={currentSongIndex}
          />
        </div>
      )}

      {activeTab === "info" && (
        <div style={{ color: "white", padding: "10px" }}>
          {playlist[currentSongIndex]?.metadata?.title || "Chưa chọn bài hát"}
        </div>
      )}

      {activeTab === "settings" && (
        <div style={{ color: "white", padding: "10px" }}>Cài đặt</div>
      )}

      {/* FooterPlayer với onClickTitle để mở MusicPlayer */}
      <FooterPlayer
        currentSong={playlist[currentSongIndex]}
        nextSong={nextSong}
        prevSong={prevSong}
      />

    </div>
  );
}
