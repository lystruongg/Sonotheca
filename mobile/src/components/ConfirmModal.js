import React, { useEffect, useState } from "react";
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
  checkboxOption = null,
  onConfirm,
  onCancel,
  surface,
  accent,
}) {
  const [checked, setChecked] = useState(false);
  const [armedFinalConfirm, setArmedFinalConfirm] = useState(false);

  useEffect(() => {
    if (visible) {
      setChecked(false);
      setArmedFinalConfirm(false);
    }
  }, [visible, title]);

  const preview = items.slice(0, 4);
  const rest = items.length - preview.length;

  const handleConfirmPress = () => {
    if (checkboxOption && checked && !armedFinalConfirm) {
      setArmedFinalConfirm(true);
      return;
    }
    onConfirm?.({ deleteOriginalFiles: Boolean(checkboxOption && checked) });
  };

  const activeConfirmLabel =
    checkboxOption && checked
      ? armedFinalConfirm
        ? checkboxOption.finalConfirmLabel || "Tôi hiểu, xóa vĩnh viễn"
        : checkboxOption.confirmLabelWhenChecked || "Xóa + tệp gốc"
      : confirmLabel;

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
                  backgroundColor:
                    danger || checked ? "rgba(255, 92, 114, 0.16)" : accent.soft,
                },
              ]}
            >
              <Ionicons
                name={danger || checked ? "warning-outline" : "information-circle-outline"}
                size={22}
                color={danger || checked ? "#ff5c72" : accent.accent}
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
            <View
              style={[
                styles.listBox,
                { backgroundColor: surface.surface, borderColor: surface.border },
              ]}
            >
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

          {checkboxOption && (
            <View
              style={[
                styles.dangerOptBox,
                {
                  backgroundColor: checked ? "rgba(239, 59, 91, 0.1)" : surface.surface,
                  borderColor: checked ? "#ef3b5b" : surface.border,
                  opacity: checkboxOption.disabled ? 0.55 : 1,
                },
              ]}
            >
              <Pressable
                style={styles.dangerOptToggle}
                disabled={Boolean(checkboxOption.disabled)}
                onPress={() => {
                  setChecked((prev) => !prev);
                  setArmedFinalConfirm(false);
                }}
              >
                <View
                  style={[
                    styles.checkboxBox,
                    {
                      backgroundColor: checked ? "#ef3b5b" : "transparent",
                      borderColor: checked ? "#ef3b5b" : surface.textMuted,
                    },
                  ]}
                >
                  {checked && <Ionicons name="checkmark" size={13} color="#ffffff" />}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{
                      color: checked ? "#ef3b5b" : surface.text,
                      fontSize: 13,
                      fontWeight: "700",
                    }}
                  >
                    {checkboxOption.label}
                  </Text>
                  {!!(checkboxOption.disabled ? checkboxOption.disabledReason : checkboxOption.description) && (
                    <Text style={{ color: surface.textSec, fontSize: 11.5, lineHeight: 16 }}>
                      {checkboxOption.disabled ? checkboxOption.disabledReason : checkboxOption.description}
                    </Text>
                  )}
                </View>
              </Pressable>

              {checked && (
                <View style={styles.dangerWarnRow}>
                  <Ionicons name="alert-circle" size={15} color="#ef3b5b" style={{ marginTop: 1 }} />
                  <Text style={styles.dangerWarnText}>
                    {armedFinalConfirm
                      ? checkboxOption.armedWarning ||
                        "Xác nhận lần cuối: Chạm nút đỏ bên dưới để xóa vĩnh viễn tệp gốc ngay lập tức!"
                      : checkboxOption.warning ||
                        "Cảnh báo: Tệp âm thanh sẽ bị xóa vĩnh viễn khỏi bộ nhớ thiết bị và không thể khôi phục."}
                  </Text>
                </View>
              )}
            </View>
          )}

          <View style={styles.footer}>
            <Pressable
              style={[
                styles.btn,
                { backgroundColor: surface.surface, borderColor: surface.border },
              ]}
              onPress={() => {
                if (armedFinalConfirm) setArmedFinalConfirm(false);
                else onCancel?.();
              }}
            >
              <Text style={[styles.btnText, { color: surface.text }]}>
                {armedFinalConfirm ? "Quay lại" : cancelLabel}
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.btn,
                {
                  backgroundColor: armedFinalConfirm
                    ? "#be123c"
                    : danger || checked
                    ? "#ef3b5b"
                    : accent.accent,
                  borderColor: "transparent",
                },
              ]}
              onPress={handleConfirmPress}
            >
              <Text style={[styles.btnText, { color: "#ffffff" }]}>{activeConfirmLabel}</Text>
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
  dangerOptBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 11,
    gap: 9,
  },
  dangerOptToggle: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.8,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  dangerWarnRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    padding: 9,
    borderRadius: 10,
    backgroundColor: "rgba(239, 59, 91, 0.14)",
  },
  dangerWarnText: {
    flex: 1,
    color: "#ef3b5b",
    fontSize: 11.5,
    fontWeight: "700",
    lineHeight: 16.5,
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    marginTop: 2,
  },
  btn: {
    flex: 1,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  btnText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
});
