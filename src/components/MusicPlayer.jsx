import React, { useState, useRef, useEffect } from "react";

export default function MusicPlayer() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audioRef = useRef(null);
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    let interval;
    if (isPlaying) {
      interval = setInterval(() => {
        setRotation((prev) => prev + 1);
        setProgress((prev) => Math.min(prev + 0.3, 100));
      }, 50);
      audioRef.current.play();
    } else {
      clearInterval(interval);
      audioRef.current.pause();
    }
    return () => clearInterval(interval);
  }, [isPlaying]);

  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center",
      background: "linear-gradient(to bottom, #f0e6ff, #ffffff)", padding: "30px", borderRadius: "20px"
    }}>
      <div style={{
        width: "250px", height: "250px", borderRadius: "50%",
        overflow: "hidden", border: "5px solid #ccc",
        transform: `rotate(${rotation}deg)`, transition: "transform 0.05s linear"
      }}>
        <img src="/mnt/data/17122270-883c-4b87-bac0-c45b68f060fd.png" alt="vinyl" style={{ width: "100%" }} />
      </div>

      <audio ref={audioRef} src="/path/to/song.mp3" />

      <div style={{ display: "flex", gap: "20px", marginTop: "20px" }}>
        <button onClick={() => console.log("Prev")} style={buttonStyle}>⏮</button>
        <button onClick={() => setIsPlaying(!isPlaying)} style={{ ...buttonStyle, width: "70px", height: "70px", fontSize: "28px" }}>
          {isPlaying ? "⏸" : "▶"}
        </button>
        <button onClick={() => console.log("Next")} style={buttonStyle}>⏭</button>
      </div>

      <input type="range" value={progress} onChange={(e) => setProgress(e.target.value)} style={{ width: "80%", marginTop: "15px" }} />
    </div>
  );
}

const buttonStyle = {
  background: "white",
  color: "#a64ca6",
  border: "none",
  width: "50px",
  height: "50px",
  borderRadius: "50%",
  cursor: "pointer",
  fontSize: "20px",
  fontWeight: "bold",
  boxShadow: "0 4px 8px rgba(0,0,0,0.2)",
  transition: "transform 0.2s"
};
