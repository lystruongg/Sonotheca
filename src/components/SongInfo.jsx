export default function SongInfo({ songInfo, setSongInfo }) {
  const formatTime = (seconds) => {
    if (!seconds) return "00:00";
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  if (!songInfo) {
    return (
      <div style={{ padding: "10px" }}>
        <h2>Thông tin bài hát</h2>
        <p>Chưa chọn bài hát nào.</p>
      </div>
    );
  }

  // Xử lý fallback và cập nhật vào dữ liệu gốc
  const updatedSongInfo = { ...songInfo };

  if (!updatedSongInfo.title) {
    updatedSongInfo.title = songInfo.name?.replace(/\.[^/.]+$/, "") || "Không rõ";
  }

  if (!updatedSongInfo.artist) {
    updatedSongInfo.artist = songInfo.metadata?.artist || "Không rõ";
  }

  if (!updatedSongInfo.picture) {
    updatedSongInfo.picture = songInfo.metadata?.picture || null;
  }

  if (!updatedSongInfo.duration) {
    updatedSongInfo.duration = songInfo.metadata?.duration || 0;
  }

  // Cập nhật lại state gốc nếu có setSongInfo
  if (setSongInfo) {
    setSongInfo(updatedSongInfo);
  }

  return (
    <div style={{ padding: "10px" }}>
      <h2>Thông tin bài hát</h2>
      {updatedSongInfo.picture && (
        <img
          src={updatedSongInfo.picture}
          alt="Album art"
          style={{ width: "200px", height: "200px", objectFit: "cover", marginBottom: "10px" }}
        />
      )}
      <p><b>Tên bài hát:</b> {updatedSongInfo.title}</p>
      <p><b>Nghệ sĩ:</b> {updatedSongInfo.artist}</p>
      <p><b>Thời gian:</b> {formatTime(updatedSongInfo.duration)}</p>
    </div>
  );
}
