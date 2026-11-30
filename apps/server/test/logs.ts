import { Writable } from "node:stream";

// The app's log lines, parsed, for checking what reached the server log.
export function captureLogs() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      lines.push(
        ...String(chunk)
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line)),
      );
      done();
    },
  });
  return { lines, logger: { level: "error", stream } };
}
