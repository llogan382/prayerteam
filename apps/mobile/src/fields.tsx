import { StyleSheet, Text, TextInput, type TextInputProps, View } from "react-native";

// Text inputs with their labels, shared by the screens like ui.tsx.

const errorColor = "#b3261e";

// Free text, one line or several, with its error underneath: from the
// shared schema or the API's `errors`.
export function TextField({
  testID,
  label,
  value,
  onChangeText,
  multiline = false,
  keyboard,
  placeholder,
  error,
}: {
  testID: string;
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  multiline?: boolean;
  // Someone else's email address: the email keyboard, without autofill
  // offering the viewer's own.
  keyboard?: "email";
  placeholder?: string;
  error?: string | undefined;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        multiline={multiline}
        {...(keyboard === "email" && {
          keyboardType: "email-address",
          autoCapitalize: "none",
          autoCorrect: false,
          autoComplete: "off",
        })}
        style={[styles.input, multiline && styles.multiline]}
      />
      {error ? (
        <Text testID={`${testID}-error`} accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

type FieldKind = "email" | "current-password" | "new-password";

// What each kind of credential field tells the keyboard and autofill.
const fieldKinds: Record<FieldKind, TextInputProps> = {
  email: { keyboardType: "email-address", autoComplete: "email", textContentType: "emailAddress" },
  "current-password": { secureTextEntry: true, autoComplete: "current-password", textContentType: "password" },
  "new-password": { secureTextEntry: true, autoComplete: "new-password", textContentType: "newPassword" },
};

interface FieldProps {
  testID: string;
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  kind: FieldKind;
  onSubmitEditing?: () => void;
}

// An email address or password.
export function Field({ testID, label, value, onChangeText, kind, onSubmitEditing }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmitEditing}
        autoCapitalize="none"
        autoCorrect={false}
        {...fieldKinds[kind]}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 4 },
  label: { fontSize: 14, fontWeight: "600" },
  input: { fontSize: 16, borderWidth: 1, borderColor: "#8a8a8a", borderRadius: 8, padding: 12 },
  multiline: { minHeight: 140, textAlignVertical: "top" },
  error: { fontSize: 16, color: errorColor },
});
