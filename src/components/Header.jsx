import React from "react";

export default function Header() {
  const pink = "#ea7fc1";

  return (
    <header
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100%",
        background: "white",
        color: pink,
        padding: "10px 20px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        boxShadow: "0 2px 5px rgba(0,0,0,0.1)",
        zIndex: 1000
      }}
    >
      {/* Logo / Tên app */}
      <div style={{ fontWeight: "bold", fontSize: "20px" }}>MusicApp</div>

      {/* Thanh tìm kiếm */}
      <div style={{ flex: 1, margin: "0 20px" }}>
        <input
          type="text"
          placeholder="Tìm kiếm bài hát..."
          style={{
            width: "100%",
            padding: "8px 12px",
            borderRadius: "20px",
            border: `1px solid ${pink}`,
            outline: "none",
          }}
        />
      </div>

      {/* Nút điều hướng */}
      <div style={{ display: "flex", gap: "15px" }}>
        <button
          style={{
            background: pink,
            color: "white",
            border: "none",
            padding: "8px 16px",
            borderRadius: "20px",
            cursor: "pointer"
          }}
        >
          Home
        </button>
        <button
          style={{
            background: "white",
            color: pink,
            border: `1px solid ${pink}`,
            padding: "8px 16px",
            borderRadius: "20px",
            cursor: "pointer"
          }}
        >
          Library
        </button>
        <button
          style={{
            background: "white",
            color: pink,
            border: `1px solid ${pink}`,
            padding: "8px 16px",
            borderRadius: "20px",
            cursor: "pointer"
          }}
        >
          Profile
        </button>
      </div>
    </header>
  );
}
