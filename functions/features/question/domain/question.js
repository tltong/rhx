const {normalizeQuestionImage} = require("../../../utils/question_image");
const {
  practiceTypes,
} = require("../../../schema/practice_schema");

const QUESTION_OPTION_KEYS = Object.freeze(["a", "b", "c", "d"]);
const QUESTION_GROUP_VALUES = new Set(Object.values(practiceTypes));

function normalizeText(value) {
  return String(value ?? "").trim();
}

function requireText(value, fieldName) {
  const normalizedValue = normalizeText(value);

  if (!normalizedValue) {
    throw new Error(`${fieldName} is required.`);
  }

  return normalizedValue;
}

function optionalText(value) {
  return normalizeText(value);
}

function optionalId(value) {
  const normalizedValue = normalizeText(value);

  return normalizedValue || null;
}

function normalizeOptions(options) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new Error("options must be an object.");
  }

  return Object.fromEntries(
    QUESTION_OPTION_KEYS.map((optionKey) => [
      optionKey,
      requireText(options[optionKey], `options.${optionKey}`),
    ]),
  );
}

function normalizeQuestionOption(value, fieldName = "selectedOption") {
  const option = requireText(value, fieldName).toLowerCase();

  if (!QUESTION_OPTION_KEYS.includes(option)) {
    throw new Error(`${fieldName} must be a, b, c, or d.`);
  }

  return option;
}

function normalizeCorrectAnswer(value) {
  return normalizeQuestionOption(value, "correctAnswer");
}

function normalizeQuestionHasDiagram(value, fieldName = "hasDiagram") {
  if (typeof value !== "boolean") {
    throw new Error(`${fieldName} must be a boolean.`);
  }

  return value;
}

function toQuestionLanguageDocumentId(language) {
  return encodeURIComponent(
    requireText(language, "language").normalize("NFKC").toLowerCase(),
  );
}

/**
 * @typedef {Object} QuestionGroup
 * @property {string} syllabusId
 * @property {string} topicId
 * @property {string} language
 * @property {boolean} hasDiagram
 */

function normalizeQuestionGroupRoute(
  questionGroup,
  fieldName = "questionGroup",
) {
  if (
    !questionGroup
    || typeof questionGroup !== "object"
    || Array.isArray(questionGroup)
  ) {
    throw new Error(`${fieldName} must be an object.`);
  }

  return {
    syllabusId: requireText(
      questionGroup.syllabusId,
      `${fieldName}.syllabusId`,
    ),
    topicId: requireText(
      questionGroup.topicId,
      `${fieldName}.topicId`,
    ),
    language: requireText(
      questionGroup.language,
      `${fieldName}.language`,
    ),
    hasDiagram: normalizeQuestionHasDiagram(
      questionGroup.hasDiagram,
      `${fieldName}.hasDiagram`,
    ),
  };
}

/**
 * @typedef {Object} QuestionReference
 * @property {string} syllabusId
 * @property {string} topicId
 * @property {string} language
 * @property {boolean} hasDiagram
 * @property {string} questionId
 */

function normalizeQuestionReference(
  questionReference,
  fieldName = "questionReference",
) {
  const questionGroup = normalizeQuestionGroupRoute(
    questionReference,
    fieldName,
  );

  return {
    ...questionGroup,
    questionId: requireText(
      questionReference.questionId,
      `${fieldName}.questionId`,
    ),
  };
}

function normalizeQuestionGroup(value) {
  const group = requireText(value, "group").toLowerCase();

  if (!QUESTION_GROUP_VALUES.has(group)) {
    throw new Error(
      `group must be one of: ${[...QUESTION_GROUP_VALUES].join(", ")}.`,
    );
  }

  return group;
}

/**
 * @typedef {Object} QuestionInput
 * @property {string} [id]
 * @property {string} syllabusId
 * @property {string} topicId
 * @property {string} questionText
 * @property {{a: string, b: string, c: string, d: string}} options
 * @property {string} correctAnswer
 * @property {string} group
 * @property {string} [explanation]
 * @property {boolean} hasDiagram
 * @property {Object} [image]
 * @property {string} difficulty
 * @property {string} language
 * @property {string} [specialInstruction]
 */

class Question {
  /** @param {QuestionInput} input */
  constructor({
    id = null,
    syllabusId,
    topicId,
    questionText,
    options,
    correctAnswer,
    group,
    explanation = "",
    hasDiagram,
    image = null,
    difficulty,
    language,
    specialInstruction = "",
    sourceId = "",
  } = {}) {
    this.id = optionalId(id);
    this.syllabusId = requireText(syllabusId, "syllabusId");
    this.topicId = requireText(topicId, "topicId");
    this.questionText = requireText(questionText, "questionText");
    this.options = normalizeOptions(options);
    this.correctAnswer = normalizeCorrectAnswer(correctAnswer);
    this.group = normalizeQuestionGroup(group);
    this.explanation = optionalText(explanation);
    this.hasDiagram = normalizeQuestionHasDiagram(hasDiagram);
    this.image = normalizeQuestionImage(image, this.hasDiagram);
    this.difficulty = requireText(difficulty, "difficulty");
    this.language = requireText(language, "language");
    this.specialInstruction = optionalText(specialInstruction);
    if (sourceId) this.sourceId = requireText(sourceId, "sourceId");
  }

  update(changes = {}) {
    if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
      throw new Error("changes must be an object.");
    }

    const updatedQuestion = new Question({
      ...this,
      ...changes,
      id: this.id,
    });

    Object.assign(this, updatedQuestion);

    return this;
  }
}

module.exports = {
  Question,
  normalizeQuestionHasDiagram,
  normalizeQuestionGroupRoute,
  normalizeQuestionReference,
  normalizeQuestionOption,
  normalizeQuestionGroup,
  toQuestionLanguageDocumentId,
};
