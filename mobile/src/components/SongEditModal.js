import React, { useEffect, useState } from "react";
import {
  Image,
  Modal,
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
  parseReleaseDate,
  persistPickedUri,
} from "../utils";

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

export default function SongEditModal({
  visible,
  song,
  suggestions,
  currentTime = 0,
  onSave,
  onClose,
  surface,
  accent,
}) {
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

  useEffect(() => {
    if (!visible || !song) return;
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
  }, [visible, song]);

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
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
          <View style={[styles.handle, { backgroundColor: surface.border }]} />

          <View style={styles.header}>
            <Text style={[styles.title, { color: surface.text }]}>Chỉnh sửa bài hát</Text>
            <Pressable onPress={onClose} style={styles.iconBtn}>
              <Ionicons name="close" size={22} color={surface.textSec} />
            </Pressable>
          </View>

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
                    {picture ? "Đổi ảnh bìa (cắt vuông 1:1)" : "Chọn ảnh bìa (cắt vuông 1:1)"}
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
                    { flex: 1, backgroundColor: surface.surface, borderColor: surface.border, opacity: month ? 1 : 0.45 },
                  ]}
                  onPress={() => month && setActivePicker("day")}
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

            {/* Lyrics Editor + Tap-to-Sync */}
            <View style={styles.field}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={[styles.label, { color: surface.textSec }]}>Lời bài hát (hỗ trợ .LRC)</Text>
                <Pressable
                  style={[styles.miniStampBtn, { backgroundColor: accent.soft }]}
                  onPress={handleStampLyric}
                >
                  <Ionicons name="time-outline" size={13} color={accent.accent} />
                  <Text style={{ color: accent.accent, fontSize: 11.5, fontWeight: "700" }}>
                    Gắn {formatLrcTimestamp(currentTime)}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                multiline
                style={[
                  styles.textarea,
                  { backgroundColor: surface.surface, borderColor: surface.border, color: surface.text },
                ]}
                value={lyrics}
                onChangeText={setLyrics}
                placeholder={"Dán lời bài hát hoặc định dạng .LRC:\n[00:12.50] Dòng lời đầu tiên..."}
                placeholderTextColor={surface.textMuted}
                textAlignVertical="top"
              />
            </View>
          </ScrollView>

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
      </View>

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
        title="Chọn ngày phát hành"
        options={DAY_OPTIONS}
        selectedValue={day}
        onSelectSingle={setDay}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />

      <OptionPickerModal
        visible={activePicker === "month"}
        title="Chọn tháng phát hành"
        options={MONTH_OPTIONS}
        selectedValue={month}
        onSelectSingle={(val) => {
          setMonth(val);
          if (!val) setDay("");
        }}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />

      <OptionPickerModal
        visible={activePicker === "year"}
        title="Chọn / Nhập năm phát hành"
        allowCustom
        options={YEAR_OPTIONS}
        selectedValue={year}
        onSelectSingle={(val) => setYear(String(val).replace(/\D/g, "").slice(0, 4))}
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
    backgroundColor: "rgba(5,6,12,0.7)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "92%",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: "center",
    marginBottom: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    gap: 14,
    paddingBottom: 18,
  },
  coverRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  coverBox: {
    width: 78,
    height: 78,
    borderRadius: 16,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  coverImg: {
    width: "100%",
    height: "100%",
  },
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
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    fontSize: 15,
  },
  selectBox: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  row2: {
    flexDirection: "row",
    gap: 10,
  },
  row3: {
    flexDirection: "row",
    gap: 8,
  },
  miniStampBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  textarea: {
    minHeight: 110,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontSize: 14,
    lineHeight: 20,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  footerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
  },
});
