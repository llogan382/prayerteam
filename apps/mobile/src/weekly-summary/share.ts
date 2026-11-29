import * as Clipboard from "expo-clipboard";
import { Platform, Share } from "react-native";

// Getting a Weekly Summary out of the app (#52), for a Church Admin to send
// it themselves.

export function copySummary(text: string): Promise<boolean> {
  return Clipboard.setStringAsync(text);
}

// The web saves the API's .txt attachment, named by the server; native
// apps have no downloads folder, so they open the share sheet instead.
export async function downloadSummary(teamId: string, text: string): Promise<void> {
  if (Platform.OS !== "web") {
    await Share.share({ message: text });
    return;
  }
  const link = document.createElement("a");
  link.href = `/api/teams/${teamId}/weekly-summary?download=1`;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}
