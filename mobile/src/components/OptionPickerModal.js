import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

/**
 * Mobile bottom-sheet selector supporting both single-pick and multi-tag + custom entry.
 * Never gets clipped on any phone screen!
 */
export default function OptionPickerModal({
  visible,
  title,
  options = [],
  multiple = false,
  allowCustom = false,
  selectedValue = "",
  selectedValues = [],
  onSelectSingle,
  onChangeMultiple,
  onClose,
  surface,
  accent,
}) {
  const [query, setQuery] = useState("");

  const normalized = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === "string" ? { value: opt, label: opt } : opt
      ),
    [options]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalized;
    return normalized.filter((o) => o.label.toLowerCase().includes(q));
  }, [normalized, query]);

  const handleAddCustom = () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    if (multiple) {
      const exists = selectedValues.some((v) => v.toLowerCase() === trimmed.toLowerCase());
      if (!exists) onChangeMultiple?.([...selectedValues, trimmed]);
      setQuery("");
    } else {
      onSelectSingle?.(trimmed);
      setQuery("");
      onClose();
    }
  };

  const toggleMulti = (val) => {
    const exists = selectedValues.some((v) => v.toLowerCase() === val.toLowerCase());
    if (exists) {
      onChangeMultiple?.(selectedValues.filter((v) => v.toLowerCase() !== val.toLowerCase()));
    } else {
      onChangeMultiple?.([...selectedValues, val]);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            { backgroundColor: surface.elevated, borderColor: surface.border },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.handle, { backgroundColor: surface.border }]} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: surface.text }]}>{title}</Text>
            <Pressable onPress={onClose} style={styles.doneBtn}>
              <Text style={{ color: accent.accent, fontWeight: "700", fontSize: 14 }}>Xong</Text>
            </Pressable>
          </View>

          {allowCustom && (
            <View style={styles.inputRow}>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface,
                    borderColor: surface.border,
                    color: surface.text,
                  },
                ]}
                placeholder="Tìm hoặc nhập giá trị mới..."
                placeholderTextColor={surface.textMuted}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={handleAddCustom}
              />
              {query.trim().length > 0 && (
                <Pressable
                  style={[styles.addBtn, { backgroundColor: accent.accent }]}
                  onPress={handleAddCustom}
                >
                  <Ionicons name="add" size={20} color="#fff" />
                </Pressable>
              )}
            </View>
          )}

          {multiple && selectedValues.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {selectedValues.map((val) => (
                <Pressable
                  key={val}
                  style={[
                    styles.chip,
                    { backgroundColor: accent.soft, borderColor: accent.accent },
                  ]}
                  onPress={() => toggleMulti(val)}
                >
                  <Text style={[styles.chipText, { color: accent.accent }]}>{val}</Text>
                  <Ionicons name="close" size={14} color={accent.accent} />
                </Pressable>
              ))}
            </ScrollView>
          )}

          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {filtered.length === 0 ? (
              <Text style={[styles.empty, { color: surface.textMuted }]}>
                {allowCustom ? "Nhấn + để thêm mục mới" : "Không có mục nào"}
              </Text>
            ) : (
              filtered.map((opt) => {
                const isSelected = multiple
                  ? selectedValues.some((v) => v.toLowerCase() === String(opt.value).toLowerCase())
                  : String(opt.value) === String(selectedValue);
                return (
                  <Pressable
                    key={String(opt.value)}
                    style={[
                      styles.row,
                      isSelected && { backgroundColor: accent.soft },
                    ]}
                    onPress={() => {
                      if (multiple) {
                        toggleMulti(String(opt.value));
                      } else {
                        onSelectSingle?.(opt.value);
                        onClose();
                      }
                    }}
                  >
                    <Text
                      style={[
                        styles.rowText,
                        { color: isSelected ? accent.accent : surface.text },
                        isSelected && { fontWeight: "700" },
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {isSelected && (
                      <Ionicons name="checkmark" size={18} color={accent.accent} />
                    )}
                  </Pressable>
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
    maxHeight: "76%",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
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
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontSize: 17,
    fontWeight: "800",
  },
  doneBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  inputRow: {
    flexDirection: "row",
    gap: 8,
  },
  input: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  list: {
    maxHeight: 310,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  rowText: {
    fontSize: 15,
    fontWeight: "500",
  },
  empty: {
    textAlign: "center",
    paddingVertical: 24,
    fontSize: 13.5,
  },
});
