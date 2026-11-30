import { type Href, Link } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

// The few building blocks the screens share, so they look alike until
// there is a design system. Text inputs are in fields.tsx.

export function Screen({ testID, children }: { testID: string; children: ReactNode }) {
  return (
    <View testID={testID} style={styles.screen}>
      <View style={styles.column}>{children}</View>
    </View>
  );
}

export function Title({ testID, children }: { testID?: string; children: ReactNode }) {
  return (
    <Text testID={testID} accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
  );
}

export function Body({ testID, children }: { testID?: string; children: ReactNode }) {
  return (
    <Text testID={testID} style={styles.body}>
      {children}
    </Text>
  );
}

// A message after an action: what went wrong, or that it worked.
export function Notice({ testID, tone, children }: { testID: string; tone: "error" | "success"; children: ReactNode }) {
  return (
    <Text
      testID={testID}
      accessibilityRole="alert"
      style={[styles.notice, tone === "error" ? styles.error : styles.success]}
    >
      {children}
    </Text>
  );
}

export function Button({
  testID,
  label,
  onPress,
  busy = false,
}: {
  testID: string;
  label: string;
  onPress: () => void;
  busy?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={[styles.button, busy && styles.buttonBusy]}
    >
      {busy ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>{label}</Text>}
    </Pressable>
  );
}

// `back`: return to `href` if it is already on the stack, as "Back to"
// links do, rather than push another copy of it.
export function TextLink({
  testID,
  href,
  back = false,
  children,
}: {
  testID: string;
  href: Href;
  back?: boolean;
  children: ReactNode;
}) {
  return (
    <Link testID={testID} href={href} dismissTo={back} style={styles.link}>
      {children}
    </Link>
  );
}

export function Loading({ testID }: { testID: string }) {
  return (
    <View testID={testID} style={styles.screen}>
      <ActivityIndicator />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  column: { width: "100%", maxWidth: 400, gap: 16 },
  title: { fontSize: 28, fontWeight: "600" },
  body: { fontSize: 16, opacity: 0.8 },
  notice: { fontSize: 16 },
  error: { color: "#b3261e" },
  success: { color: "#1e6b34" },
  button: { alignItems: "center", paddingVertical: 12, borderRadius: 8, backgroundColor: "#2f5d8a" },
  buttonBusy: { opacity: 0.7 },
  buttonText: { color: "white", fontSize: 16, fontWeight: "600" },
  link: { fontSize: 16, color: "#2f5d8a", textDecorationLine: "underline" },
});
