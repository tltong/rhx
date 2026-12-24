import {
  normalizePreAssessmentQuestionGroup,
  PreAssessmentQuestion
} from "../domain/pre_assessment_question.js?v=20260807-pre-assessment-answer-check";
import {
  PreAssessmentQuestionRepository
} from "../domain/pre_assessment_question_repository.js";
import {
  PRE_ASSESSMENT_QUESTIONS_COLLECTION,
  PRE_ASSESSMENT_QUESTION_ITEMS_SUBCOLLECTION,
  PRE_ASSESSMENT_QUESTION_TOPICS_SUBCOLLECTION
} from "../../../config/firebase/pre_assessment_question_schema.js?v=20260730-pre-assessment-question";
import {
  createDocument,
  deleteDocument,
  readCollection,
  readCollectionIds,
  readDocument,
  readDocuments,
  writeDocument
} from "../../../utils/firebase/firebase_ops.js";

import {normalizePreAssessmentQuestionId} from "../domain/pre_assessment_question_id.js?v=20261015-practice-result-review-v1";

function requireIdentifier(value, fieldName) {
  const identifier = String(value ?? "").trim();

  if (!identifier) {
    throw new Error(`${fieldName} is required.`);
  }

  return identifier;
}

function getTopicsCollectionPath(syllabusId) {
  return [
    PRE_ASSESSMENT_QUESTIONS_COLLECTION,
    syllabusId,
    PRE_ASSESSMENT_QUESTION_TOPICS_SUBCOLLECTION
  ].join("/");
}

function getQuestionItemsCollectionPath(syllabusId, topicId) {
  return [
    getTopicsCollectionPath(syllabusId),
    topicId,
    PRE_ASSESSMENT_QUESTION_ITEMS_SUBCOLLECTION
  ].join("/");
}

function normalizeLimit(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new Error("options must be an object.");
  }

  if (options.limit === undefined || options.limit === null) {
    return null;
  }

  const limit = Number(options.limit);

  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("limit must be a positive integer.");
  }

  return limit;
}

function normalizeGroupFilter(options = {}) {
  if (options.group === undefined || options.group === null) {
    return null;
  }

  return normalizePreAssessmentQuestionGroup(options.group);
}

function toPreAssessmentQuestion(data, syllabusId, topicId) {
  if (!data) {
    return null;
  }

  return new PreAssessmentQuestion({
    id: data.id,
    syllabusId,
    topicId,
    questionText: data.questionText,
    options: data.options,
    correctAnswer: data.correctAnswer,
    group: data.group,
    explanation: data.explanation || "",
    hasDiagram: data.hasDiagram === true,
    image: data.image || null,
    difficulty: data.difficulty,
    language: data.language,
    specialInstruction: data.specialInstruction || ""
  });
}

function normalizeQuestion(question) {
  return question instanceof PreAssessmentQuestion
    ? question
    : new PreAssessmentQuestion(question);
}

function toPreAssessmentQuestionRecord(question) {
  return {
    questionText: question.questionText,
    options: { ...question.options },
    correctAnswer: question.correctAnswer,
    group: question.group,
    hasDiagram: question.hasDiagram,
    image: question.image,
    explanation: question.explanation,
    difficulty: question.difficulty,
    specialInstruction: question.specialInstruction,
    language: question.language,
    syllabusId: question.syllabusId,
    topicId: question.topicId
  };
}

async function ensureParentDocuments(syllabusId, topicIds) {
  await writeDocument(
    PRE_ASSESSMENT_QUESTIONS_COLLECTION,
    syllabusId,
    {},
    { merge: true }
  );

  const topicsCollectionPath = getTopicsCollectionPath(syllabusId);

  await Promise.all(
    [...topicIds].map((topicId) => writeDocument(
      topicsCollectionPath,
      topicId,
      {},
      { merge: true }
    ))
  );
}

export class FirestorePreAssessmentQuestionRepository
  extends PreAssessmentQuestionRepository {
  async getById(syllabusId, topicId, questionId) {
    const normalizedSyllabusId = requireIdentifier(
      syllabusId,
      "syllabusId"
    );
    const normalizedTopicId = requireIdentifier(topicId, "topicId");
    const normalizedQuestionId = requireIdentifier(questionId, "questionId");
    const data = await readDocument(
      getQuestionItemsCollectionPath(
        normalizedSyllabusId,
        normalizedTopicId
      ),
      normalizedQuestionId
    );

    return toPreAssessmentQuestion(
      data,
      normalizedSyllabusId,
      normalizedTopicId
    );
  }

  async getByQuestionId(questionId) {
    const id = normalizePreAssessmentQuestionId(questionId);
    const readIds = readCollectionIds;
    const syllabusIds = await readIds(PRE_ASSESSMENT_QUESTIONS_COLLECTION);
    const topics = [];
    // Resolve existing parent documents with bounded reads, without scanning
    // question contents or adding an index to the question schema.
    for (let offset = 0; offset < syllabusIds.length; offset += 10) {
      const groups = await Promise.all(syllabusIds.slice(offset, offset + 10)
        .map(async syllabusId => {
          const topicIds = await readIds(getTopicsCollectionPath(syllabusId));
          return topicIds.map(topicId => ({syllabusId, topicId}));
        }));
      topics.push(...groups.flat());
    }
    let match = null;
    for (let offset = 0; offset < topics.length; offset += 10) {
      const questions = await Promise.all(topics.slice(offset, offset + 10)
        .map(({syllabusId, topicId}) => this.getById(syllabusId, topicId, id)));
      for (const question of questions) {
        if (!question) continue;
        if (match) {
          const error = new Error("Question ID " + id + " exists in multiple pre-assessment branches.");
          error.code = "ambiguous-question-id";
          throw error;
        }
        match = question;
      }
    }
    return match;
  }

  async getManyById(questionReferences) {
    if (!Array.isArray(questionReferences)) {
      throw new Error("questionReferences must be an array.");
    }

    const normalizedReferences = questionReferences.map(
      (questionReference, index) => {
        if (
          !questionReference ||
          typeof questionReference !== "object" ||
          Array.isArray(questionReference)
        ) {
          throw new Error(
            `questionReferences[${index}] must be an object.`
          );
        }

        return {
          syllabusId: requireIdentifier(
            questionReference.syllabusId,
            `questionReferences[${index}].syllabusId`
          ),
          topicId: requireIdentifier(
            questionReference.topicId,
            `questionReferences[${index}].topicId`
          ),
          questionId: requireIdentifier(
            questionReference.questionId,
            `questionReferences[${index}].questionId`
          )
        };
      }
    );
    const questions = await readDocuments(
      normalizedReferences.map((questionReference) => ({
        collectionPath: getQuestionItemsCollectionPath(
          questionReference.syllabusId,
          questionReference.topicId
        ),
        documentId: questionReference.questionId
      }))
    );

    return questions.map((question, index) => toPreAssessmentQuestion(
      question,
      normalizedReferences[index].syllabusId,
      normalizedReferences[index].topicId
    ));
  }

  async listByTopic(syllabusId, topicId, options = {}) {
    const normalizedSyllabusId = requireIdentifier(
      syllabusId,
      "syllabusId"
    );
    const normalizedTopicId = requireIdentifier(topicId, "topicId");
    const limit = normalizeLimit(options);
    const group = normalizeGroupFilter(options);
    const questions = await readCollection(
      getQuestionItemsCollectionPath(
        normalizedSyllabusId,
        normalizedTopicId
      ),
      (collection) => {
        const query = group === null
          ? collection
          : collection.where("group", "==", group);

        return query;
      }
    );

    const eligible = questions
      .filter(question => !question.hasDiagram || question.image)
      .map((question) => toPreAssessmentQuestion(
        question,
        normalizedSyllabusId,
        normalizedTopicId
      ))
      .sort((first, second) => first.id.localeCompare(second.id));
    return limit === null ? eligible : eligible.slice(0, limit);
  }

  async save(question) {
    const normalizedQuestion = normalizeQuestion(question);

    await ensureParentDocuments(
      normalizedQuestion.syllabusId,
      new Set([normalizedQuestion.topicId])
    );

    const collectionPath = getQuestionItemsCollectionPath(
      normalizedQuestion.syllabusId,
      normalizedQuestion.topicId
    );
    const record = toPreAssessmentQuestionRecord(normalizedQuestion);

    if (normalizedQuestion.id) {
      await writeDocument(
        collectionPath,
        normalizedQuestion.id,
        record,
        { merge: false }
      );
    } else {
      const result = await createDocument(collectionPath, record);
      normalizedQuestion.id = result.id;
    }

    return normalizedQuestion;
  }

  async saveMany(questions) {
    if (!Array.isArray(questions) || questions.length === 0) {
      throw new Error("At least one question is required.");
    }

    const normalizedQuestions = questions.map(normalizeQuestion);
    const topicsBySyllabus = new Map();

    normalizedQuestions.forEach((question) => {
      if (!topicsBySyllabus.has(question.syllabusId)) {
        topicsBySyllabus.set(question.syllabusId, new Set());
      }

      topicsBySyllabus.get(question.syllabusId).add(question.topicId);
    });

    await Promise.all(
      [...topicsBySyllabus.entries()].map(([syllabusId, topicIds]) => (
        ensureParentDocuments(syllabusId, topicIds)
      ))
    );

    await Promise.all(normalizedQuestions.map(async (question) => {
      const collectionPath = getQuestionItemsCollectionPath(
        question.syllabusId,
        question.topicId
      );
      const record = toPreAssessmentQuestionRecord(question);

      if (question.id) {
        await writeDocument(
          collectionPath,
          question.id,
          record,
          { merge: false }
        );
        return;
      }

      const result = await createDocument(collectionPath, record);
      question.id = result.id;
    }));

    return normalizedQuestions;
  }

  async delete(syllabusId, topicId, questionId) {
    const normalizedSyllabusId = requireIdentifier(
      syllabusId,
      "syllabusId"
    );
    const normalizedTopicId = requireIdentifier(topicId, "topicId");
    const normalizedQuestionId = requireIdentifier(questionId, "questionId");

    return deleteDocument(
      getQuestionItemsCollectionPath(
        normalizedSyllabusId,
        normalizedTopicId
      ),
      normalizedQuestionId
    );
  }
}
