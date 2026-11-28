import { retryUnlessClientError } from "@prayerteam/api-client";
import { QueryClient } from "@tanstack/react-query";

// In-memory cache only: persistence waits for the offline decision (#31).
// Cleared on sign-out, so the next Account never sees the last one's data.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: retryUnlessClientError } },
});
