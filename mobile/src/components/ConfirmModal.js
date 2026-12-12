import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export default function ConfirmModal({
  visible,
  title,
  message,
  items = [],
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  danger = true,
  onConfirm,
  onCancel,
  surface,
  accent,
}) {
  const preview = items.slice(0, 4);
  const rest = items.length - preview.length;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable
          style={[
            styles.card,
            { backgroundColor: surface.elevated, borderColor: surface.border },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.header}>
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: danger ? "rgba(255, 92, 114, 0.16)" : accent.soft,
                },
              ]}
            >
              <Ionicons
                name={danger ? "warning-outline" : "information-circle-outline"}
                size={22}
                color={danger ? "#ff5c72" : accent.accent}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: surface.text }]}>{title}</Text>
              {!!message && (
                <Text style={[styles.message, { color: surface.textSec }]}>{message}</Text>
              )}
            </View>
          </View>

          {preview.length > 0 && (
            <View style={[styles.listBox, { backgroundColor: surface.surface, borderColor: surface.border }]}>
              {preview.map((item, idx) => (
                <Text
                  key={idx}
                  numberOfLines={1}
                  style={[styles.listItem, { color: surface.text }]}
                >
                  • {item}
                </Text>
              ))}
              {rest > 0 && (
                <Text style={[styles.listMore, { color: surface.textMuted }]}>
                  và {rest} mục khác...
                </Text>
              )}
            </View>
          )}

          <View style={styles.footer}>
            <Pressable
              style={[styles.btn, { backgroundColor: surface.surface, borderColor: surface.border }]}
              onPress={onCancel}
            >
              <Text style={[styles.btnText, { color: surface.text }]}>{cancelLabel}</Text>
            </Pressable>

            <Pressable
              style={[
                styles.btn,
                {
                  backgroundColor: danger ? "#ef3b5b" : accent.accent,
                  borderColor: "transparent",
                },
              ]}
              onPress={onConfirm}
            >
              <Text style={[styles.btnText, { color: "#ffffff" }]}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(5,6,12,0.68)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 17,
    fontWeight: "800",
  },
  message: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 4,
  },
  listBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  listItem: {
    fontSize: 13,
    fontWeight: "600",
  },
  listMore: {
    fontSize: 12,
    marginTop: 2,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 4,
  },
  btn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
  },
  btnText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
});
