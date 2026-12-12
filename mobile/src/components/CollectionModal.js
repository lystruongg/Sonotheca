import React, { useEffect, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import SonothecaLogo from "./SonothecaLogo";
import OptionPickerModal from "./OptionPickerModal";
import { COLLECTION_TYPES } from "../theme";
import {
  composeReleaseDate,
  formatReleaseDateDisplay,
  makeId,
  parseReleaseDate,
  persistPickedUri,
  splitMultiValues,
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

export default function CollectionModal({
  visible,
  initialCollection = null,
  playlist = [],
  artistSuggestions = [],
  onSave,
  onClose,
  surface,
  accent,
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState("album");
  const [artists, setArtists] = useState([]);
  const [description, setDescription] = useState("");
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [cover, setCover] = useState(null);
  const [songIds, setSongIds] = useState([]);
  const [syncToSongs, setSyncToSongs] = useState(true);
  const [applyCoverToMissing, setApplyCoverToMissing] = useState(false);
  const [activePicker, setActivePicker] = useState(null);

  useEffect(() => {
    if (!visible) return;
    const parsed = parseReleaseDate(initialCollection?.releaseDate || "");
    setName(initialCollection?.name || "");
    setType(initialCollection?.type || "album");
    setArtists(splitMultiValues(initialCollection?.artist || "", true));
    setDescription(initialCollection?.description || "");
    setDay(parsed.day);
    setMonth(parsed.month);
    setYear(parsed.year);
    setCover(initialCollection?.cover || null);
    setSongIds(initialCollection?.songIds || []);
    setSyncToSongs(!initialCollection);
    setApplyCoverToMissing(false);
  }, [visible, initialCollection]);

  const handlePickCover = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      const saved = await persistPickedUri(res.assets[0].uri, "sonotheca_covers", "jpg");
      setCover(saved);
    }
  };

  const toggleSong = (id) => {
    setSongIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const releaseDate = composeReleaseDate({ year, month, day });
    onSave(
      {
        id: initialCollection?.id || makeId(),
        name: trimmed,
        type,
        artist: artists.join(", "),
        description: description.trim(),
        releaseDate,
        cover,
        songIds,
        createdAt: initialCollection?.createdAt || Date.now(),
      },
      {
        syncToSongs: type !== "playlist" && syncToSongs,
        applyCoverToMissing: Boolean(cover && applyCoverToMissing),
      }
    );
    onClose();
  };

  const previewDate = formatReleaseDateDisplay(composeReleaseDate({ year, month, day }));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
          <View style={[styles.handle, { backgroundColor: surface.border }]} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: surface.text }]}>
              {initialCollection ? "Chỉnh sửa bộ sưu tập" : "Tạo Playlist / Album / EP"}
            </Text>
            <Pressable onPress={onClose} style={styles.iconBtn}>
              <Ionicons name="close" size={22} color={surface.textSec} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {/* Type pills */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {COLLECTION_TYPES.map((ct) => {
                const active = type === ct.id;
                return (
                  <Pressable
                    key={ct.id}
                    style={[
                      styles.typePill,
                      {
                        backgroundColor: active ? accent.accent : surface.surface,
                        borderColor: active ? accent.accent : surface.border,
                      },
                    ]}
                    onPress={() => setType(ct.id)}
                  >
                    <Text style={{ color: active ? "#fff" : surface.textSec, fontWeight: "700", fontSize: 13 }}>
                      {ct.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Independent Cover Art */}
            <View style={styles.coverRow}>
              <Pressable
                style={[styles.coverBox, { backgroundColor: accent.accent }]}
                onPress={handlePickCover}
              >
                {cover ? (
                  <Image source={{ uri: cover }} style={styles.coverImg} />
                ) : (
                  <SonothecaLogo size={40} />
                )}
              </Pressable>
              <View style={{ flex: 1, gap: 6 }}>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: surface.surface, borderColor: surface.border, color: surface.text },
                  ]}
                  value={name}
                  onChangeText={setName}
                  placeholder="Tên bộ sưu tập..."
                  placeholderTextColor={surface.textMuted}
                />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Pressable onPress={handlePickCover}>
                    <Text style={{ color: accent.accent, fontWeight: "700", fontSize: 12.5 }}>
                      {cover ? "Đổi ảnh bìa riêng" : "+ Chọn ảnh bìa riêng"}
                    </Text>
                  </Pressable>
                  {cover && (
                    <Pressable onPress={() => setCover(null)}>
                      <Text style={{ color: "#ff5c72", fontWeight: "600", fontSize: 12.5 }}>Xóa ảnh</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            </View>

            {/* Artist */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: surface.textSec }]}>Ca sĩ / Chủ sở hữu</Text>
              <Pressable
                style={[styles.selectBox, { backgroundColor: surface.surface, borderColor: surface.border }]}
                onPress={() => setActivePicker("artists")}
              >
                <Text numberOfLines={1} style={{ color: artists.length ? surface.text : surface.textMuted, flex: 1, fontSize: 14 }}>
                  {artists.length ? artists.join(", ") : "Chọn nhanh hoặc nhập..."}
                </Text>
                <Ionicons name="chevron-down" size={16} color={surface.textMuted} />
              </Pressable>
            </View>

            {/* Flexible Date */}
            <View style={styles.field}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={[styles.label, { color: surface.textSec }]}>Ngày phát hành</Text>
                {!!previewDate && (
                  <Text style={{ color: accent.accent, fontSize: 12, fontWeight: "700" }}>{previewDate}</Text>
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
                  <Text style={{ color: day ? surface.text : surface.textMuted, fontSize: 13.5 }}>
                    {day ? `Ngày ${day}` : "Ngày"}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={surface.textMuted} />
                </Pressable>
                <Pressable
                  style={[styles.selectBox, { flex: 1, backgroundColor: surface.surface, borderColor: surface.border }]}
                  onPress={() => setActivePicker("month")}
                >
                  <Text style={{ color: month ? surface.text : surface.textMuted, fontSize: 13.5 }}>
                    {month ? `Th ${month}` : "Tháng"}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={surface.textMuted} />
                </Pressable>
                <Pressable
                  style={[styles.selectBox, { flex: 1.1, backgroundColor: surface.surface, borderColor: surface.border }]}
                  onPress={() => setActivePicker("year")}
                >
                  <Text style={{ color: year ? surface.text : surface.textMuted, fontSize: 13.5 }}>
                    {year || "Năm"}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={surface.textMuted} />
                </Pressable>
              </View>
            </View>

            {/* Description */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: surface.textSec }]}>Mô tả ngắn (tùy chọn)</Text>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: surface.surface, borderColor: surface.border, color: surface.text },
                ]}
                value={description}
                onChangeText={setDescription}
                placeholder="Ghi chú về album hoặc playlist..."
                placeholderTextColor={surface.textMuted}
              />
            </View>

            {/* Sync toggles */}
            {type !== "playlist" && (
              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={{ color: surface.text, fontWeight: "600", fontSize: 13.5 }}>
                    Gắn tên vào mục Album của bài hát
                  </Text>
                  <Text style={{ color: surface.textMuted, fontSize: 11.5 }}>
                    Giữ nguyên các album cũ của bài hát
                  </Text>
                </View>
                <Switch
                  value={syncToSongs}
                  onValueChange={setSyncToSongs}
                  trackColor={{ false: surface.surface, true: accent.accent }}
                />
              </View>
            )}

            {cover && (
              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={{ color: surface.text, fontWeight: "600", fontSize: 13.5 }}>
                    Dùng ảnh này cho bài chưa có ảnh bìa
                  </Text>
                  <Text style={{ color: surface.textMuted, fontSize: 11.5 }}>
                    Tắt để giữ ảnh bìa bộ sưu tập tách biệt
                  </Text>
                </View>
                <Switch
                  value={applyCoverToMissing}
                  onValueChange={setApplyCoverToMissing}
                  trackColor={{ false: surface.surface, true: accent.accent }}
                />
              </View>
            )}

            {/* Song Checklist */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: surface.textSec }]}>
                Chọn bài hát ({songIds.length} bài)
              </Text>
              <View style={[styles.songList, { backgroundColor: surface.surface, borderColor: surface.border }]}>
                {playlist.length === 0 ? (
                  <Text style={{ color: surface.textMuted, textAlign: "center", padding: 16 }}>
                    Chưa có bài hát nào trong thư viện
                  </Text>
                ) : (
                  playlist.map((song) => {
                    const checked = songIds.includes(song.id);
                    return (
                      <Pressable
                        key={song.id}
                        style={[styles.songRow, checked && { backgroundColor: accent.soft }]}
                        onPress={() => toggleSong(song.id)}
                      >
                        <Ionicons
                          name={checked ? "checkbox" : "square-outline"}
                          size={20}
                          color={checked ? accent.accent : surface.textMuted}
                        />
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={{ color: surface.text, fontWeight: "600", fontSize: 13.5 }}>
                            {song.metadata?.title || song.name}
                          </Text>
                          <Text numberOfLines={1} style={{ color: surface.textMuted, fontSize: 11.5 }}>
                            {song.metadata?.artist || "Nghệ sĩ chưa rõ"}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </View>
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
              style={[
                styles.footerBtn,
                { backgroundColor: name.trim() ? accent.accent : surface.surface, borderColor: "transparent" },
              ]}
              disabled={!name.trim()}
              onPress={handleSubmit}
            >
              <Text style={{ color: name.trim() ? "#fff" : surface.textMuted, fontWeight: "800" }}>
                {initialCollection ? "Cập nhật" : "Tạo bộ sưu tập"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      <OptionPickerModal
        visible={activePicker === "artists"}
        title="Chọn / Thêm ca sĩ"
        multiple
        allowCustom
        options={artistSuggestions}
        selectedValues={artists}
        onChangeMultiple={setArtists}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />
      <OptionPickerModal
        visible={activePicker === "day"}
        title="Ngày phát hành"
        options={DAY_OPTIONS}
        selectedValue={day}
        onSelectSingle={setDay}
        onClose={() => setActivePicker(null)}
        surface={surface}
        accent={accent}
      />
      <OptionPickerModal
        visible={activePicker === "month"}
        title="Tháng phát hành"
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
        title="Năm phát hành"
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
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    gap: 14,
    paddingBottom: 18,
  },
  typePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  coverRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  coverBox: {
    width: 82,
    height: 82,
    borderRadius: 16,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  coverImg: {
    width: "100%",
    height: "100%",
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
  row3: {
    flexDirection: "row",
    gap: 8,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  songList: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 6,
    gap: 4,
  },
  songRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 9,
    borderRadius: 10,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  footerBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
  },
});
