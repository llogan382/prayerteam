// Request logging that never writes an invite token (#43): it travels in
// the path of /api/email-invites/by-token/<token>/..., so the logged URL
// masks that segment.
import type { FastifyRequest, FastifyServerOptions } from "fastify";

function redactUrl(url: string): string {
  return url.replace(/(\/by-token\/)[^/?#]+/, "$1[redacted]");
}

// Fastify's own request serializer, with the URL redacted.
function serializeRequest(request: FastifyRequest) {
  return {
    method: request.method,
    url: redactUrl(request.url),
    host: request.host,
    remoteAddress: request.ip,
    remotePort: request.socket?.remotePort,
  };
}

export function redactingLogger(logger: FastifyServerOptions["logger"]): FastifyServerOptions["logger"] {
  if (!logger) return logger;
  const options = logger === true ? {} : logger;
  return { ...options, serializers: { ...options.serializers, req: serializeRequest } };
}
