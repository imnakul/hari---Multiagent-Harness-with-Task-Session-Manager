import { useState, type ReactNode } from "react";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import { ArrowUp } from "../../../shared/ui/icons";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { isRunning, talkJob } from "../model/jobKeys";
import { sendTalk, stopLearnJob, useLearnJobs } from "../model/learnJobs";
import { useLearnState } from "../model/learnStore";
import type { LearnAttempt, LearnQuestion, LearnTalk } from "../model/types";
import { useLearnPage } from "./learnPage";
import { FIELD, IconAction, SaveButton } from "./parts";

const TITLE_LENGTH = 90;
const TYPING_DELAYS = ["", "[animation-delay:120ms]", "[animation-delay:240ms]"];

export function TalkMessages({
  talk,
  animateFrom,
}: {
  talk: LearnTalk;
  /** Messages from this index on slide in; older ones are simply there. */
  animateFrom: number;
}): ReactNode {
  return (
    <ul className="flex flex-col gap-3">
      {talk.messages.map((message, index) => {
        const enters = index >= animateFrom;
        return message.role === "you" ? (
          <li
            key={`${message.at}-${index}`}
            className={`max-w-[85%] self-end whitespace-pre-wrap break-words rounded-xl rounded-br-sm bg-content/10 px-2.5 py-1.5 text-[13px] text-content ${
              enters ? "agent-chat-bubble-in-right" : ""
            }`}
          >
            {message.text}
          </li>
        ) : (
          <li
            key={`${message.at}-${index}`}
            className={`flex items-start gap-1 ${enters ? "agent-chat-fade-in" : ""}`}
          >
            <AgentMarkdown text={message.text} className="min-w-0 flex-1 text-[13px] leading-relaxed" />
            <SaveButton
              item={{
                id: `reply-${talk.id}-${message.at}`,
                kind: "reply",
                title: (talk.messages[index - 1]?.text ?? talk.prompt).slice(0, TITLE_LENGTH),
                body: message.text,
                questionId: talk.id,
              }}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** A short chat about one question. Before the answer is shown it only gives hints. */
export function Discussion({
  question,
  attempt,
  answerShown,
}: {
  question: LearnQuestion;
  attempt?: LearnAttempt;
  answerShown: boolean;
}): ReactNode {
  const { agent } = useLearnPage();
  const talk = useLearnState().tables.talk.get(question.id);
  const jobs = useLearnJobs();
  const key = talkJob(question.id);
  const job = jobs.get(key);
  const running = isRunning(jobs, key);
  const [text, setText] = useState("");
  const [animateFrom] = useState(talk?.messages.length ?? 0);

  const send = (message?: string): void => {
    void sendTalk({ question, text: message, attempt, answerShown, agent });
  };
  const submit = (): void => {
    if (running || !text.trim()) return;
    send(text);
    setText("");
  };

  return (
    <section aria-label="Discussion" className="flex flex-col gap-3">
      {talk?.messages.length ? <TalkMessages talk={talk} animateFrom={animateFrom} /> : null}
      <div role="status">
        {running ? (
          <div className="agent-chat-fade-in flex items-center gap-3">
            <span role="img" aria-label="Writing a reply" className="flex gap-1">
              {TYPING_DELAYS.map((delay) => (
                <span key={delay} className={`agent-chat-typing-dot size-1 rounded-full bg-content/70 ${delay}`} />
              ))}
            </span>
            <SecondaryButton onClick={() => stopLearnJob(key)}>Stop</SecondaryButton>
          </div>
        ) : job?.state === "failed" ? (
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 text-[12px] text-red-400">{job.message}</p>
            <SecondaryButton onClick={() => send()}>Try again</SecondaryButton>
          </div>
        ) : null}
      </div>
      <div className="flex items-end gap-1">
        <textarea
          value={text}
          rows={1}
          aria-label="Ask about this question"
          placeholder={answerShown ? "Ask anything about this…" : "Stuck? Ask for a hint…"}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
          className={`${FIELD} field-sizing-content max-h-40 resize-none`}
        />
        <div className="py-1.5">
          <IconAction icon={ArrowUp} label="Send" disabled={running || !text.trim()} onClick={submit} />
        </div>
      </div>
    </section>
  );
}
