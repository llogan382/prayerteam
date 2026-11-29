import { Stack } from "expo-router";

// A navigator for the group, so the root layout can guard it as one route.
export default function GroupLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
