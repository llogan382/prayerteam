import type { Page } from "@playwright/test";

// The titles of the Team feed's cards, top to bottom.
export const cardTitles = (page: Page) => page.getByTestId("feed-cards").getByTestId("prayer-request-card-title");
