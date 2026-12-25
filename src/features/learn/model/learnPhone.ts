import { questionBank } from "./bank";
import { dismissLearnJob, makeMore, requestFeedback, sendTalk, stopLearnJob } from "./learnJobs";
import { getLearnState, reloadLearn } from "./learnStore";
import { sendLearnJobs, startLearnSync } from "./learnSync";
import { loadLearnAgent, toLearnAgent } from "./prefs";
import { LEARN_TRACKS } from "./types";

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];
}

/**
 * Starts or stops AI work the phone asked for. The phone synced first, so the
 * answer or message is already here; the reply goes back by syncing too.
 */
export async function answerLearnJob(params: Record<string, unknown>): Promise<{ started: true }> {
  startLearnSync();
  if (params.action === "stop") {
    for (const key of strings(params.keys)) {
      stopLearnJob(key);
      dismissLearnJob(key);
    }
    // Sent even when nothing ran here, so work lost to a restart clears.
    sendLearnJobs();
    return { started: true };
  }
  await reloadLearn();
  const { tables } = getLearnState();
  const agent = toLearnAgent(params.agent) ?? loadLearnAgent();
  if (params.action === "feedback") {
    const ids = strings(params.ids).filter((id) => tables.attempt.has(id));
    if (!ids.length) throw new Error("This answer isn't on your computer yet. Try again.");
    void requestFeedback(ids, agent);
  } else if (params.action === "talk") {
    const question = questionBank([...tables.question.values()]).find(
      (entry) => entry.id === params.questionId,
    );
    if (!question) throw new Error("This question isn't on your computer yet. Try again.");
    // Asked twice, it was answered already.
    if (tables.talk.get(question.id)?.messages.at(-1)?.role === "you") {
      void sendTalk({
        question,
        attempt: tables.attempt.get(String(params.attemptId)),
        answerShown: params.answerShown === true,
        agent,
      });
    }
  } else if (params.action === "more") {
    const track = LEARN_TRACKS.find((entry) => entry === params.track);
    if (!track) throw new Error("Unknown Learn subject");
    void makeMore(track, agent);
  } else {
    throw new Error("Unknown Learn request");
  }
  return { started: true };
}
