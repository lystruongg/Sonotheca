export const THEME_PRESETS = [
  { id: "rose", name: "Pastel Rose", accent: "#F04D7C", bright: "#ff85a7", deep: "#c22758", rgb: "240, 77, 124" },
  { id: "velvet", name: "Velvet Pink", accent: "#ea7fc1", bright: "#f7a8d9", deep: "#b93d8b", rgb: "234, 127, 193" },
  { id: "violet", name: "Electric Violet", accent: "#a855f7", bright: "#c084fc", deep: "#7e22ce", rgb: "168, 85, 247" },
  { id: "cyan", name: "Ocean Cyan", accent: "#38bdf8", bright: "#7dd3fc", deep: "#0284c7", rgb: "56, 189, 248" },
  { id: "emerald", name: "Emerald Mint", accent: "#34d399", bright: "#6ee7b7", deep: "#059669", rgb: "52, 211, 153" },
  { id: "amber", name: "Sunset Amber", accent: "#fbbf24", bright: "#fde68a", deep: "#d97706", rgb: "251, 191, 36" },
  { id: "indigo", name: "Aurora Indigo", accent: "#818cf8", bright: "#a5b4fc", deep: "#4f46e5", rgb: "129, 140, 248" },
  { id: "gold", name: "Champagne Gold", accent: "#e5c07b", bright: "#f5ddb0", deep: "#a97d32", rgb: "229, 192, 123" },
];

export const SURFACE_PRESETS = [
  {
    id: "obsidian",
    name: "Obsidian Dark",
    desc: "Đen sâu ánh tím hiện đại",
    mode: "dark",
    base: "#09090e",
    elevated: "#111119",
    surface: "#171722",
    orbSecondary: "99, 102, 241",
    swatch: "linear-gradient(135deg, #171726, #09090e)",
  },
  {
    id: "midnight",
    name: "Midnight Navy",
    desc: "Xanh đêm đại dương sang trọng",
    mode: "dark",
    base: "#070b15",
    elevated: "#0e1526",
    surface: "#152038",
    orbSecondary: "56, 189, 248",
    swatch: "linear-gradient(135deg, #162442, #070b15)",
  },
  {
    id: "charcoal",
    name: "Warm Charcoal",
    desc: "Than ấm kiểu phòng thu",
    mode: "dark",
    base: "#100d0f",
    elevated: "#191518",
    surface: "#241e22",
    orbSecondary: "244, 114, 182",
    swatch: "linear-gradient(135deg, #2b2328, #100d0f)",
  },
  {
    id: "amoled",
    name: "AMOLED Pure",
    desc: "Đen tuyệt đối tương phản cao",
    mode: "dark",
    base: "#000000",
    elevated: "#09090c",
    surface: "#121217",
    orbSecondary: "168, 85, 247",
    swatch: "linear-gradient(135deg, #16161d, #000000)",
  },
  {
    id: "forest",
    name: "Forest Nocturne",
    desc: "Xanh thông trầm tĩnh lặng",
    mode: "dark",
    base: "#060f0d",
    elevated: "#0c1b17",
    surface: "#132923",
    orbSecondary: "52, 211, 153",
    swatch: "linear-gradient(135deg, #16332b, #060f0d)",
  },
  {
    id: "plum",
    name: "Velvet Plum",
    desc: "Tím rượu vang hoàng gia",
    mode: "dark",
    base: "#100814",
    elevated: "#1b0f22",
    surface: "#261630",
    orbSecondary: "192, 132, 252",
    swatch: "linear-gradient(135deg, #321940, #100814)",
  },
  {
    id: "espresso",
    name: "Espresso Vinyl",
    desc: "Nâu gỗ cổ điển quán đĩa than",
    mode: "dark",
    base: "#120d0a",
    elevated: "#1c1510",
    surface: "#281e17",
    orbSecondary: "217, 119, 6",
    swatch: "linear-gradient(135deg, #38271c, #120d0a)",
  },
  {
    id: "crimson",
    name: "Crimson Jazz",
    desc: "Đỏ đô huyền bí kiểu Jazz club",
    mode: "dark",
    base: "#14080c",
    elevated: "#200e14",
    surface: "#2d141d",
    orbSecondary: "244, 63, 94",
    swatch: "linear-gradient(135deg, #3f1824, #14080c)",
  },
  {
    id: "nordic",
    name: "Slate Nordic",
    desc: "Xám xanh Bắc Âu tối giản",
    mode: "dark",
    base: "#0f141c",
    elevated: "#171f2b",
    surface: "#202b3b",
    orbSecondary: "129, 140, 248",
    swatch: "linear-gradient(135deg, #29384d, #0f141c)",
  },
  {
    id: "porcelain",
    name: "Porcelain Light",
    desc: "Trắng sứ thanh lịch ban ngày",
    mode: "light",
    base: "#f5f5f9",
    elevated: "#ffffff",
    surface: "#ebebf2",
    orbSecondary: "129, 140, 248",
    swatch: "linear-gradient(135deg, #ffffff, #e4e4ef)",
  },
  {
    id: "cream",
    name: "Warm Vinyl Paper",
    desc: "Giấy kem ấm phong cách analog",
    mode: "light",
    base: "#f6f1e9",
    elevated: "#fffcf7",
    surface: "#ece4d8",
    orbSecondary: "245, 158, 11",
    swatch: "linear-gradient(135deg, #fffdf9, #e8dcc8)",
  },
];

export const BG_EFFECT_OPTIONS = [
  { id: "aurora", name: "Aurora Orbs", desc: "Quầng sáng cực quang trôi nhẹ" },
  { id: "pulse", name: "Audio Pulse", desc: "Ánh sáng nền thở theo nhịp nhạc" },
  { id: "grid", name: "Studio Mesh", desc: "Lưới ánh sáng phòng thu tinh tế" },
  { id: "minimal", name: "Tối giản", desc: "Nền tĩnh sạch hoàn toàn" },
];

export const DOCK_STYLE_OPTIONS = [
  { id: "floating", name: "Floating Glass", desc: "Thanh nổi bo tròn kính mờ" },
  { id: "neon", name: "Neon Prism", desc: "Viền phát sáng rực rỡ" },
  { id: "console", name: "Studio Docked", desc: "Bám sát đáy toàn màn hình" },
  { id: "frosted", name: "Crystal Frost", desc: "Kính băng sáng mờ sang trọng" },
];

export const DOCK_COVER_STYLE_OPTIONS = [
  { id: "sleeve", name: "Vinyl Sleeve", desc: "Bìa vuông + đĩa than trượt ra xoay khi phát" },
  { id: "vinyl", name: "Mini Vinyl Disc", desc: "Đĩa than tròn xoay kèm rãnh sáng & trục tâm" },
];

export const EQ_BANDS = [
  { freq: 60, label: "60Hz", name: "Sub Bass" },
  { freq: 230, label: "230Hz", name: "Bass" },
  { freq: 910, label: "910Hz", name: "Mid" },
  { freq: 3600, label: "3.6kHz", name: "Vocal" },
  { freq: 14000, label: "14kHz", name: "Treble" },
];

export const EQ_PRESETS = [
  { id: "flat", name: "Phẳng (Chuẩn)", gains: [0, 0, 0, 0, 0] },
  { id: "bass", name: "Bass Boost", gains: [6.5, 4.5, 0, -1, 1.5] },
  { id: "vocal", name: "Vocal & Acoustic", gains: [-1.5, 0, 3.5, 4.5, 2] },
  { id: "lofi", name: "Lo-Fi Vinyl", gains: [3.5, 2.5, 1, -2.5, -4] },
  { id: "club", name: "Electronic", gains: [6, 3, -1.5, 3, 5.5] },
  { id: "night", name: "Nghe khuya", gains: [-2, 1.5, 2, 0.5, -2.5] },
];

export const VINYL_STYLE_OPTIONS = [
  { id: "classic", name: "Classic Black", desc: "Đĩa than đen bóng cổ điển" },
  { id: "translucent", name: "Collector Tint", desc: "Đĩa trong suốt theo màu chủ đạo" },
  { id: "gold", name: "Gold Master", desc: "Phiên bản đĩa vàng audiophile" },
  { id: "holo", name: "Holo Prism", desc: "Ánh cầu vồng hologram huyền ảo" },
];

export const VISUALIZER_STYLE_OPTIONS = [
  { id: "bars", name: "Spectrum Bars", desc: "Cột tần số gradient mượt" },
  { id: "mirror", name: "Mirror Wave", desc: "Sóng âm đối xứng trung tâm" },
  { id: "dots", name: "LED Peaks", desc: "Điểm sáng nhịp điệu phòng thu" },
  { id: "off", name: "Tắt sóng", desc: "Ẩn hiệu ứng sóng nhạc" },
];

export const COLLECTION_TYPES = [
  { id: "playlist", label: "Playlist", desc: "Danh sách phát tự do" },
  { id: "album", label: "Studio Album", desc: "Full Album / Album phòng thu" },
  { id: "repackage", label: "Repackage / Reissue", desc: "Album tái bản mở rộng" },
  { id: "ep", label: "EP / Mini Album", desc: "Đĩa mở rộng (3–7 bài)" },
  { id: "single_album", label: "Single Album", desc: "Đĩa đơn vật lý (Physical Single)" },
  { id: "single", label: "Digital Single", desc: "Đĩa đơn kỹ thuật số" },
  { id: "compilation", label: "Compilation / Best", desc: "Album tuyển tập chọn lọc" },
  { id: "live", label: "Live Album", desc: "Album ghi âm trực tiếp" },
  { id: "ost", label: "OST", desc: "Nhạc phim / Trò chơi" },
  { id: "video_album", label: "Video Album", desc: "DVD / Blu-ray / Concert" },
  { id: "collab", label: "Project / Collab", desc: "Đĩa đơn quảng bá & Hợp tác" },
  { id: "mixtape", label: "Mixtape", desc: "Bản thu độc lập" },
];

export const RELEASE_TYPE_SUGGESTIONS = [
  "Studio Album",
  "Repackage / Reissue",
  "EP / Mini Album",
  "Single Album",
  "Digital Single",
  "Compilation / Best",
  "Live Album",
  "OST",
  "Video Album",
  "Project / Collab",
  "Mixtape",
  "Remix",
  "Acoustic",
  "Demo",
];

export const GENRE_SUGGESTIONS = [
  "V-Pop",
  "Pop",
  "Ballad",
  "Indie",
  "Lo-fi",
  "R&B",
  "Hip-Hop / Rap",
  "Acoustic",
  "Rock",
  "EDM",
  "Jazz",
  "City Pop",
  "Classical",
  "OST",
  "Chill",
];

export function hexToThemeTokens(hex) {
  const clean = (hex || "#ea7fc1").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return THEME_PRESETS[0];
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;

  const mix = (c, target, amt) => Math.round(c + (target - c) * amt);
  const toHex = (rr, gg, bb) =>
    "#" + [rr, gg, bb].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");

  return {
    id: "custom",
    name: "Tùy chỉnh",
    accent: `#${full}`,
    bright: toHex(mix(r, 255, 0.36), mix(g, 255, 0.36), mix(b, 255, 0.36)),
    deep: toHex(mix(r, 0, 0.28), mix(g, 0, 0.28), mix(b, 0, 0.28)),
    rgb: `${r}, ${g}, ${b}`,
  };
}
