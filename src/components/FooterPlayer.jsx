import { useState, useRef, useEffect } from "react";

export default function FooterPlayer({ currentSong, nextSong, prevSong }) {
  const pink = "#ea7fc1";
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;

    audio.src = currentSong.url;
    audio.load();

    const handleLoadedMetadata = () => {
      setDuration(audio.duration || 0);
      setCurrentTime(0);
      audio.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    };

    audio.addEventListener("loadedmetadata", handleLoadedMetadata);

    return () => {
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
    };
  }, [currentSong]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => setCurrentTime(audio.currentTime);
    audio.addEventListener("timeupdate", updateTime);

    return () => audio.removeEventListener("timeupdate", updateTime);
  }, [currentSong]);

  if (!currentSong) return <div style={{ height: "120px" }}></div>;

  const formatTime = (time) => {
    if (isNaN(time)) return "00:00";
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60).toString().padStart(2, "0");
    return `${minutes}:${seconds}`;
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) audio.pause();
    else audio.play().catch(() => {});
    setIsPlaying(!isPlaying);
  };

  const handleSeek = (e) => {
    const time = Number(e.target.value);
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = time;
    setCurrentTime(time);
  };

  const songTitle = currentSong.name.replace(/\.[^/.]+$/, "") || currentSong.metadata?.title || "Không rõ";
  const songArtist = currentSong.metadata?.artist || "Không rõ";
  const songPicture = currentSong.metadata?.picture || null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        width: "100%",
        background: pink,
        color: "white",
        padding: "10px",
        boxShadow: "0 -2px 5px rgba(0,0,0,0.3)",
        zIndex: 1000,
      }}
    >
      <audio ref={audioRef} onEnded={nextSong} />

      <div style={{ display: "flex", alignItems: "center", marginBottom: "8px" }}>
        {songPicture && (
          <img
            src={songPicture}
            alt="Cover"
            style={{
              width: "50px",
              height: "50px",
              objectFit: "cover",
              marginRight: "10px",
              borderRadius: "4px",
            }}
          />
        )}
        <div style={{ flex: 1, overflow: "hidden" }}>
          <div
            style={{
              fontWeight: "bold",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              cursor: "pointer", // hiển thị con trỏ khi hover
            }}
          >
            {songTitle}
          </div>
          <div
            style={{
              fontSize: "12px",
              opacity: 0.8,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {songArtist}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <span style={{ fontSize: "12px", color: "black" }}>{formatTime(currentTime)}</span>
        <input
          type="range"
          min="0"
          max={duration || 0}
          value={currentTime}
          onChange={handleSeek}
          style={{
            flex: 1,
            appearance: "none",
            height: "6px",
            background: "white",
            borderRadius: "50px",
            outline: "none",
            cursor: "pointer",
          }}
        />
        <span style={{ fontSize: "12px", color: "black" }}>
          -{formatTime(duration - currentTime)}
        </span>
      </div>

      <style>{`
        input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          width: 14px;
          height: 14px;
          background: white;
          border: 2px solid ${pink};
          border-radius: 50%;
          cursor: pointer;
          margin-top: -4px;
        }
        input[type="range"]::-moz-range-thumb {
          width: 14px;
          height: 14px;
          background: white;
          border: 2px solid ${pink};
          border-radius: 50%;
          cursor: pointer;
        }
      `}</style>

      <div style={{ marginTop: "8px", display: "flex", justifyContent: "center", gap: "20px" }}>
        <button
          onClick={prevSong}
          style={{
            background: "white",
            color: pink,
            border: "none",
            width: "45px",
            height: "45px",
            borderRadius: "50%",
            cursor: "pointer",
            fontSize: "18px",
            fontWeight: "bold",
          }}
        >
          ⏮
        </button>
        <button
          onClick={togglePlay}
          style={{
            background: "white",
            color: pink,
            border: "none",
            width: "55px",
            height: "55px",
            borderRadius: "50%",
            cursor: "pointer",
            fontSize: "22px",
            fontWeight: "bold",
          }}
        >
          {isPlaying ? "⏸" : "▶"}
        </button>
        <button
          onClick={nextSong}
          style={{
            background: "white",
            color: pink,
            border: "none",
            width: "45px",
            height: "45px",
            borderRadius: "50%",
            cursor: "pointer",
            fontSize: "18px",
            fontWeight: "bold",
          }}
        >
          ⏭
        </button>
      </div>
    </div>
  );
}
