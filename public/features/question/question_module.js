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
import {
  FirestoreQuestionRepository
} from "./infrastructure/firestore_question_repository.js?v=20261015-question-by-id";
import {
  CheckQuestionAnswers
} from "./application/check_question_answers.js?v=20260817-question-writes";
import {
  GetQuestion
} from "./application/get_question.js?v=20260816-question-routing";
import {
  GetQuestionById
} from "./application/get_question_by_id.js?v=20261015-question-by-id";
import {
  GetQuestionDifficulty
} from "./application/get_question_difficulty.js?v=20260822-assessment-progression";
import {
  GetQuestionCount
} from "./application/get_question_count.js?v=20260817-question-writes";
import {
  GetQuestionsForPractice
} from "./application/get_questions_for_practice.js?v=20260816-question-routing";
import {
  ListQuestionIds
} from "./application/list_question_ids.js?v=20260817-question-writes";
import {
  ListQuestionsByTopic
} from "./application/list_questions_by_topic.js?v=20260816-question-routing";
import {
  WriteQuestion
} from "./application/write_question.js?v=20260817-question-writes";
import {
  WriteQuestions
} from "./application/write_questions.js?v=20260817-question-writes";
import {
  UpdateQuestion
} from "./application/update_question.js?v=20260817-question-writes";
import {
  DeleteQuestion
} from "./application/delete_question.js?v=20260817-question-writes";
import {
  practiceTypes
} from "../../config/firebase/practice_schema.js?v=20260727-question-group";
import {listSyllabuses} from "../syllabus/syllabus_module.js";
import {listVisualQuestionInventory as loadVisualQuestionInventory} from "./application/list_visual_question_inventory.js";

/** @typedef {import("./domain/question.js").QuestionInput} QuestionInput */
/** @typedef {import("./domain/question.js").Question} Question */
/** @typedef {import("./domain/question.js").QuestionReference} QuestionReference */
/**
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
const checkQuestionAnswersUseCase = new CheckQuestionAnswers(
  questionRepository
);
const getQuestionUseCase = new GetQuestion(questionRepository);
const getQuestionByIdUseCase = new GetQuestionById(questionRepository);
const getQuestionDifficultyUseCase = new GetQuestionDifficulty(
  questionRepository
);
const getQuestionCountUseCase = new GetQuestionCount(questionRepository);
const getQuestionsForPracticeUseCase = new GetQuestionsForPractice(
  questionRepository
);
const listQuestionIdsUseCase = new ListQuestionIds(questionRepository);
const listQuestionsByTopicUseCase = new ListQuestionsByTopic(
  questionRepository
);
const writeQuestionUseCase = new WriteQuestion(questionRepository);
const writeQuestionsUseCase = new WriteQuestions(questionRepository);
const updateQuestionUseCase = new UpdateQuestion(questionRepository);
const deleteQuestionUseCase = new DeleteQuestion(questionRepository);

/**
 * @returns {Promise<Question|null>}
 */
async function getQuestion(questionReference) {
  return getQuestionUseCase.execute(questionReference);
}

/**
 * @param {string} questionId
 * @returns {Promise<Question|null>}
 */
async function getQuestionById(questionId) {
  return getQuestionByIdUseCase.execute(questionId);
}

/**
 * @returns {Promise<string>}
 */
async function getQuestionDifficulty(questionReference) {
  return getQuestionDifficultyUseCase.execute(questionReference);
}

/**
 * @returns {Promise<number>}
 */
async function getQuestionCount(input) {
  return getQuestionCountUseCase.execute(input);
}

/**
 * @returns {Promise<string[]>}
 */
async function listQuestionIds(input) {
  return listQuestionIdsUseCase.execute(input);
}

/**
 * Loads question content without correct answers or explanations.
 * @returns {Promise<Object[]>}
 */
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

/**
 * @param {{
 *   language: string,
 *   hasDiagram: boolean,
 *   difficulty?: string,
 *   limit?: number,
 *   group?: string
 * }} options
 * @returns {Promise<Question[]>}
 */
async function listQuestionsByTopic(syllabusId, topicId, options = {}) {
  return listQuestionsByTopicUseCase.execute(
    syllabusId,
    topicId,
    options
  );
}

/**
 * @param {QuestionInput} questionInput
 * @returns {Promise<Question>}
 */
async function writeQuestion(questionInput) {
  return writeQuestionUseCase.execute(questionInput);
}

/**
 * @param {QuestionInput[]} questionInputs
 * @returns {Promise<Question[]>}
 */
async function writeQuestions(questionInputs) {
  return writeQuestionsUseCase.execute(questionInputs);
}

/**
 * @param {QuestionChanges} changes
 * @returns {Promise<Question>}
 */
async function updateQuestion(questionReference, changes) {
  return updateQuestionUseCase.execute(questionReference, changes);
}

async function deleteQuestion(questionReference) {
  return deleteQuestionUseCase.execute(questionReference);
}

function listVisualQuestionInventory() {
  return loadVisualQuestionInventory({listSyllabuses, repository: questionRepository});
}

export {
  checkQuestionAnswers,
  getQuestion,
  getQuestionById,
  getQuestionDifficulty,
  getQuestionCount,
  getQuestionsForPractice,
  listQuestionIds,
  listQuestionsByTopic,
  listVisualQuestionInventory,
  writeQuestion,
  writeQuestions,
  updateQuestion,
  deleteQuestion,
  practiceTypes
};
