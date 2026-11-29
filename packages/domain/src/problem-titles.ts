import type { ProblemCode, ProblemStatus } from "./problem-catalogue.ts";

// The HTTP status phrase for every status in the catalogue, so the server
// and the client title a problem the same way.
export const statusTitles: Record<ProblemStatus<ProblemCode>, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  410: "Gone",
  413: "Payload Too Large",
  414: "URI Too Long",
  415: "Unsupported Media Type",
  422: "Unprocessable Content",
  426: "Upgrade Required",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
};
