/**
 * External API contracts
 *
 * getQuestion(questionReference: QuestionReference)
 *   -> Promise<Question|null>
 *
 * getQuestionById(questionId: string)
 *   -> Promise<Question|null> including PNG image and answer details.
 *   Searches existing question branches. Returns null if missing and throws
 *   with code "ambiguous-question-id" if the ID occurs in multiple branches.
 *
 * getQuestionDifficulty(questionReference: QuestionReference)
 *   -> Promise<string>
 *
 * getQuestionCount({
 *   syllabusId: string,
 *   topicId: string,
 *   language: string,
 *   hasDiagram: boolean
 * }) -> Promise<number>
 *
 * listQuestionIds({
 *   syllabusId: string,
 *   topicId: string,
 *   language: string,
 *   hasDiagram: boolean
 * }) -> Promise<string[]>
 *
 * getQuestionsForPractice(questionReferences: Array<{
 *   syllabusId: string,
 *   topicId: string,
 *   language: string,
 *   hasDiagram: boolean,
 *   questionId: string
 * }>) -> Promise<PracticeQuestion[]>
 *
 * checkQuestionAnswers({answers: Array<{
 *   syllabusId: string,
 *   topicId: string,
 *   language: string,
 *   hasDiagram: boolean,
 *   questionId: string,
 *   selectedOption: "a"|"b"|"c"|"d"
 * }>}) -> Promise<{results: Array<{
 *   syllabusId: string,
 *   topicId: string,
 *   language: string,
 *   hasDiagram: boolean,
 *   questionId: string,
 *   selectedOption: "a"|"b"|"c"|"d",
 *   correctAnswer: "a"|"b"|"c"|"d",
 *   isCorrect: boolean
 * }>}>
 *
 * listQuestionsByTopic(
 *   syllabusId: string,
 *   topicId: string,
 *   options: {
 *     language: string,
 *     hasDiagram: boolean,
 *     difficulty?: string,
 *     limit?: number,
 *     group?: "assessment"|"pre assessment"
 *   }
 * ) -> Promise<Question[]>
 *
 * writeQuestion(questionInput: QuestionInput)
 *   -> Promise<Question> containing its generated or supplied ID.
 *
 * writeQuestions(questionInputs: QuestionInput[])
 *   -> Promise<Question[]> containing generated or supplied IDs.
 *
 * updateQuestion(
 *   questionReference: QuestionReference,
 *   changes: QuestionChanges
 * ) -> Promise<Question>
 *   id, questionId, syllabusId, topicId, language, and hasDiagram cannot
 *   be changed because they identify the question's Firestore path.
 *
 * deleteQuestion(questionReference: QuestionReference)
 *   -> Promise<{id: string, path: string}>
 *
 * QuestionReference:
 * {
 *   syllabusId: string,
 *   topicId: string,
 *   language: string,
 *   hasDiagram: boolean,
 *   questionId: string
 * }
 *
 * QuestionInput:
 * {
 *   id?: string,
 *   syllabusId: string,
 *   topicId: string,
 *   questionText: string,
 *   options: {a: string, b: string, c: string, d: string},
 *   correctAnswer: "a"|"b"|"c"|"d",
 *   group: "assessment"|"pre assessment",
 *   explanation?: string,
 *   hasDiagram: boolean,
 *   image?: {storagePath: string, url: string, description: string},
 *   difficulty: string,
 *   language: string,
 *   specialInstruction?: string
 * }
 *
 * QuestionChanges:
 * {
 *   questionText?: string,
 *   options?: {a: string, b: string, c: string, d: string},
 *   correctAnswer?: "a"|"b"|"c"|"d",
 *   group?: "assessment"|"pre assessment",
 *   explanation?: string,
 *   image?: {storagePath: string, url: string, description: string},
 *   difficulty?: string,
 *   specialInstruction?: string
 * }
 *
 * Question output contains every QuestionInput field with normalized values
 * and an id. A PNG image is required when hasDiagram is true.
 *
 * PracticeQuestion output excludes correctAnswer, explanation, group, and
 * specialInstruction:
 * {
 *   id: string,
 *   syllabusId: string,
 *   topicId: string,
 *   questionText: string,
 *   options: {a: string, b: string, c: string, d: string},
 *   hasDiagram: boolean,
 *   image: {storagePath: string, url: string, description: string}|null,
 *   difficulty: string,
 *   language: string
 * }
 *
 * Exported constant:
 *   practiceTypes: {ASSESSMENT: "assessment", PRE_ASSESSMENT: "pre assessment"}
 */
const {
  practiceTypes,
} = require("../../schema/practice_schema");
const {
  CheckQuestionAnswers,
} = require("./application/check_question_answers");
const { GetQuestion } = require("./application/get_question");
const { GetQuestionById } = require("./application/get_question_by_id");
const {
  GetQuestionDifficulty,
} = require("./application/get_question_difficulty");
const {
  GetQuestionCount,
} = require("./application/get_question_count");
const {
  GetQuestionsForPractice,
} = require("./application/get_questions_for_practice");
const {
  ListQuestionIds,
} = require("./application/list_question_ids");
const {
  ListQuestionsByTopic,
} = require("./application/list_questions_by_topic");
const { WriteQuestion } = require("./application/write_question");
const { WriteQuestions } = require("./application/write_questions");
const { UpdateQuestion } = require("./application/update_question");
const { DeleteQuestion } = require("./application/delete_question");
const {
  FirestoreQuestionRepository,
} = require("./infrastructure/firestore_question_repository");

/**
 * @typedef {import("./domain/question").QuestionInput} QuestionInput
 * @typedef {import("./domain/question").Question} Question
 * @typedef {import("./domain/question").QuestionReference} QuestionReference
 * @typedef {Object} QuestionChanges
 * @property {string} [questionText]
 * @property {{a: string, b: string, c: string, d: string}} [options]
 * @property {string} [correctAnswer]
 * @property {string} [group]
 * @property {string} [explanation]
 * @property {Object} [image]
 * @property {string} [difficulty]
 * @property {string} [specialInstruction]
 */

const questionRepository = new FirestoreQuestionRepository();
const checkQuestionAnswersUseCase =
  new CheckQuestionAnswers(questionRepository);
const getQuestionUseCase = new GetQuestion(questionRepository);
const getQuestionByIdUseCase = new GetQuestionById(questionRepository);
const getQuestionDifficultyUseCase =
  new GetQuestionDifficulty(questionRepository);
const getQuestionCountUseCase = new GetQuestionCount(questionRepository);
const getQuestionsForPracticeUseCase = new GetQuestionsForPractice(
  questionRepository,
);
const listQuestionIdsUseCase = new ListQuestionIds(questionRepository);
const listQuestionsByTopicUseCase =
  new ListQuestionsByTopic(questionRepository);
const writeQuestionUseCase = new WriteQuestion(questionRepository);
const writeQuestionsUseCase = new WriteQuestions(questionRepository);
const updateQuestionUseCase = new UpdateQuestion(questionRepository);
const deleteQuestionUseCase = new DeleteQuestion(questionRepository);

async function getQuestion(questionReference) {
  return getQuestionUseCase.execute(questionReference);
}

async function getQuestionById(questionId) {
  return getQuestionByIdUseCase.execute(questionId);
}

async function getQuestionDifficulty(questionReference) {
  return getQuestionDifficultyUseCase.execute(questionReference);
}

async function getQuestionCount(input) {
  return getQuestionCountUseCase.execute(input);
}

async function listQuestionIds(input) {
  return listQuestionIdsUseCase.execute(input);
}

async function getQuestionsForPractice(questionReferences, options) {
  return getQuestionsForPracticeUseCase.execute(questionReferences, options);
}

/**
 * @param {{answers: Array<{
 *   syllabusId: string,
 *   topicId: string,
 *   language: string,
 *   hasDiagram: boolean,
 *   questionId: string,
 *   selectedOption: string
 * }>}} input
 */
async function checkQuestionAnswers(input) {
  return checkQuestionAnswersUseCase.execute(input);
}

async function listQuestionsByTopic(
  syllabusId,
  topicId,
  options = {},
) {
  return listQuestionsByTopicUseCase.execute(
    syllabusId,
    topicId,
    options,
  );
}

async function writeQuestion(questionInput) {
  return writeQuestionUseCase.execute(questionInput);
}

async function writeQuestions(questionInputs) {
  return writeQuestionsUseCase.execute(questionInputs);
}

async function updateQuestion(questionReference, changes) {
  return updateQuestionUseCase.execute(questionReference, changes);
}

async function deleteQuestion(questionReference) {
  return deleteQuestionUseCase.execute(questionReference);
}

function createImportedQuestion(input) {
  return questionRepository.createImported(input);
}

/** If supplied, transaction must still be in its read phase. */
function recordFirstVisualUse(references, usedAt, transaction) {
  if (!Array.isArray(references) || !(usedAt instanceof Date) || !Number.isFinite(usedAt.getTime())) {
    throw new Error("Provide question references and a valid usage date.");
  }
  return questionRepository.recordFirstVisualUse(references, usedAt, transaction);
}

module.exports = {
  createImportedQuestion,
  recordFirstVisualUse,
  checkQuestionAnswers,
  getQuestion,
  getQuestionById,
  getQuestionDifficulty,
  getQuestionCount,
  getQuestionsForPractice,
  listQuestionIds,
  listQuestionsByTopic,
  writeQuestion,
  writeQuestions,
  updateQuestion,
  deleteQuestion,
  practiceTypes,
};
