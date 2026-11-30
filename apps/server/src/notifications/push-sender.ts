// Sending pushes (#22): through Expo Push Service only, with its access
// token (enhanced push security). Tests use a recording fake
// (test/notifications.ts). A message carries who did what and where, never
// what anyone wrote, plus ids for the deep link.

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  badge: number;
  data: { notificationId: string; prayerRequestId: string | null };
}

// Expo's answer per message: a ticket to check the receipt for later, or
// an error such as DeviceNotRegistered.
export type PushTicket = { status: "ok"; id: string } | { status: "error"; error: string | undefined };
export type PushReceipt = { status: "ok" } | { status: "error"; error: string | undefined };

export interface PushSender {
  // One ticket per message, in order.
  send(messages: readonly PushMessage[]): Promise<PushTicket[]>;
  receipts(ticketIds: readonly string[]): Promise<Record<string, PushReceipt>>;
}

const expoApi = "https://exp.host/--/api/v2/push";

interface ExpoError {
  status: "error";
  message?: string;
  details?: { error?: string };
}

export function expoPushSender(accessToken: string): PushSender {
  async function call<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(`${expoApi}/${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Expo push ${path} answered ${response.status}`);
    return ((await response.json()) as { data: T }).data;
  }
  return {
    async send(messages) {
      const tickets = await call<({ status: "ok"; id: string } | ExpoError)[]>(
        "send",
        messages.map((message) => ({ ...message, sound: "default" })),
      );
      return tickets.map((ticket) =>
        ticket.status === "ok" ? ticket : { status: "error", error: ticket.details?.error },
      );
    },
    async receipts(ticketIds) {
      const receipts = await call<Record<string, { status: "ok" } | ExpoError>>("getReceipts", { ids: ticketIds });
      return Object.fromEntries(
        Object.entries(receipts).map(([id, receipt]) => [
          id,
          receipt.status === "ok" ? receipt : { status: "error", error: receipt.details?.error },
        ]),
      );
    },
  };
}

// Local development and Playwright, with no Expo access token: nothing is
// sent, and each ticket says so, which the send job logs.
export function unconfiguredPushSender(): PushSender {
  return {
    async send(messages) {
      return messages.map(() => ({ status: "error", error: "NoAccessToken" }));
    },
    async receipts() {
      return {};
    },
  };
}
