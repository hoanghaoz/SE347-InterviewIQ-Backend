/** Which bank the items of a "use in session" request come from. */
export enum QuestionBankSource {
  /** The caller's own bank (question_bank_items). */
  PERSONAL = 'PERSONAL',
  /** The shared bank curated by admins (system_question_bank_items). */
  SYSTEM = 'SYSTEM',
}
