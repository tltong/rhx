const {
  QUESTIONS_COLLECTION,
  QUESTION_TOPICS_SUBCOLLECTION,
  QUESTION_LANGUAGES_SUBCOLLECTION,
  QUESTION_DIAGRAM_GROUPS_SUBCOLLECTION,
  questionDiagramGroups,
  QUESTION_ITEMS_SUBCOLLECTION,
} = require("../../../schema/question_schema");
const firebaseOps = require("../../../utils/firebase/firebase_ops");
const {
  Question,
  normalizeQuestionGroup,
  normalizeQuestionGroupRoute,
  normalizeQuestionHasDiagram,
  normalizeQuestionReference,
  toQuestionLanguageDocumentId,
} = require("../domain/question");
const {
  QuestionRepository,
} = require("../domain/question_repository");

const { normalizeQuestionId } = require("../domain/question_id");

function requireIdentifier(value, fieldName) {
  const identifier = String(value ?? "").trim();

  if (!identifier) {
    throw new Error(`${fieldName} is required.`);
  }

  return identifier;
}

function getTopicsCollectionPath(syllabusId) {
  return [
    QUESTIONS_COLLECTION,
    syllabusId,
    QUESTION_TOPICS_SUBCOLLECTION,
  ].join("/");
}

function getLanguagesCollectionPath(syllabusId, topicId) {
  return [
    getTopicsCollectionPath(syllabusId),
    topicId,
    QUESTION_LANGUAGES_SUBCOLLECTION,
  ].join("/");
}

function getDiagramGroupsCollectionPath(syllabusId, topicId, language) {
  return [
    getLanguagesCollectionPath(syllabusId, topicId),
    toQuestionLanguageDocumentId(language),
    QUESTION_DIAGRAM_GROUPS_SUBCOLLECTION,
  ].join("/");
}

function getDiagramGroupDocumentId(hasDiagram) {
  return normalizeQuestionHasDiagram(hasDiagram)
    ? questionDiagramGroups.WITH_DIAGRAM
    : questionDiagramGroups.WITHOUT_DIAGRAM;
}

function getQuestionItemsCollectionPath(
  syllabusId,
  topicId,
  language,
  hasDiagram,
) {
  return [
    getDiagramGroupsCollectionPath(syllabusId, topicId, language),
    getDiagramGroupDocumentId(hasDiagram),
    QUESTION_ITEMS_SUBCOLLECTION,
  ].join("/");
}

function normalizeListOptions(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new Error("options must be an object.");
  }

  let limit = null;

  if (options.limit !== undefined && options.limit !== null) {
    limit = Number(options.limit);

    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error("limit must be a positive integer.");
    }
  }

  const group = options.group === undefined || options.group === null
    ? null
    : normalizeQuestionGroup(options.group);
  const difficulty = options.difficulty === undefined
      || options.difficulty === null
    ? null
    : requireIdentifier(options.difficulty, "options.difficulty")
      .toLocaleLowerCase();

  return {
    difficulty,
    group,
    limit,
    language: requireIdentifier(options.language, "options.language"),
    hasDiagram: normalizeQuestionHasDiagram(
      options.hasDiagram,
      "options.hasDiagram",
    ),
  };
}

function toQuestion(data, questionRoute) {
  if (!data) {
    return null;
  }

  if (
    toQuestionLanguageDocumentId(data.language) !== toQuestionLanguageDocumentId(questionRoute.language)
    || (data.hasDiagram === true) !== questionRoute.hasDiagram
  ) {
    throw new Error(`Question ${data.id} does not match its language/diagram path.`);
  }
  if (questionRoute.hasDiagram && !data.image) return null;

  return new Question({
    id: data.id,
    syllabusId: questionRoute.syllabusId,
    topicId: questionRoute.topicId,
    questionText: data.questionText,
    options: data.options,
    correctAnswer: data.correctAnswer,
    group: data.group,
    explanation: data.explanation || "",
    hasDiagram: data.hasDiagram === true,
    image: data.image || null,
    sourceId: data.sourceId,
    difficulty: data.difficulty,
    language: data.language,
    specialInstruction: data.specialInstruction || "",
  });


}

// Discover the existing hierarchy without loading every question's content.
// Limit concurrent Firestore reads while resolving an ID across all branches.
const QUESTION_LOOKUP_READ_BATCH_SIZE = 10;

async function listChildDocumentPaths(
  parentPaths,
  collectionName,
  readIds,
) {
  const childPaths = [];
  for (
    let offset = 0;
    offset < parentPaths.length;
    offset += QUESTION_LOOKUP_READ_BATCH_SIZE
  ) {
    const batches = await Promise.all(
      parentPaths.slice(offset, offset + QUESTION_LOOKUP_READ_BATCH_SIZE)
        .map(async (parentPath) => {
          const collectionPath = parentPath
            ? `${parentPath}/${collectionName}`
            : collectionName;
          const ids = await readIds(collectionPath);
          return ids.map((id) => `${collectionPath}/${id}`);
        }),
    );
    childPaths.push(...batches.flat());
  }
  return childPaths;
}

function normalizeQuestion(question) {
  return question instanceof Question
    ? question
    : new Question(question);
}

function toQuestionRecord(question) {
  return {
    questionText: question.questionText,
    options: { ...question.options },
    correctAnswer: question.correctAnswer,
    group: question.group,
    hasDiagram: question.hasDiagram,
    image: question.image,
    ...(question.sourceId ? {sourceId: question.sourceId} : {}),
    explanation: question.explanation,
    difficulty: question.difficulty,
    specialInstruction: question.specialInstruction,
    language: question.language,
    syllabusId: question.syllabusId,
    topicId: question.topicId,
  };
}

class FirestoreQuestionRepository extends QuestionRepository {
  constructor({
    createDocument = firebaseOps.createDocument,
    createDocumentIfAbsent = firebaseOps.createDocumentIfAbsent,
    countCollection = firebaseOps.countCollection,
    deleteDocument = firebaseOps.deleteDocument,
    readCollection = firebaseOps.readCollection,
    readCollectionIds = firebaseOps.readCollectionIds,
    readDocument = firebaseOps.readDocument,
    readDocuments = firebaseOps.readDocuments,
    writeDocument = firebaseOps.writeDocument,
  } = {}) {
    super();
    this.createDocument = createDocument;
    this.createDocumentIfAbsent = createDocumentIfAbsent;
    this.countCollection = countCollection;
    this.deleteDocument = deleteDocument;
    this.readCollection = readCollection;
    this.readCollectionIds = readCollectionIds;
    this.readDocument = readDocument;
    this.readDocuments = readDocuments;
    this.writeDocument = writeDocument;
  }

  async ensureParentDocuments({
    syllabusId,
    topicId,
    language,
    hasDiagram,
  }) {
    const topicsCollectionPath = getTopicsCollectionPath(syllabusId);
    const languagesCollectionPath = getLanguagesCollectionPath(
      syllabusId,
      topicId,
    );
    const diagramGroupsCollectionPath = getDiagramGroupsCollectionPath(
      syllabusId,
      topicId,
      language,
    );

    await Promise.all([
      this.writeDocument(
        QUESTIONS_COLLECTION,
        syllabusId,
        {},
        { merge: true },
      ),
      this.writeDocument(
        topicsCollectionPath,
        topicId,
        {},
        { merge: true },
      ),
      this.writeDocument(
        languagesCollectionPath,
        toQuestionLanguageDocumentId(language),
        { language },
        { merge: true },
      ),
      this.writeDocument(
        diagramGroupsCollectionPath,
        getDiagramGroupDocumentId(hasDiagram),
        { hasDiagram },
        { merge: true },
      ),
    ]);
  }

  async getById(questionReference) {
    const normalizedReference = normalizeQuestionReference(
      questionReference,
    );
    const data = await this.readDocument(
      getQuestionItemsCollectionPath(
        normalizedReference.syllabusId,
        normalizedReference.topicId,
        normalizedReference.language,
        normalizedReference.hasDiagram,
      ),
      normalizedReference.questionId,
    );

    return toQuestion(data, normalizedReference);
  }

  async getByQuestionId(questionId) {
    const id = normalizeQuestionId(questionId);
    const readIds = this.readCollectionIds;
    const readQuestion = this.readDocument;
    let branches = [""];
    for (const collectionName of [
      QUESTIONS_COLLECTION,
      QUESTION_TOPICS_SUBCOLLECTION,
      QUESTION_LANGUAGES_SUBCOLLECTION,
      QUESTION_DIAGRAM_GROUPS_SUBCOLLECTION,
    ]) {
      branches = await listChildDocumentPaths(
        branches,
        collectionName,
        readIds,
      );
    }
    branches = branches.filter((path) => {
      const diagramGroup = path.split("/").at(-1);
      return Object.values(questionDiagramGroups).includes(diagramGroup);
    });

    let match = null;
    for (
      let offset = 0;
      offset < branches.length;
      offset += QUESTION_LOOKUP_READ_BATCH_SIZE
    ) {
      const questions = await Promise.all(
        branches.slice(offset, offset + QUESTION_LOOKUP_READ_BATCH_SIZE)
          .map(async (branch) => {
            const data = await readQuestion(
              `${branch}/${QUESTION_ITEMS_SUBCOLLECTION}`,
              id,
            );
            if (!data) return null;
            const segments = branch.split("/");
            return toQuestion(data, {
              syllabusId: segments[1],
              topicId: segments[3],
              language: decodeURIComponent(segments[5]),
              hasDiagram: segments[7] === questionDiagramGroups.WITH_DIAGRAM,
            });
          }),
      );
      for (const question of questions) {
        if (!question) continue;
        if (match) {
          const error = new Error(
            `Question ID ${id} exists in multiple question branches.`,
          );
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
      (questionReference, index) => normalizeQuestionReference(
        questionReference,
        `questionReferences[${index}]`,
      ),
    );
    const questions = await this.readDocuments(
      normalizedReferences.map((questionReference) => ({
        collectionPath: getQuestionItemsCollectionPath(
          questionReference.syllabusId,
          questionReference.topicId,
          questionReference.language,
          questionReference.hasDiagram,
        ),
        documentId: questionReference.questionId,
      })),
    );

    return questions.map((question, index) => (
      toQuestion(question, normalizedReferences[index])
    ));
  }

  async countByGroup(questionGroup) {
    const normalizedGroup = normalizeQuestionGroupRoute(questionGroup);

    return this.countCollection(
      getQuestionItemsCollectionPath(
        normalizedGroup.syllabusId,
        normalizedGroup.topicId,
        normalizedGroup.language,
        normalizedGroup.hasDiagram,
      ),
    );
  }

  async listIdsByGroup(questionGroup) {
    const normalizedGroup = normalizeQuestionGroupRoute(questionGroup);

    return this.readCollectionIds(
      getQuestionItemsCollectionPath(
        normalizedGroup.syllabusId,
        normalizedGroup.topicId,
        normalizedGroup.language,
        normalizedGroup.hasDiagram,
      ),
    );
  }

  async listByTopic(syllabusId, topicId, options = {}) {
    const normalizedSyllabusId = requireIdentifier(
      syllabusId,
      "syllabusId",
    );
    const normalizedTopicId = requireIdentifier(topicId, "topicId");
    const {
      group,
      difficulty,
      limit,
      language,
      hasDiagram,
    } = normalizeListOptions(options);
    const questions = await this.readCollection(
      getQuestionItemsCollectionPath(
        normalizedSyllabusId,
        normalizedTopicId,
        language,
        hasDiagram,
      ),
      (collection) => {
        const query = group === null
          ? collection
          : collection.where("group", "==", group);

        return limit === null || difficulty !== null || hasDiagram
          ? query
          : query.limit(limit);
      },
    );

    const matchingQuestions = questions
      .filter(question => !question.hasDiagram || question.image)
      .map((question) =>
        toQuestion(
          question,
          {
            syllabusId: normalizedSyllabusId,
            topicId: normalizedTopicId,
            language,
            hasDiagram,
          },
        ),
      )
      .filter((question) => (
        difficulty === null
        || question.difficulty.toLocaleLowerCase() === difficulty
      ))
      .sort((first, second) => first.id.localeCompare(second.id));

    return limit === null
      ? matchingQuestions
      : matchingQuestions.slice(0, limit);
  }

  async createImported(question) {
    const input = normalizeQuestion(question);
    if (!input.id || !input.sourceId) throw new Error("An imported question requires an ID and source ID.");
    await this.ensureParentDocuments(input);
    const collectionPath = getQuestionItemsCollectionPath(input.syllabusId, input.topicId, input.language, input.hasDiagram);
    const record = toQuestionRecord(input);
    if (input.hasDiagram) record.firstUsedAt = null;
    await this.createDocumentIfAbsent(collectionPath, input.id, record);
    return input;
  }

  async saveRecord(collectionPath, question) {
    const record = toQuestionRecord(question);
    if (!question.id) {
      if (question.hasDiagram) record.firstUsedAt = null;
      const saved = await this.createDocument(collectionPath, record);
      question.id = saved.id;
      return;
    }
    if (question.hasDiagram) {
      try {
        await this.createDocumentIfAbsent(collectionPath, question.id, {...record, firstUsedAt: null});
        return;
      } catch (error) {
        if (error.code !== "already-exists") throw error;
      }
    }
    // Replace the content fields without overwriting usage metadata.
    await this.writeDocument(collectionPath, question.id, record, {mergeFields: Object.keys(record)});
  }

  async save(question) {
    const normalizedQuestion = normalizeQuestion(question);

    await this.ensureParentDocuments(normalizedQuestion);
    const collectionPath = getQuestionItemsCollectionPath(
      normalizedQuestion.syllabusId,
      normalizedQuestion.topicId,
      normalizedQuestion.language,
      normalizedQuestion.hasDiagram,
    );
    await this.saveRecord(collectionPath, normalizedQuestion);

    return normalizedQuestion;
  }

  async saveMany(questions) {
    if (!Array.isArray(questions) || questions.length === 0) {
      throw new Error("At least one question is required.");
    }

    const normalizedQuestions = questions.map(normalizeQuestion);
    const uniqueBranches = new Map();

    normalizedQuestions.forEach((question) => {
      const key = JSON.stringify([
        question.syllabusId,
        question.topicId,
        toQuestionLanguageDocumentId(question.language),
        question.hasDiagram,
      ]);

      uniqueBranches.set(key, question);
    });

    await Promise.all(
      [...uniqueBranches.values()].map((question) =>
        this.ensureParentDocuments(question),
      ),
    );

    await Promise.all(
      normalizedQuestions.map(async (question) => {
        const collectionPath = getQuestionItemsCollectionPath(
          question.syllabusId,
          question.topicId,
          question.language,
          question.hasDiagram,
        );
        await this.saveRecord(collectionPath, question);
      }),
    );

    return normalizedQuestions;
  }

  async recordFirstVisualUse(references, usedAt, transaction) {
    const documents = new Map();
    for (const reference of references) {
      if (reference.hasDiagram !== true) continue;
      const {syllabusId, topicId, language, questionId} = normalizeQuestionReference(reference);
      const collectionPath = getQuestionItemsCollectionPath(
        normalizeQuestionId(syllabusId), normalizeQuestionId(topicId), language, true,
      );
      const document = firebaseOps.getDocumentRef(collectionPath, normalizeQuestionId(questionId));
      documents.set(document.path, document);
    }
    if (documents.size === 0) return;

    const record = async tx => {
      const snapshots = await tx.getAll(...documents.values());
      for (const snapshot of snapshots) {
        if (!snapshot.exists || snapshot.get("hasDiagram") !== true || !snapshot.get("image")) continue;
        const firstUsedAt = snapshot.get("firstUsedAt")?.toDate?.();
        // A practice event may arrive after a later use was already recorded.
        if (!firstUsedAt || usedAt < firstUsedAt) tx.update(snapshot.ref, {firstUsedAt: usedAt});
      }
    };
    if (transaction) await record(transaction);
    else await firebaseOps.getFirestoreDb().runTransaction(record);
  }

  async delete(questionReference) {
    const normalizedReference = normalizeQuestionReference(
      questionReference,
    );

    return this.deleteDocument(
      getQuestionItemsCollectionPath(
        normalizedReference.syllabusId,
        normalizedReference.topicId,
        normalizedReference.language,
        normalizedReference.hasDiagram,
      ),
      normalizedReference.questionId,
    );
  }
}

module.exports = {
  FirestoreQuestionRepository,
};
