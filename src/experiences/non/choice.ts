import { isCounted, setCounted } from "../../shared/community.ts"
import { type Answer, answerFollowing, isFollowed, savedAnswer } from "../../shared/follow.ts"
import type { Answer as Reply } from "./compass.ts"

/** The one real answer of the whole visit: the same as the one given to the cabinet, kept in the same place. */
export type Choice = Answer

export const readChoice = savedAnswer

/** Whether a no still leaves the visit in the count. Not for those who left the register. */
export const isVisitCounted = isCounted

export type Question = "stop" | "start" | "join" | "leave"

/** The default can be active without a saved answer. Never describe that as a previous yes. */
export function finalQuestion(leaveRegister = false): Question {
  if (!isCounted()) return "join"
  if (leaveRegister) return "leave"
  return isFollowed() ? "stop" : "start"
}

/** The story follows the cat only when the choice is to follow visits. */
export function replyTo(question: Question, reply: Reply): Reply {
  if (reply === "silence") return reply
  // Another tab may have stopped tracking or left the register since this question appeared.
  if (question !== finalQuestion(question === "leave")) return "silence"
  if (question === "leave") {
    if (reply === "yes") void setCounted(false)
    return reply === "yes" ? "no" : "silence"
  }
  const choice = question === "stop" ? (reply === "yes" ? "no" : "yes") : reply
  void keepChoice(choice)
  return choice
}

export async function keepChoice(choice: Choice): Promise<void> {
  if (!isCounted()) {
    if (choice === "no") return
    // Nobody can be recognised without being counted: this yes says both.
    void setCounted(true)
  }
  await answerFollowing(choice)
}
