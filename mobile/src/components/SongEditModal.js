import React, { useEffect, useMemo, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import SonothecaLogo from "./SonothecaLogo";
import OptionPickerModal from "./OptionPickerModal";
import { GENRE_SUGGESTIONS, RELEASE_TYPES } from "../theme";
import {
  composeReleaseDate,
  formatLrcTimestamp,
  formatReleaseDateDisplay,
  parseLyrics,
  parseReleaseDate,
  persistPickedUri,
  persistRemoteImageToDisk,
  shiftLrcTimestamps,
} from "../utils";
import { fetchOnlineLyrics, fetchOnlineTrackMeta } from "../onlineLookup";

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 45 }, (_, i) => String(CURRENT_YEAR - i));
const MONTH_OPTIONS = [
  { value: "", label: "Không chọn tháng" },
  ...Array.from({ length: 12 }, (_, i) => {
    const mm = String(i + 1).padStart(2, "0");
    return { value: mm, label: `Tháng ${mm}` };
  }),
];
const DAY_OPTIONS = [
  { value: "", label: "Không chọn ngày" },
  ...Array.from({ length: 31 }, (_, i) => {
    const dd = String(i + 1).padStart(2, "0");
    return { value: dd, label: `Ngày ${dd}` };
  }),
];

/**
 * Spacious Mobile Song & Lyrics Studio Modal (fixed 88% height — zero tab-switch jump!)
 */
export default function SongEditModal({
  visible,
  song,
  initialTab = "info",
  suggestions,
  currentTime = 0,
  onSave,
  onClose,
  surface,
  accent,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [title, setTitle] = useState("");
  const [artists, setArtists] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [genres, setGenres] = useState([]);
  const [releaseType, setReleaseType] = useState("");
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [picture, setPicture] = useState(null);
  const [lyrics, setLyrics] = useState("");
  const [activePicker, setActivePicker] = useState(null);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [fetchingLyrics, setFetchingLyrics] = useState(false);
  const [statusNote, setStatusNote] = useState("");

  useEffect(() => {
    if (!visible || !song) return;
    setActiveTab(initialTab || "info");
    const parsed = parseReleaseDate(song.metadata?.releaseDate || song.metadata?.year || "");
    setTitle(song.metadata?.title || song.name?.replace(/\.[^/.]+$/, "") || "");
    setArtists(song.metadata?.artists || []);
    setAlbums(song.metadata?.albums || []);
    setGenres(song.metadata?.genres || []);
    setReleaseType(song.metadata?.releaseType || "");
    setDay(parsed.day);
    setMonth(parsed.month);
    setYear(parsed.year);
    setPicture(song.metadata?.picture || null);
    setLyrics(song.metadata?.lyrics || "");
    setStatusNote("");
  }, [visible, song, initialTab]);

  const parsedStats = useMemo(() => {
    const lines = lyrics.split(/\r?\n/).filter((l) => l.trim()).length;
    const parsed = parseLyrics(lyrics);
    const stamped = parsed.lines.filter((l) => l.time !== null).length;
    return { lines, stamped };
  }, [lyrics]);

  const handlePickCover = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      const saved = await persistPickedUri(res.assets[0].uri, "sonotheca_covers", "jpg");
      setPicture(saved);
    }
  };

  const handleStampLyric = () => {
    const rawLines = lyrics.split(/\r?\n/);
    const stamp = formatLrcTimestamp(currentTime);
    const lrcCheck = /^\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/;
    const idx = rawLines.findIndex((l) => l.trim() && !lrcCheck.test(l.trim()));
    if (idx === -1) return;
    rawLines[idx] = `${stamp} ${rawLines[idx].trim()}`;
    setLyrics(rawLines.join("\n"));
  };

  const handleStripTimestamps = () => {
    const cleaned = lyrics
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*/, ""))
      .join("\n");
    setLyrics(cleaned);
  };

  const handleShiftLrc = (deltaSec) => {
    if (!parsedStats.stamped) return;
    setLyrics((prev) => shiftLrcTimestamps(prev, deltaSec));
    setStatusNote(
      deltaSec > 0 ? `Đã lùi mốc lời +${deltaSec}s` : `Đã kéo sớm mốc lời ${deltaSec}s`
    );
  };

  const handleAutoFetchMeta = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || fetchingMeta) return;
    setFetchingMeta(true);
    setStatusNote("Đang tìm ảnh bìa & thông tin...");
    try {
      const meta = await fetchOnlineTrackMeta({
        title: cleanTitle,
        artist: artists[0] || "",
      });
      if (!meta) {
        setStatusNote("Không tìm thấy thông tin khớp trên thư viện trực tuyến.");
        return;
      }
      if (meta.artist && artists.length === 0) setArtists([meta.artist]);
      if (meta.album && albums.length === 0) setAlbums([meta.album]);
      if (meta.genre && genres.length === 0) setGenres([meta.genre]);
      if (meta.releaseDate && !year) {
        const pd = parseReleaseDate(meta.releaseDate);
        if (pd.year) setYear(pd.year);
        if (pd.month) setMonth(pd.month);
        if (pd.day) setDay(pd.day);
      }
      if (meta.artworkUrl) {
        const savedCover = await persistRemoteImageToDisk(meta.artworkUrl, "sonotheca_covers");
        if (savedCover) setPicture(savedCover);
      }
      setStatusNote(`Đã điền thông tin: "${meta.title}"`);
    } catch {
      setStatusNote("Không thể kết nối máy chủ tìm kiếm thông tin.");
    } finally {
      setFetchingMeta(false);
    }
  };

  const handleAutoFetchLyrics = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || fetchingLyrics) return;
    setFetchingLyrics(true);
    setStatusNote("Đang tìm lời bài hát đồng bộ .LRC...");
    try {
      const res = await fetchOnlineLyrics({
        title: cleanTitle,
        artist: artists[0] || "",
        album: albums[0] || "",
        duration: song?.metadata?.duration || 0,
      });
      if (!res?.lyrics) {
        setStatusNote("Chưa tìm thấy lời khớp trên LRCLIB.");
        return;
      }
      setLyrics(res.lyrics);
      setStatusNote(
        res.synced
          ? "Đã tải lời đồng bộ .LRC!"
          : "Đã tải lời bài hát (chưa có mốc thời gian)."
      );
    } catch {
      setStatusNote("Không thể kết nối máy chủ lời bài hát.");
    } finally {
      setFetchingLyrics(false);
    }
  };

  const handleSubmit = () => {
    if (!song) return;
    const releaseDate = composeReleaseDate({ year, month, day });
    onSave(song.id, {
      title: title.trim() || song.name.replace(/\.[^/.]+$/, ""),
      artists,
      artist: artists.length ? artists.join(", ") : "Nghệ sĩ chưa rõ",
      albums,
      album: albums.join(", "),
      genres,
      genre: genres.join(", "),
      releaseType: releaseType.trim(),
      releaseDate,
      year: year.trim().slice(0, 4),
      picture,
      lyrics: lyrics.trim(),
    });
    onClose();
  };

  const previewDate = formatReleaseDateDisplay(composeReleaseDate({ year, month, day }));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.sheet, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
          <View style={[styles.handle, { backgroundColor: surface.border }]} />

          <View style={styles.header}>
            <Text numberOfLines={1} style={[styles.title, { color: surface.text, flex: 1 }]}>
              {title || "Chỉnh sửa bài hát"}
            </Text>
            <Pressable onPress={onClose} style={styles.iconBtn}>
              <Ionicons name="close" size={22} color={surface.textSec} />
            </Pressable>
          </View>

          {/* Clean 2-Tab Studio Switcher (Fixed sheet height = zero jump!) */}
          <View style={[styles.tabBar, { backgroundColor: surface.surface, borderColor: surface.border }]}>
            <Pressable
              style={[styles.tabBtn, activeTab === "info" && { backgroundColor: accent.accent }]}
              onPress={() => setActiveTab("info")}
            >
              <Text style={{ color: activeTab === "info" ? "#fff" : surface.textSec, fontWeight: "700", fontSize: 13 }}>
                Thông tin
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tabBtn, activeTab === "lyrics" && { backgroundColor: accent.accent }]}
              onPress={() => setActiveTab("lyrics")}
            >
              <Ionicons
                name="musical-notes-outline"
                size={14}
                color={activeTab === "lyrics" ? "#fff" : surface.textSec}
              />
              <Text style={{ color: activeTab === "lyrics" ? "#fff" : surface.textSec, fontWeight: "700", fontSize: 13 }}>
                Lời bài hát{parsedStats.lines > 0 ? ` (${parsedStats.lines})` : ""}
              </Text>
            </Pressable>
          </View>

          {activeTab === "info" ? (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
              {/* Cover Art (Auto 1:1 crop via native ImagePicker) */}
              <View style={styles.coverRow}>
                <Pressable
                  style={[styles.coverBox, { backgroundColor: accent.accent }]}
                  onPress={handlePickCover}
                >
                  {picture ? (
                    <Image source={{ uri: picture }} style={styles.coverImg} />
                  ) : (
                    <SonothecaLogo size={38} />
                  )}
                </Pressable>
                <View style={{ flex: 1, gap: 6 }}>
                  <Pressable
                    style={[styles.pillBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                    onPress={handlePickCover}
                  >
                    <Ionicons name="image-outline" size={16} color={surface.text} />
                    <Text style={{ color: surface.text, fontWeight: "700", fontSize: 13 }}>
                      {picture ? "Đổi ảnh bìa (1:1)" : "Chọn ảnh bìa (1:1)"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.pillBtn,
                      {
                        backgroundColor: accent.soft,
                        borderColor: accent.accent,
                        opacity: fetchingMeta ? 0.65 : 1,
                      },
                    ]}
                    disabled={fetchingMeta}
                    onPress={handleAutoFetchMeta}
                  >
                    <Ionicons name="sparkles-outline" size={15} color={accent.accent} />
                    <Text style={{ color: accent.accent, fontWeight: "700", fontSize: 12.5 }}>
                      {fetchingMeta ? "Đang tìm..." : "Tự tìm bìa & thông tin"}
                    </Text>
                  </Pressable>
                  {picture && (
                    <Pressable onPress={() => setPicture(null)}>
                      <Text style={{ color: "#ff5c72", fontSize: 12.5, fontWeight: "600" }}>
                        Gỡ ảnh bìa
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>

              {!!statusNote && (
                <Text style={{ color: accent.accent, fontSize: 12, fontWeight: "600" }}>
                  {statusNote}
                </Text>
              )}

              {/* Title */}
              <View style={styles.field}>
                <Text style={[styles.label, { color: surface.textSec }]}>Tên bài hát</Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: surface.surface, borderColor: surface.border, color: surface.text },
                  ]}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Nhập tên bài hát..."
                  placeholderTextColor={surface.textMuted}
                />
              </View>

              {/* Multi-Artist Picker */}
              <View style={styles.field}>
                <Text style={[styles.label, { color: surface.textSec }]}>Ca sĩ / Nghệ sĩ (nhiều ca sĩ)</Text>
                <Pressable
                  style={[styles.selectBox, { backgroundColor: surface.surface, borderColor: surface.border }]}
                  onPress={() => setActivePicker("artists")}
                >
                  <Text
                    numberOfLines={1}
                    style={{ color: artists.length ? surface.text : surface.textMuted, flex: 1, fontSize: 14 }}
                  >
                    {artists.length ? artists.join(", ") : "Chọn nhanh hoặc nhập nhiều ca sĩ..."}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={surface.textMuted} />
                </Pressable>
              </View>

              {/* Multi-Album Picker */}
              <View style={styles.field}>
                <Text style={[styles.label, { color: surface.textSec }]}>Album (hỗ trợ nhiều album)</Text>
                <Pressable
                  style={[styles.selectBox, { backgroundColor: surface.surface, borderColor: surface.border }]}
                  onPress={() => setActivePicker("albums")}
                >
                  <Text
                    numberOfLines={1}
                    style={{ color: albums.length ? surface.text : surface.textMuted, flex: 1, fontSize: 14 }}
                  >
                    {albums.length ? albums.join(", ") : "Chọn hoặc thêm nhiều album..."}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={surface.textMuted} />
                </Pressable>
              </View>

              {/* Release Type & Multi-Genre */}
              <View style={styles.row2}>
                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={[styles.label, { color: surface.textSec }]}>Loại phát hành</Text>
                  <Pressable
                    style={[styles.selectBox, { backgroundColor: surface.surface, borderColor: surface.border }]}
                    onPress={() => setActivePicker("releaseType")}
                  >
                    <Text
                      numberOfLines={1}
                      style={{ color: releaseType ? surface.text : surface.textMuted, flex: 1, fontSize: 14 }}
                    >
                      {releaseType || "Single / EP..."}
                    </Text>
                    <Ionicons name="chevron-down" size={16} color={surface.textMuted} />
                  </Pressable>
                </View>

                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={[styles.label, { color: surface.textSec }]}>Thể loại</Text>
                  <Pressable
                    style={[styles.selectBox, { backgroundColor: surface.surface, borderColor: surface.border }]}
                    onPress={() => setActivePicker("genres")}
                  >
                    <Text
                      numberOfLines={1}
                      style={{ color: genres.length ? surface.text : surface.textMuted, flex: 1, fontSize: 14 }}
                    >
                      {genres.length ? genres.join(", ") : "V-Pop, Indie..."}
                    </Text>
                    <Ionicons name="chevron-down" size={16} color={surface.textMuted} />
                  </Pressable>
                </View>
              </View>

              {/* Flexible Release Date (Day / Month / Year) */}
              <View style={styles.field}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={[styles.label, { color: surface.textSec }]}>
                    Ngày phát hành (chỉ năm, tháng/năm hoặc đầy đủ)
                  </Text>
                  {!!previewDate && (
                    <Text style={{ color: accent.accent, fontSize: 12, fontWeight: "700" }}>
                      {previewDate}
                    </Text>
                  )}
                </View>

                <View style={styles.row3}>
                  <Pressable
                    style={[
                      styles.selectBox,
                      { flex: 1, backgroundColor: surface.surface, borderColor: surface.border },
                    ]}
                    onPress={() => setActivePicker("day")}
                  >
                    <Text numberOfLines={1} style={{ color: day ? surface.text : surface.textMuted, fontSize: 13.5 }}>
                      {day ? `Ngày ${day}` : "Ngày"}
                    </Text>
                    <Ionicons name="chevron-down" size={14} color={surface.textMuted} />
                  </Pressable>

                  <Pressable
                    style={[styles.selectBox, { flex: 1, backgroundColor: surface.surface, borderColor: surface.border }]}
                    onPress={() => setActivePicker("month")}
                  >
                    <Text numberOfLines={1} style={{ color: month ? surface.text : surface.textMuted, fontSize: 13.5 }}>
                      {month ? `Th ${month}` : "Tháng"}
                    </Text>
                    <Ionicons name="chevron-down" size={14} color={surface.textMuted} />
                  </Pressable>

                  <Pressable
                    style={[styles.selectBox, { flex: 1.1, backgroundColor: surface.surface, borderColor: surface.border }]}
                    onPress={() => setActivePicker("year")}
                  >
                    <Text numberOfLines={1} style={{ color: year ? surface.text : surface.textMuted, fontSize: 13.5 }}>
                      {year || "Năm"}
                    </Text>
                    <Ionicons name="chevron-down" size={14} color={surface.textMuted} />
                  </Pressable>
                </View>
              </View>

              {/* Quick Jump Banner to Spacious Lyrics Studio */}
              <Pressable
                style={[styles.lyricsJumpCard, { backgroundColor: surface.surface, borderColor: surface.border }]}
                onPress={() => setActiveTab("lyrics")}
              >
                <View style={[styles.lyricsJumpIcon, { backgroundColor: accent.soft }]}>
                  <Ionicons name="musical-notes" size={18} color={accent.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: surface.text, fontWeight: "700", fontSize: 14 }}>
                    {parsedStats.lines > 0
                      ? `Lời bài hát (${parsedStats.lines} dòng)`
                      : "Thêm lời bài hát (.LRC)"}
                  </Text>
                  <Text style={{ color: surface.textMuted, fontSize: 12, marginTop: 1 }}>
                    Chạm để mở khung soạn lời toàn màn hình rộng rãi
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={surface.textMuted} />
              </Pressable>
            </ScrollView>
          ) : (
            /* SPACIOUS FULL-HEIGHT LYRICS STUDIO TAB */
            <View style={styles.lyricsStudioWrap}>
              <View style={[styles.lyricsToolbar, { flexWrap: "wrap", rowGap: 8 }]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <Pressable
                    style={[styles.stampPrimaryBtn, { backgroundColor: accent.accent }]}
                    onPress={handleStampLyric}
                  >
                    <Ionicons name="time-outline" size={14} color="#fff" />
                    <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800" }}>
                      Gắn mốc {formatLrcTimestamp(currentTime)}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[
                      styles.miniUtilBtn,
                      {
                        backgroundColor: accent.soft,
                        borderColor: accent.accent,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        opacity: fetchingLyrics ? 0.65 : 1,
                      },
                    ]}
                    disabled={fetchingLyrics}
                    onPress={handleAutoFetchLyrics}
                  >
                    <Ionicons name="sparkles-outline" size={12} color={accent.accent} />
                    <Text style={{ color: accent.accent, fontSize: 11.5, fontWeight: "700" }}>
                      {fetchingLyrics ? "Đang tìm..." : "Tìm .LRC"}
                    </Text>
                  </Pressable>
                </View>

                <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                  {parsedStats.stamped > 0 && (
                    <>
                      <Pressable
                        style={[styles.miniUtilBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                        onPress={() => handleShiftLrc(-0.5)}
                      >
                        <Text style={{ color: surface.text, fontSize: 11.5, fontWeight: "700" }}>
                          -0.5s
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[styles.miniUtilBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                        onPress={() => handleShiftLrc(0.5)}
                      >
                        <Text style={{ color: surface.text, fontSize: 11.5, fontWeight: "700" }}>
                          +0.5s
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[styles.miniUtilBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                        onPress={handleStripTimestamps}
                      >
                        <Text style={{ color: surface.textSec, fontSize: 11.5, fontWeight: "700" }}>
                          Gỡ mốc
                        </Text>
                      </Pressable>
                    </>
                  )}
                  {lyrics.trim().length > 0 && (
                    <Pressable
                      style={[styles.miniUtilBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
                      onPress={() => setLyrics("")}
                    >
                      <Text style={{ color: "#ff5c72", fontSize: 11.5, fontWeight: "700" }}>
                        Xóa trắng
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>

              {!!statusNote && (
                <Text style={{ color: accent.accent, fontSize: 12, fontWeight: "600" }}>
                  {statusNote}
                </Text>
              )}

              <TextInput
                multiline
                style={[
                  styles.bigLyricsInput,
                  { backgroundColor: surface.surface, borderColor: surface.border, color: surface.text },
                ]}
                value={lyrics}
                onChangeText={setLyrics}
                placeholder={
                  "Dán toàn bộ lời bài hát vào đây...\n\nHỗ trợ lời thường hoặc định dạng đồng bộ .LRC:\n[00:12.50] Dòng lời đầu tiên...\n[00:17.20] Dòng lời tiếp theo..."
                }
                placeholderTextColor={surface.textMuted}
                textAlignVertical="top"
              />

              <Text style={{ color: surface.textMuted, fontSize: 11.5, fontWeight: "600" }}>
                {parsedStats.lines} dòng
                {parsedStats.stamped > 0
                  ? ` • ${parsedStats.stamped}/${parsedStats.lines} dòng đã có mốc .LRC`
                  : " • Mẹo: Bấm 'Gắn mốc' khi nghe nhạc để đồng bộ từng dòng"}
              </Text>
            </View>
          )}

          <View style={[styles.footer, { borderTopColor: surface.border }]}>
            <Pressable
              style={[styles.footerBtn, { backgroundColor: surface.surface, borderColor: surface.border }]}
              onPress={onClose}
            >
              <Text style={{ color: surface.text, fontWeight: "700" }}>Hủy</Text>
            </Pressable>
            <Pressable
              style={[styles.footerBtn, { backgroundColor: accent.accent, borderColor: "transparent" }]}
              onPress={handleSubmit}
            >
              <Ionicons name="save-outline" size={16} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "800" }}>Lưu thay đổi</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Nested Option Pickers (never clipped!) */}
      <OptionPickerModal
        visible={activePicker === "artists"}
        title="Chọn / Thêm ca sĩ"
        multiple
        allowCustom
        options={suggestions?.artists || []}
        selectedValues={artists}
        onChangeMultiple={setArtists}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />

      <OptionPickerModal
        visible={activePicker === "albums"}
        title="Chọn / Thêm Album"
        multiple
        allowCustom
        options={suggestions?.albums || []}
        selectedValues={albums}
        onChangeMultiple={setAlbums}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />

      <OptionPickerModal
        visible={activePicker === "releaseType"}
        title="Loại phát hành"
        allowCustom
        options={RELEASE_TYPES}
        selectedValue={releaseType}
        onSelectSingle={setReleaseType}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />

      <OptionPickerModal
        visible={activePicker === "genres"}
        title="Chọn / Thêm thể loại"
        multiple
        allowCustom
        options={suggestions?.genres || GENRE_SUGGESTIONS}
        selectedValues={genres}
        onChangeMultiple={setGenres}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />

      <OptionPickerModal
        visible={activePicker === "day"}
        title="Chọn Ngày phát hành"
        options={DAY_OPTIONS}
        selectedValue={day}
        onSelectSingle={setDay}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />

      <OptionPickerModal
        visible={activePicker === "month"}
        title="Chọn Tháng phát hành"
        options={MONTH_OPTIONS}
        selectedValue={month}
        onSelectSingle={(m) => {
          setMonth(m);
          if (!m) setDay("");
        }}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />

      <OptionPickerModal
        visible={activePicker === "year"}
        title="Chọn Năm phát hành"
        allowCustom
        options={YEAR_OPTIONS}
        selectedValue={year}
        onSelectSingle={(y) => setYear(String(y).replace(/\D/g, "").slice(0, 4))}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(5, 6, 12, 0.68)",
    justifyContent: "flex-end",
  },
  sheet: {
    height: "88%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 22,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: "center",
    marginBottom: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  title: { fontSize: 18, fontWeight: "800" },
  iconBtn: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  tabBar: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 999,
    borderWidth: 1,
    gap: 4,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    borderRadius: 999,
  },
  body: { gap: 14, paddingBottom: 18 },
  coverRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  coverBox: {
    width: 78,
    height: 78,
    borderRadius: 16,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  coverImg: { width: "100%", height: "100%" },
  pillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  field: { gap: 6 },
  label: { fontSize: 12.5, fontWeight: "700" },
  input: {
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14.5,
  },
  selectBox: {
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 13,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  row2: { flexDirection: "row", gap: 10 },
  row3: { flexDirection: "row", gap: 8 },
  lyricsJumpCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
  },
  lyricsJumpIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  lyricsStudioWrap: {
    flex: 1,
    gap: 10,
    paddingBottom: 6,
  },
  lyricsToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
  },
  stampPrimaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  miniUtilBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  bigLyricsInput: {
    flex: 1,
    minHeight: 280,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    lineHeight: 24,
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  footerBtn: {
    flex: 1,
    height: 46,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
});
