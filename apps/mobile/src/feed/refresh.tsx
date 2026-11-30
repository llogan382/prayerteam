import { type FlatListProps, RefreshControl } from "react-native";

// How the feed's cards are refreshed: pull to refresh on iOS and Android.
// The web has no pull gesture, so refresh.web.tsx shows a Refresh row
// instead (#17, #26). Metro picks the file per platform; both fill one of
// these two slots of the cards' FlatList.
export type RefreshListProps = Pick<FlatListProps<unknown>, "refreshControl" | "ListHeaderComponent">;

export interface RefreshProps {
  refreshing: boolean;
  onRefresh: () => void;
}

export function refreshProps({ refreshing, onRefresh }: RefreshProps): RefreshListProps {
  return { refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> };
}
