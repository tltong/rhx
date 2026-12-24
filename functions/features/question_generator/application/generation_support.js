const STANDARD_QUESTION_MAX_TOKENS = 4096;
const DIAGRAM_QUESTION_MAX_TOKENS = 8192;

function requireIdentifier(value, fieldName) {
  const identifier = String(value || "").trim();

  if (!identifier) {
    throw new Error(`${fieldName} is required.`);
  }

  return identifier;
}

function copyLlmOptions(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new Error("llmOptions must be an object.");
  }

  return {
    ...options,
    ...(options.thinking ? { thinking: { ...options.thinking } } : {}),
  };
}

function attachPromptContext(error, prompts) {
  if (error && typeof error === "object") {
    error.prompts = [...prompts];
    error.prompt = prompts.at(-1) || null;
  }

  return error;
}

function isRetryableGenerationError(error) {
  const statuses = new Set([408, 429, 500, 502, 503, 504]);

  return statuses.has(error?.status)
    || /valid JSON|questions array|LLM returned|Question \d+|network|timeout|temporar|does not match/i.test(
      String(error?.message || ""),
    );
}

async function attachQuestionImages(questions, createPicture) {
  const output = [];
  const parallelImages = 3;
  for (let start = 0; start < questions.length; start += parallelImages) {
    const outcomes = await Promise.allSettled(questions.slice(start, start + parallelImages).map(
      async ({imageDescription, ...question}) => {
        if (!question.hasDiagram) return question;
        if (typeof createPicture !== "function") throw new Error("Question picture generation is unavailable.");
        return {...question, ...await createPicture({...question, imageDescription})};
      },
    ));
    const failed = outcomes.find(outcome => outcome.status === "rejected");
    if (failed) throw failed.reason;
    output.push(...outcomes.map(outcome => outcome.value));
  }
  return output;
}

module.exports = {
  DIAGRAM_QUESTION_MAX_TOKENS,
  STANDARD_QUESTION_MAX_TOKENS,
  attachPromptContext,
  copyLlmOptions,
  isRetryableGenerationError,
  attachQuestionImages,
  requireIdentifier,
};
