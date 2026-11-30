import { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { Button, Notice } from "../ui";
import { copySummary, downloadSummary } from "./share";

// A loaded Weekly Summary (#52): the text, selectable, with Copy and
// Download.
export function SummaryText({ teamId, text }: { teamId: string; text: string }) {
  const [copied, setCopied] = useState<boolean>();
  return (
    <>
      <ScrollView style={styles.box}>
        <Text testID="weekly-summary-text" selectable style={styles.text}>
          {text}
        </Text>
      </ScrollView>
      <Button testID="weekly-summary-copy" label="Copy" onPress={() => void copySummary(text).then(setCopied)} />
      <Button testID="weekly-summary-download" label="Download" onPress={() => void downloadSummary(teamId, text)} />
      {copied === undefined ? null : (
        <Notice testID="weekly-summary-copied" tone={copied ? "success" : "error"}>
          {copied
            ? "Copied. Paste it into an email or a message."
            : "Couldn't copy it. Select the text and copy it instead."}
        </Notice>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, borderWidth: 1, borderColor: "#e7e5e4", borderRadius: 8, backgroundColor: "white", padding: 12 },
  text: { fontFamily: "monospace", fontSize: 14, color: "#1c1917" },
});
