import { Body, Screen, TextLink, Title } from "../ui";

// Any URL no route matches (#28). The web host answers every path with the
// app (ADR 0001), so a mistyped or stale link lands here, with a way home.
// Home is the Team feed, or sign-in for a signed-out Account.
export default function NotFound() {
  return (
    <Screen testID="not-found">
      <Title>Page not found</Title>
      <Body>This link doesn't go anywhere in the app. It may be mistyped, or out of date.</Body>
      <TextLink testID="not-found-home" href="/">
        Go home
      </TextLink>
    </Screen>
  );
}
