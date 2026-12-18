import React from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import SonothecaLogo from "./SonothecaLogo";

function formatBytes(bytes) {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  return mb < 0.1 ? "<0.1 MB" : `${mb.toFixed(1)} MB`;
}

function formatDeletedAgo(ts) {
  if (!ts) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return "Vừa xóa";
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} ngày trước`;
}

export default function TrashModal({
  visible,
  trashItems = [],
  onRestoreItems,
  onRequestDeletePermanent,
  onRequestEmptyTrash,
  onClose,
  surface,
  accent,
}) {
  const totalBytes = trashItems.reduce((sum, i) => sum + (i.size || 0), 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: surface.elevated, borderColor: surface.border }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.handle, { backgroundColor: surface.border }]} />

          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: surface.text }]}>Thùng rác Sonotheca</Text>
              <Text style={{ color: surface.textSec, fontSize: 12, marginTop: 2 }}>
                {trashItems.length > 0
                  ? `${trashItems.length} bài hát${
                      totalBytes > 0 ? ` • ${formatBytes(totalBytes)}` : ""
                    } • Tự động giữ 30 ngày`
                  : "Các bài hát bạn xóa được giữ an toàn tại đây 30 ngày"}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.iconBtn}>
              <Ionicons name="close" size={22} color={surface.textSec} />
            </Pressable>
          </View>

          {trashItems.length > 0 && (
            <View style={styles.actionsBar}>
              <Pressable
                style={[styles.actionBtn, { backgroundColor: accent.soft, borderColor: accent.accent }]}
                onPress={() => onRestoreItems?.(trashItems.map((i) => i.id))}
              >
                <Ionicons name="refresh" size={14} color={accent.accent} />
                <Text style={{ color: accent.accent, fontWeight: "700", fontSize: 12.5 }}>
                  Khôi phục tất cả ({trashItems.length})
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.actionBtn,
                  { backgroundColor: "rgba(239, 59, 91, 0.12)", borderColor: "rgba(239, 59, 91, 0.35)" },
                ]}
                onPress={() => onRequestEmptyTrash?.()}
              >
                <Ionicons name="trash-outline" size={14} color="#ef3b5b" />
                <Text style={{ color: "#ef3b5b", fontWeight: "700", fontSize: 12.5 }}>
                  Dọn sạch
                </Text>
              </Pressable>
            </View>
          )}

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingBottom: 18 }}
          >
            {trashItems.length === 0 ? (
              <View style={styles.emptyBox}>
                <View style={[styles.emptyIcon, { backgroundColor: accent.soft }]}>
                  <Ionicons name="trash-outline" size={30} color={accent.accent} />
                </View>
                <Text style={{ color: surface.text, fontWeight: "800", fontSize: 15 }}>
                  Thùng rác đang trống
                </Text>
                <Text style={{ color: surface.textSec, fontSize: 12.5, textAlign: "center", lineHeight: 18 }}>
                  Khi bạn xóa bài hát khỏi thư viện, bài hát cùng tệp âm thanh vẫn được giữ tại đây để khôi phục bất cứ lúc nào.
                </Text>
              </View>
            ) : (
              trashItems.map((item) => {
                const title = item.metadata?.title || item.name?.replace(/\.[^/.]+$/, "") || "Không rõ";
                const sizeStr = formatBytes(item.size || 0);
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.row,
                      { backgroundColor: surface.surface, borderColor: surface.border },
                    ]}
                  >
                    <View style={[styles.art, { backgroundColor: accent.accent }]}>
                      {item.metadata?.picture ? (
                        <Image source={{ uri: item.metadata.picture }} style={styles.coverImg} />
                      ) : (
                        <SonothecaLogo size={20} />
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ color: surface.text, fontWeight: "700", fontSize: 13.5 }}>
                        {title}
                      </Text>
                      <Text numberOfLines={1} style={{ color: surface.textSec, fontSize: 11.5, marginTop: 2 }}>
                        {item.metadata?.artist || "Nghệ sĩ chưa rõ"}
                        {sizeStr ? ` • ${sizeStr}` : ""}
                        {item.deletedAt ? ` • ${formatDeletedAgo(item.deletedAt)}` : ""}
                      </Text>
                    </View>
                    <Pressable
                      style={[styles.restoreBtn, { backgroundColor: surface.elevated, borderColor: surface.border }]}
                      onPress={() => onRestoreItems?.([item.id])}
                    >
                      <Text style={{ color: surface.text, fontSize: 11.5, fontWeight: "700" }}>
                        Khôi phục
                      </Text>
                    </Pressable>
                    <Pressable
                      style={styles.delIconBtn}
                      onPress={() => onRequestDeletePermanent?.([item.id])}
                    >
                      <Ionicons name="trash-outline" size={16} color="#ef3b5b" />
                    </Pressable>
                  </View>
                );
              })
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(5,6,12,0.65)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "82%",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 24,
    gap: 12,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
  },
  iconBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  actionsBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  emptyBox: {
    paddingVertical: 32,
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 9,
  },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  art: {
    width: 42,
    height: 42,
    borderRadius: 10,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  coverImg: {
    width: "100%",
    height: "100%",
  },
  restoreBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  delIconBtn: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
});
