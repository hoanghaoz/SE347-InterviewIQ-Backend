/** Another item of the shared bank already has the same normalized content. */
export class SystemQuestionDuplicateError extends Error {
  constructor() {
    super('A question with the same content already exists in the shared bank');
  }
}
