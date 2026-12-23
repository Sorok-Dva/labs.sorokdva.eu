import { isCounted, setCounted } from "../../shared/community.ts"
import { type Answer, answerFollowing, savedAnswer } from "../../shared/follow.ts"

/** The one real answer of the whole visit: the same as the one given to the cabinet, kept in the same place. */
export type Choice = Answer

export const readChoice = savedAnswer

/** Whether a no still leaves the visit in the count. Not for those who left the register. */
export const isVisitCounted = isCounted

export async function keepChoice(choice: Choice): Promise<void> {
  if (!isCounted()) {
    if (choice === "no") return
    // Nobody can be recognised without being counted: this yes says both.
    await setCounted(true)
  }
  await answerFollowing(choice)
}
