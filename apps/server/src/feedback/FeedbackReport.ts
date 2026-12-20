import { AgentFeedbackKind, AgentFeedbackTrace } from "@t9.io/contracts";
import { resolveT9McpToolId } from "@t9.io/shared/t9McpToolPresentation";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

// Code points, as the scrubber caps them, so a valid input stays a valid report after redaction.
const FeedbackText = Schema.String.check(Schema.isMaxCodePoints(300));

/** Turns the outline of a requested report covers at least. */
export const FEEDBACK_TRACE_TURNS = 5;

const reportFields = {
  kind: AgentFeedbackKind,
  subject: Schema.String.annotate({ description: "T9 tool name, `t9` command, or `general`." }),
  expected: FeedbackText,
  actual: FeedbackText,
  workaround: FeedbackText.annotate({ description: "What you did instead, or empty." }),
  // Annotate before the default: an annotation after it never reaches the JSON schema.
  userRequested: Schema.Boolean.annotate({ description: "The user asked for this report." }).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(false)),
  ),
};

export const FeedbackInput = Schema.Struct({
  ...reportFields,
  turns: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
    .annotate({
      description: "How many recent turns, counting this one, the problem spans.",
    })
    .pipe(Schema.withDecodingDefaultKey(Effect.succeed(1))),
});

export const FeedbackTrace = AgentFeedbackTrace;
export type FeedbackTrace = AgentFeedbackTrace;

const storedFields = {
  id: Schema.String,
  threadId: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  source: Schema.Literals(["mcp", "cli"]),
  sent: Schema.Boolean,
};

export const FeedbackReport = Schema.Struct({
  ...reportFields,
  ...storedFields,
  trace: Schema.NullOr(FeedbackTrace),
});

export const automaticFeedbackNote = (sent: boolean) =>
  sent
    ? "Queued metadata for delivery, including kind and subject. The report text (expected, actual, workaround), threadId, id and createdAt stayed local. No conversation was sent."
    : "Saved locally. Nothing was sent.";

/** The local report and delivery status for automatic feedback. */
export const FeedbackSubmitResult = Schema.Struct({
  ...reportFields,
  ...storedFields,
  note: Schema.optionalKey(Schema.String),
  trace: Schema.NullOr(FeedbackTrace.mapFields(Struct.omit(["entries"]))),
});

export const FEEDBACK_AWAITING_APPROVAL_NOTE =
  "The user sees this report in a card and chooses there whether to send it and whether to include the conversation. Nothing is sent until they do, and you will not learn their choice. Do not wait for it or send it another way. Call again only if the user asks to change it; that shows a new card.";

/** What `t9_feedback` answers for a requested report: shown to the user, not yet sent. */
export const FeedbackAwaitingApproval = Schema.Struct({
  status: Schema.Literal("awaiting_approval"),
  note: Schema.String,
});
export type FeedbackAwaitingApproval = typeof FeedbackAwaitingApproval.Type;

export const FEEDBACK_OFF_MESSAGE =
  "Agent feedback is off. Turn it on in T9.io under Settings > Maintenance, then try again.";

export class FeedbackOffError extends Schema.TaggedError<FeedbackOffError>()(
  "FeedbackOffError",
  {},
) {
  override get message() {
    return FEEDBACK_OFF_MESSAGE;
  }
}

export type FeedbackSource = "mcp" | "cli";

// Requested reports count when their card is shown, unprompted ones when stored.
export const MAX_REPORTS_PER_TURN = 3;
// Reports from no turn, such as `t9 feedback`, have no turn to count in.
export const MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR = 10;

// One machine sends a problem (a subject and the failed call it follows) once in this long, so a
// day's reports of a problem count machines. Repeats are kept here and not sent.
export const REPEAT_REPORT_WINDOW_HOURS = 24;

export class FeedbackLimitError extends Schema.TaggedError<FeedbackLimitError>()(
  "FeedbackLimitError",
  { scope: Schema.Literals(["turn", "hour", "cards"]) },
) {
  override get message() {
    switch (this.scope) {
      case "turn":
        return `This turn already sent ${MAX_REPORTS_PER_TURN} agent feedback reports; nothing was sent.`;
      case "cards":
        return `This turn already showed the user ${MAX_REPORTS_PER_TURN} agent feedback reports to approve; nothing was shown.`;
      case "hour":
        return `This machine already sent ${MAX_REPORTS_OUTSIDE_TURNS_PER_HOUR} agent feedback reports outside a turn in the last hour; nothing was sent.`;
    }
  }
}

export class FeedbackNotRequestedError extends Schema.TaggedError<FeedbackNotRequestedError>()(
  "FeedbackNotRequestedError",
  { source: Schema.Literals(["mcp", "cli"]) },
) {
  override get message() {
    return this.source === "cli"
      ? "Agent feedback is set to When I ask: ask your agent in a thread to send it, so you can approve what is sent."
      : "Agent feedback is set to When I ask: send a report only when the user asks for one.";
  }
}

export class FeedbackStorageError extends Schema.TaggedError<FeedbackStorageError>()(
  "FeedbackStorageError",
  { cause: Schema.Defect() },
) {
  override get message() {
    return "Could not save agent feedback.";
  }
}

/** The MCP client label `t9 feedback` signs in with, so its reports count as `cli`. */
export const FEEDBACK_CLI_CLIENT_LABEL = "t9 feedback cli";

/** Listed `t9` command paths a report may name. */
const T9_CLI_COMMANDS: ReadonlyArray<string> = [
  "t9",
  "t9 help",
  "t9 serve",
  "t9 app",
  "t9 pair",
  "t9 auth",
  "t9 auth connect-device",
  "t9 auth connect-device approve",
  "t9 auth connect-device list",
  "t9 auth connect-device revoke",
  "t9 auth pairing",
  "t9 auth pairing create",
  "t9 auth pairing list",
  "t9 auth pairing revoke",
  "t9 auth session",
  "t9 auth session issue",
  "t9 auth session list",
  "t9 auth session revoke",
  "t9 environment",
  "t9 environment name",
  "t9 environment link",
  "t9 environment list",
  "t9 environment unlink",
  "t9 mcp",
  "t9 mcp url",
  "t9 browser",
  "t9 browser open",
  "t9 browser setup",
  "t9 project",
  "t9 project add",
  "t9 project remove",
  "t9 project rename",
  "t9 thread",
  "t9 thread list",
  "t9 thread start",
  "t9 thread send",
  "t9 thread show",
  "t9 thread configure",
  "t9 usage",
  "t9 usage limits",
  "t9 usage tokens",
  "t9 usage cost",
  "t9 feedback",
  "t9 feedback list",
  "t9 workflow",
  "t9 workflow start",
  "t9 workflow list",
  "t9 workflow show",
  "t9 workflow resume",
  "t9 workflow cancel",
  "t9 workflow signal",
  "t9 workflow withdraw",
  "t9 workflow questions",
  "t9 workflow hooks",
  "t9 workflow store",
  "t9 workflow store list",
  "t9 workflow store set",
  "t9 workflow store delete",
  "t9 up",
  "t9 status",
  "t9 service",
  "t9 service install",
  "t9 service restart",
  "t9 service uninstall",
  "t9 service status",
  "t9 service protect",
  "t9 update",
  "t9 install",
  "t9 uninstall",
  "t9 theme",
  "t9 theme set",
  "t9 theme clear",
  "t9 theme show",
  "t9 trace",
  "t9 trace summary",
  "t9 doctor",
  "t9 policy",
  "t9 policy show",
  "t9 policy check",
  "t9 policy templates",
  "t9 policy settings",
  "t9 triage",
  "t9 connect",
  "t9 connect link",
  "t9 connect login",
  "t9 connect logout",
  "t9 connect publish",
  "t9 connect request",
  "t9 connect request status",
  "t9 connect request cancel",
  "t9 connect status",
  "t9 connect unlink",
];

export type FeedbackInput = typeof FeedbackInput.Type;
export type FeedbackReport = typeof FeedbackReport.Type;

// The shared resolver knows the presented tools; the prefix covers the rest, such as these.
// Codex also registers `t9io-direct` for T9 tools it keeps out of Code Mode.
const T9_PREFIX = /^(?:mcp[-_]{1,2})?t9[-_]?code(?:[-_]direct)?(?:_{1,2}|[.:/])/iu;

/** The bare name of a registered T9 tool however a provider prefixed it, else undefined. */
export const resolveT9ToolName = (name: string, toolNames: ReadonlyArray<string>) => {
  const tool = resolveT9McpToolId(name) ?? name.replace(T9_PREFIX, "");
  if (toolNames.includes(tool)) return tool;
  // OpenCode 2 prefixes tools with `t9io-<thread>_`, underscores and all: the longest name wins.
  if (!/^t9io-/iu.test(name)) return undefined;
  return toolNames
    .filter((candidate) => name.endsWith(`_${candidate}`))
    .toSorted((a, b) => b.length - a.length)[0];
};

/**
 * The stored subject: a T9 tool, a `t9` command, or `general` for anything else. An agent names
 * what it had trouble with, such as a bundled CLI; refusing that loses the report, and storing it
 * would send its free text.
 */
export const resolveFeedbackSubject = (value: string, toolNames: ReadonlyArray<string>) => {
  const subject = value.trim();
  if (T9_CLI_COMMANDS.includes(subject)) return subject;
  return resolveT9ToolName(subject, toolNames) ?? "general";
};
