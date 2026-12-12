import React, { useEffect, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { persistPickedUri, splitMultiValues } from "../utils";

export default function ArtistEditModal({
  visible,
  artist,
  onSave,
  onClose,
  surface,
  accent,
}) {
  const isUnknown = artist?.name === "Nghệ sĩ chưa rõ";
  const [newName, setNewName] = useState("");
  const [avatar, setAvatar] = useState(null);
  const [bio, setBio] = useState("");
  const [genresText, setGenresText] = useState("");
  const [applyToMissing, setApplyToMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!artist) return;
    setNewName(artist.name === "Nghệ sĩ chưa rõ" ? "" : artist.name || "");
    setAvatar(artist.avatar || null);
    setBio(artist.bio || "");
    setGenresText((artist.genres || []).join(", "));
    setApplyToMissing(false);
    setSaving(false);
  }, [artist, visible]);

  if (!artist) return null;

  const pickAvatar = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });
      if (!res.canceled && res.assets?.[0]?.uri) {
        const asset = res.assets[0];
        const ext = (asset.uri.split(".").pop() || "jpg").split("?")[0];
        const saved = await persistPickedUri(asset.uri, "sonotheca_covers", ext);
        setAvatar(saved);
      }
    } catch {
      // ignore picker cancel/error
    }
  };

  const handleSave = async () => {
    const cleaned = newName.trim();
    if (!cleaned || saving) return;
    setSaving(true);
    try {
      await onSave?.(artist.name, {
        newName: cleaned,
        avatar,
        bio: bio.trim(),
        syncGenres: splitMultiValues(genresText, true),
        applyAvatarToMissing: applyToMissing,
      });
      onClose?.();
    } finally {
      setSaving(false);
    }
  };

  const initial = (newName.trim() || artist.name || "?")[0].toUpperCase();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => !saving && onClose?.()}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.sheet, { backgroundColor: surface.elevated, borderColor: surface.border }]}>
          <View style={[styles.handle, { backgroundColor: surface.border }]} />

          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: surface.text }]}>Chỉnh sửa thông tin ca sĩ</Text>
              <Text style={{ color: surface.textSec, fontSize: 12, marginTop: 2 }}>
                Đồng bộ & ghi thẻ ID3 vào {artist.songCount} bài hát
              </Text>
            </View>
            <Pressable onPress={() => !saving && onClose?.()} style={styles.iconBtn}>
              <Ionicons name="close" size={22} color={surface.text} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingBottom: 18 }}>
            {/* Circular Avatar Picker */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <Pressable
                style={[styles.avatar, { backgroundColor: accent.accent }]}
                onPress={pickAvatar}
              >
                {avatar ? (
                  <Image source={{ uri: avatar }} style={styles.avatarImg} />
                ) : (
                  <Text style={styles.avatarInitial}>{initial}</Text>
                )}
              </Pressable>
              <View style={{ flex: 1, gap: 8 }}>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  <Pressable
                    style={[styles.pillBtn, { backgroundColor: accent.soft, borderColor: accent.accent }]}
                    onPress={pickAvatar}
                  >
                    <Ionicons name="image-outline" size={14} color={accent.accent} />
                    <Text style={{ color: accent.accent, fontWeight: "700", fontSize: 12.5 }}>
                      {avatar ? "Đổi ảnh ca sĩ" : "Chọn ảnh 1:1"}
                    </Text>
                  </Pressable>
                  {avatar && (
                    <Pressable
                      style={[styles.pillBtn, { backgroundColor: "rgba(255,92,114,0.14)", borderColor: "rgba(255,92,114,0.3)" }]}
                      onPress={() => setAvatar(null)}
                    >
                      <Text style={{ color: "#ff5c72", fontWeight: "700", fontSize: 12.5 }}>Gỡ ảnh</Text>
                    </Pressable>
                  )}
                </View>
                <Text style={{ color: surface.textMuted, fontSize: 11.5 }}>
                  Tự động cắt tỉ lệ vuông 1:1 cho ảnh đại diện nghệ sĩ
                </Text>
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: surface.textSec }]}>
                {isUnknown ? "Đặt tên ca sĩ cho các bài chưa rõ *" : "Tên ca sĩ / Nghệ sĩ *"}
              </Text>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: surface.surface, borderColor: surface.border, color: surface.text },
                ]}
                value={newName}
                onChangeText={setNewName}
                placeholder="Nhập tên ca sĩ..."
                placeholderTextColor={surface.textMuted}
              />
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: surface.textSec }]}>
                Thể loại gắn thêm cho bài hát (cách nhau dấu phẩy)
              </Text>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: surface.surface, borderColor: surface.border, color: surface.text },
                ]}
                value={genresText}
                onChangeText={setGenresText}
                placeholder="V-Pop, Ballad, Indie..."
                placeholderTextColor={surface.textMuted}
              />
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: surface.textSec }]}>Tiểu sử / Ghi chú</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface,
                    borderColor: surface.border,
                    color: surface.text,
                    minHeight: 72,
                    textAlignVertical: "top",
                  },
                ]}
                multiline
                value={bio}
                onChangeText={setBio}
                placeholder="Ghi chú ngắn gọn về ca sĩ..."
                placeholderTextColor={surface.textMuted}
              />
            </View>

            {avatar && (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <Text style={{ color: surface.textSec, fontSize: 13, flex: 1 }}>
                  Dùng ảnh này làm bìa cho các bài hát chưa có ảnh bìa của ca sĩ
                </Text>
                <Switch
                  value={applyToMissing}
                  onValueChange={setApplyToMissing}
                  trackColor={{ false: surface.surface, true: accent.accent }}
                />
              </View>
            )}

            <View style={[styles.infoBox, { backgroundColor: accent.soft, borderColor: accent.accent }]}>
              <Ionicons name="save-outline" size={16} color={accent.accent} />
              <Text style={{ color: surface.text, fontSize: 12, flex: 1, lineHeight: 17 }}>
                Tên ca sĩ & thể loại sẽ được ghi trực tiếp vào thẻ ID3v2.3 của toàn bộ {artist.songCount} tệp .mp3 liên quan.
              </Text>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              style={[styles.btn, { backgroundColor: surface.surface, borderColor: surface.border }]}
              disabled={saving}
              onPress={onClose}
            >
              <Text style={{ color: surface.text, fontWeight: "700" }}>Hủy</Text>
            </Pressable>
            <Pressable
              style={[
                styles.btn,
                {
                  backgroundColor: newName.trim() ? accent.accent : surface.surface,
                  borderColor: "transparent",
                  flex: 1.5,
                },
              ]}
              disabled={saving || !newName.trim()}
              onPress={handleSave}
            >
              <Text style={{ color: newName.trim() ? "#fff" : surface.textMuted, fontWeight: "800" }}>
                {saving ? "Đang lưu vào tệp..." : "Lưu vào tệp bài hát"}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(5,6,12,0.68)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "88%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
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
    marginBottom: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  title: { fontSize: 18, fontWeight: "800" },
  iconBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.28)",
  },
  avatarImg: { width: "100%", height: "100%" },
  avatarInitial: { color: "#fff", fontSize: 26, fontWeight: "800" },
  pillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  label: { fontSize: 12.5, fontWeight: "700" },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14.5,
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    marginTop: 10,
  },
  btn: {
    flex: 1,
    height: 46,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
