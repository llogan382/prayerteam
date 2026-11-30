import { Body, Screen, TextLink, Title } from "../ui";

// Any URL no route matches (#28), signed in or out: the web build sends
// every path to index.html, so a mistyped or outdated link lands here.
// Home is the Team feed, or sign-in for a signed-out visitor.
export default function NotFound() {
  return (
    <Screen testID="not-found">
      <Title>Page not found</Title>
      <Body>This link doesn't go anywhere in Prayer Team.</Body>
      <TextLink testID="not-found-home" href="/">
        Go home
      </TextLink>
    </Screen>
  );
}
