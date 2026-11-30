import { createContext, type ReactNode, useContext, useState } from "react";
// eslint-disable-next-line no-restricted-imports -- the one place Alert belongs: this is the shared confirm dialog
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";

// Asking before a step such as Blocking someone: Alert on native, and an
// in-page dialog on the web, where React Native Web has no Alert (#17).
interface ConfirmOptions {
  title: string;
  message?: string;
  confirm: string;
  onConfirm: () => void;
}

const ConfirmContext = createContext<(options: ConfirmOptions) => void>(() => {});
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<ConfirmOptions>();
  function confirm(options: ConfirmOptions) {
    if (Platform.OS !== "web") {
      Alert.alert(options.title, options.message, [
        { text: "Cancel", style: "cancel" },
        { text: options.confirm, style: "destructive", onPress: options.onConfirm },
      ]);
      return;
    }
    setOpen(options);
  }
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal transparent visible={open !== undefined} animationType="fade" onRequestClose={() => setOpen(undefined)}>
        <View style={styles.backdrop}>
          <View testID="confirm-dialog" accessibilityRole="alert" style={styles.dialog}>
            <Text style={styles.title}>{open?.title}</Text>
            {open?.message ? <Text style={styles.message}>{open.message}</Text> : null}
            <View style={styles.buttons}>
              <Pressable
                testID="confirm-cancel"
                accessibilityRole="button"
                onPress={() => setOpen(undefined)}
                style={styles.button}
              >
                <Text style={styles.cancel}>Cancel</Text>
              </Pressable>
              <Pressable
                testID="confirm-ok"
                accessibilityRole="button"
                onPress={() => {
                  open?.onConfirm();
                  setOpen(undefined);
                }}
                style={[styles.button, styles.destructive]}
              >
                <Text style={styles.ok}>{open?.confirm}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ConfirmContext.Provider>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  dialog: { width: "100%", maxWidth: 380, borderRadius: 16, backgroundColor: "white", padding: 20 },
  title: { fontSize: 18, fontWeight: "600", color: "#1c1917" },
  message: { marginTop: 8, color: "#57534e" },
  buttons: { marginTop: 20, flexDirection: "row", justifyContent: "flex-end", gap: 12 },
  button: { borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8 },
  destructive: { backgroundColor: "#dc2626" },
  cancel: { fontWeight: "500", color: "#57534e" },
  ok: { fontWeight: "500", color: "white" },
});
