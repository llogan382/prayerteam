import { termsVersion } from "@prayerteam/domain";
import { Body, Screen, TextLink, Title } from "../ui";

// The terms of use (#6, #43). Their text is written separately; this page
// is where the invite page's link goes.
export default function Terms() {
  return (
    <Screen testID="terms">
      <Title>Terms of use</Title>
      <Body testID="terms-version">Version {termsVersion}</Body>
      <Body>The full terms of use will be published here before launch.</Body>
      <TextLink testID="terms-back" back href="/">
        Back
      </TextLink>
    </Screen>
  );
}
