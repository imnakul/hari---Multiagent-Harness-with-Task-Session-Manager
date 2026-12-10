import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";
import {
  modelEffortSetting,
  modelsFor,
  type AgentModel,
} from "../../sessions/model/models";
import type { HarnessId, Session } from "../../sessions/model/session";
import {
  providerAccounts,
  supportsAccountProfiles,
} from "../../providers/model/providerAccounts";
import {
  asideHistory,
  asidePrompt,
  classifyAsideRequest,
  parseAsideRequest,
  promptWithHistory,
  unseenExchanges,
  type AsideExchange,
  type AsideRequest,
  type AsideWork,
} from "../model/asideRequest";
import {
  asideEffort,
  asideProviders,
  parseAsideModelId,
  type AsideAccount,
  type AsideHarness,
} from "../model/asideModels";
import {
  conversationKey,
  findAsideChat,
  findConversation,
  rememberAsideChat,
  rememberConversation,
} from "../model/asideConversations";
import { asideResumeExited, asideTurnArrived, type ResumeExit } from "../model/asideResume";
import { NEW_CURSOR, replyProgress, type ReplyCursor } from "../model/asideReply";
import { asideChunk, asideCompletion } from "../model/asideStream";

/** A file the user attached in Aside, in base64, as the phone sends them. */
export type AsideFile = { name: string; mimeType: string; data: string };

/** A new session for an Aside chat, in the CLI project. */
export type AsideStart = {
  sessionId: string;
  harness: HarnessId;
  model: string;
  modelSettings: Record<string, string>;
  /** The account the Aside model names; otherwise the project's selected one. */
  providerAccountId?: string;
  text: string;
  files: AsideFile[];
  requestId: string;
};

type Options = {
  sessions: readonly Session[];
  /** Harnesses offered to Aside; usually the installed ones. */
  harnesses: readonly AsideHarness[];
  start: (start: AsideStart) => Promise<void>;
  /** Sends to an existing session; throws when it is gone or cannot take it. */
  send: (sessionId: string, text: string, requestId: string, files: AsideFile[]) => Promise<void>;
  stop: (sessionId: string) => void;
};

/** `session` is Aside's chat ID (`x-session-affinity`), checked by the Rust side. */
type RequestEvent = { id: string; stream: boolean; body: unknown; session?: unknown };

type Turn = {
  sessionId: string;
  requestId: string;
  cursor: ReplyCursor;
  startedAt: number;
  reply: Reply;
  /** Said once that the message waits behind the session's running turn. */
  queuedNoted?: boolean;
};

/** How long a turn may take to start before Aside is told it failed. */
const START_LIMIT_MS = 90_000;
/** Aside's memory prompts ask for exactly this when there is nothing to record. */
const MEMORY_ANSWER = "NONE";
const QUEUED_STEP = "Waiting for the chat's current turn to finish in MonoCode";
const DREAM_ANSWER = "No changes.";
/**
 * An agent in an Aside chat that runs `aside exec` without `-m` gets Aside's
 * default model, often a Hari one, so the chat comes back here as a new chat
 * and can fan out into many sessions.
 */
const LOOP_ANSWER =
  "Hari didn't run this chat: it arrived while another Hari chat was working and wasn't sent from the Aside side panel, so it looks like an agent asked Aside to answer itself (`aside exec`). Agents should use Aside's `repl` tool, or `aside exec -m <an Aside model>`. To start a chat yourself, send it from the side panel.";

/** MonoCode's accounts for a harness, as Aside providers name them. */
export function asideAccounts(harness: AsideHarness): AsideAccount[] {
  return supportsAccountProfiles(harness)
    ? providerAccounts(harness).map(({ id, label }) => ({ id, label }))
    : [];
}

/**
 * Writes one Aside reply in order. Pushes are chained so a slow IPC call never
 * reorders the stream; "gone" means Aside stopped listening.
 */
class Reply {
  private chain: Promise<void> = Promise.resolve();
  private text = "";
  private started = false;
  gone = false;

  constructor(
    private readonly id: string,
    private readonly stream: boolean,
    private readonly model: string,
    private readonly onGone: () => void,
  ) {}

  private push(data: string): void {
    this.chain = this.chain.then(async () => {
      if (this.gone) return;
      try {
        await invoke("aside_link_push", { id: this.id, data });
      } catch (error) {
        this.gone = true;
        if (String(error) !== "gone") console.warn("[aside-link] push failed:", error);
        this.onGone();
      }
    });
  }

  say(content: string, reasoning = ""): void {
    if (!this.stream) {
      this.text += content;
      return;
    }
    if (!this.started) {
      this.started = true;
      this.push(asideChunk(this.id, this.model, { role: "assistant", content: "" }));
    }
    if (reasoning) this.push(asideChunk(this.id, this.model, { reasoning_content: reasoning }));
    if (content) this.push(asideChunk(this.id, this.model, { content }));
  }

  finish(): void {
    if (this.stream) this.push(asideChunk(this.id, this.model, {}, "stop"));
    else this.push(asideCompletion(this.id, this.model, this.text));
    this.chain = this.chain.then(async () => {
      if (this.gone) return;
      await invoke("aside_link_finish", { id: this.id }).catch(() => undefined);
    });
  }
}

function catalogModel(harness: AsideHarness, modelId: string): AgentModel | undefined {
  return modelsFor(harness).find((model) => model.id === modelId && !model.locked);
}

/** An inline image as an attachment; undefined when it isn't base64 data. */
function dataUrlFile(url: string, index: number): AsideFile | undefined {
  const match = /^data:(image\/[\w.+-]+);base64,(.+)$/s.exec(url);
  if (!match) return undefined;
  const extension = match[1].split("/")[1].replace("jpeg", "jpg").replace(/\+.*/, "");
  return { name: `image-${index + 1}.${extension}`, mimeType: match[1], data: match[2] };
}

/** The files a turn attached: Aside's named files, then inline images. */
async function turnFiles(
  work: Extract<AsideWork, { kind: "turn" }>,
  chat: string | undefined,
): Promise<{ files: AsideFile[]; missing: string[] }> {
  const files: AsideFile[] = [];
  const missing: string[] = [];
  for (const path of work.files) {
    try {
      if (!chat) throw new Error("No chat");
      files.push(await invoke<AsideFile>("aside_link_attachment", { chat, path }));
    } catch {
      missing.push(path);
    }
  }
  work.images.forEach((url, index) => {
    const file = dataUrlFile(url, index);
    if (file) files.push(file);
  });
  return { files, missing };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Fork (L-274): answers Aside's "Ask Aside" panel from this window. Each Aside
 * chat runs as a MonoCode session (see `asideConversations`), and its reply
 * streams back as the session fills in.
 */
export function useAsideLink(options: Options): void {
  const current = useRef(options);
  current.current = options;
  const turns = useRef(new Map<string, Turn>());
  const pump = useRef<() => void>(() => undefined);

  pump.current = () => {
    for (const [id, turn] of turns.current) {
      const session = current.current.sessions.find((entry) => entry.id === turn.sessionId);
      if (!session) continue;
      const step = replyProgress(session, turn.requestId, turn.cursor);
      turn.cursor = step.cursor;
      if (step.content || step.reasoning) turn.reply.say(step.content, step.reasoning);
      if (step.done) {
        turns.current.delete(id);
        turn.reply.finish();
      }
    }
  };
  useEffect(() => pump.current(), [options.sessions]);

  const harnessKey = options.harnesses.join(",");
  useEffect(() => {
    const models = Object.values(
      asideProviders(current.current.harnesses, modelsFor, asideAccounts),
    ).flatMap(
      (provider) => provider.models.map((model) => model.id),
    );
    const attach = () =>
      void invoke("aside_link_attach", { models }).catch((error: unknown) =>
        console.warn("[aside-link] attach failed:", error),
      );
    attach();
    window.addEventListener("focus", attach);
    return () => window.removeEventListener("focus", attach);
  }, [harnessKey]);

  useEffect(() => {
    let disposed = false;
    const live = turns.current;
    const runTurn = async (
      id: string,
      request: AsideRequest,
      work: Extract<AsideWork, { kind: "turn" }>,
      reply: Reply,
      session: string | undefined,
    ) => {
      const choice = parseAsideModelId(request.model);
      const model = choice && catalogModel(choice.harness, choice.modelId);
      if (!choice || !model)
        throw new Error("This model is no longer in MonoCode. Use “Add models to Aside” again.");
      if (!work.priorTexts.length && !work.fromPanel && live.size > 0) {
        reply.say(LOOP_ANSWER);
        reply.finish();
        return;
      }
      const store = window.localStorage;
      // Aside's chat ID, when sent, keeps two chats that open alike apart.
      const scope = session ? `${request.model}
${session}` : request.model;
      let known = work.priorTexts.length
        ? findConversation(store, await conversationKey(scope, work.priorTexts))
        : undefined;
      // The texts no longer match (a turn MonoCode never saw): find the session
      // by Aside's chat ID and send only what it missed (L-449).
      let missed: AsideExchange[] = [];
      const chat = session ? findAsideChat(store, session, request.model) : undefined;
      if (!known && chat && work.priorTexts.length >= chat.seen) {
        known = chat.sessionId;
        missed = unseenExchanges(work.exchanges, chat.seen);
      }
      const { files, missing } = await turnFiles(work, session);
      const unread = missing.length
        ? `\n\n(Aside attached ${missing.join(", ")}, but MonoCode couldn't open it. Ask the user to attach it again.)`
        : "";
      const requestId = `aside:${id}`;
      let sessionId = known;
      const said = { ...work, text: work.text + unread };
      if (sessionId) {
        try {
          await current.current.send(
            sessionId,
            promptWithHistory(asidePrompt(said, false), asideHistory(missed)),
            requestId,
            files,
          );
        } catch (error) {
          console.info("[aside-link] starting a new session:", errorText(error));
          sessionId = undefined;
        }
      }
      if (!sessionId) {
        sessionId = crypto.randomUUID();
        const effort = asideEffort(model, request.effort);
        const setting = modelEffortSetting(model);
        await current.current.start({
          sessionId,
          harness: choice.harness,
          model: model.id,
          modelSettings: {
            ...(effort && setting ? { [setting.id]: effort } : {}),
            ...(choice.harness === "claude" ? { claudeExecution: "interactive" } : {}),
          },
          ...(choice.accountId ? { providerAccountId: choice.accountId } : {}),
          text:
            promptWithHistory(
              asidePrompt(said, true),
              work.priorTexts.length ? asideHistory(work.exchanges) : "",
            ),
          files,
          requestId,
        });
      }
      rememberConversation(store, await conversationKey(scope, work.texts), sessionId);
      if (session)
        rememberAsideChat(store, {
          chat: session,
          model: request.model,
          sessionId,
          seen: work.texts.length,
        });
      if (disposed || reply.gone) return;
      live.set(id, { sessionId, requestId, cursor: NEW_CURSOR, startedAt: Date.now(), reply });
      pump.current();
    };

    const handle = async ({ id, stream, body, session: rawSession }: RequestEvent) => {
      const session = typeof rawSession === "string" && rawSession ? rawSession : undefined;
      const model =
        body && typeof body === "object" && "model" in body && typeof body.model === "string"
          ? body.model
          : "monocode";
      const reply = new Reply(id, stream, model, () => {
        const turn = live.get(id);
        live.delete(id);
        if (turn) current.current.stop(turn.sessionId);
      });
      try {
        const request = parseAsideRequest(body);
        const work = classifyAsideRequest(request, session);
        if (work.kind === "turn") {
          if (session) asideTurnArrived(session);
          return await runTurn(id, request, work, reply, session);
        }
        reply.say(
          work.kind === "title"
            ? work.title
            : work.kind === "memory"
              ? MEMORY_ANSWER
              : work.kind === "dream"
                ? DREAM_ANSWER
                : work.message,
        );
      } catch (error) {
        reply.say(`⚠ ${errorText(error)}`);
      }
      reply.finish();
    };

    const unlistenRequest = listen<RequestEvent>("monocode-aside-request", (event) => {
      void handle(event.payload);
    });
    const unlistenResume = listen<ResumeExit>("monocode-aside-resume-exit", (event) =>
      asideResumeExited(event.payload),
    );
    const unlistenCancel = listen<{ id: string }>("monocode-aside-cancel", (event) => {
      const turn = live.get(event.payload.id);
      if (!turn) return;
      live.delete(event.payload.id);
      turn.reply.gone = true;
      current.current.stop(turn.sessionId);
    });
    // A turn that never starts would leave Aside waiting until its own timeout.
    const timer = window.setInterval(() => {
      for (const [id, turn] of live) {
        if (turn.cursor.sawBusy) continue;
        // Fork (L-495): a message queued behind the session's running turn
        // has not failed; its start limit counts from when the queue moves.
        const session = current.current.sessions.find((entry) => entry.id === turn.sessionId);
        if (session?.queuedMessages?.some((message) => message.id === turn.requestId)) {
          turn.startedAt = Date.now();
          if (!turn.queuedNoted) {
            turn.queuedNoted = true;
            turn.reply.say(`- ${QUEUED_STEP}`);
            turn.cursor = { ...turn.cursor, wroteText: true, lastStep: QUEUED_STEP };
          }
          continue;
        }
        if (Date.now() - turn.startedAt < START_LIMIT_MS) continue;
        live.delete(id);
        turn.reply.say("⚠ MonoCode did not start this turn. Check the CLI project in MonoCode.");
        turn.reply.finish();
      }
    }, 5_000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      void unlistenRequest.then((unlisten) => unlisten());
      void unlistenCancel.then((unlisten) => unlisten());
      void unlistenResume.then((unlisten) => unlisten());
      for (const turn of live.values()) turn.reply.finish();
      live.clear();
      void invoke("aside_link_detach").catch(() => undefined);
    };
  }, []);
}
