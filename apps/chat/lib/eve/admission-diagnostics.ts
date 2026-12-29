import { ClientError } from "eve/client";

interface AdmissionContext {
  readonly stage: string;
  readonly branchId?: string;
  readonly sessionId?: string;
  readonly state?: string;
  readonly cursor?: number;
  readonly streamLength?: number;
}

class AdmissionError extends Error {
  override name = "AdmissionError";
  readonly context: AdmissionContext;

  constructor(context: AdmissionContext, cause: unknown) {
    const message = cause instanceof Error ? cause.message : cause;
    super(typeof message === "string" ? message : context.stage, { cause });
    this.context = context;
  }
}

const workerCodes = new Set([
  "unauthorized",
  "forbidden",
  "info_forbidden",
  "eve_production_auth_not_configured",
  "rate_limited",
  "request_rejected",
  "session_stranded",
  "session_expired",
  "descendant_unavailable",
  "cycle",
  "unsupported",
  "session_version_unsupported",
  "invalid_stream_response",
  "http_error",
  "session_not_active",
  "session_not_ready",
]);
const infrastructureCode =
  /^(?:[A-Z0-9]{5}|CONNECT_TIMEOUT|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR_CONNECT_TIMEOUT)$/u;

// A driver error can include SQL parameters, and ClientError carries headers
// and the entire response. Only project known diagnostic fields from causes.
const failureCode = (error: unknown) => {
  let cause = error;
  for (let depth = 0; depth < 4 && cause instanceof Error; depth += 1) {
    // Node fetch nests this error under TypeError and EVE's stream error.
    // Keep redirect targets and gateway credentials out of the log.
    if (cause.message === "unexpected redirect") {
      return { errorType: cause.name, code: "redirect_refused" };
    }
    if (cause instanceof ClientError) {
      return {
        errorType: "ClientError",
        status: cause.status,
        code: workerCodes.has(cause.code) ? cause.code : "unknown",
      };
    }
    if (
      "code" in cause &&
      typeof cause.code === "string" &&
      infrastructureCode.test(cause.code)
    ) {
      return { errorType: cause.name, code: cause.code };
    }
    ({ cause } = cause);
  }
  return { errorType: error instanceof Error ? error.name : "unknown" };
};

const admissionErrorDetails = (error: unknown, stage: string) =>
  error instanceof AdmissionError
    ? {
        ...error.context,
        ...failureCode(error.cause instanceof Error ? error.cause : error),
      }
    : { stage, ...failureCode(error) };

export { AdmissionError, admissionErrorDetails };
