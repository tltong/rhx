const {
  practiceTypes,
} = require("./practice_schema");

const QUESTIONS_COLLECTION = "questions";
const QUESTION_TOPICS_SUBCOLLECTION = "topics";
const QUESTION_LANGUAGES_SUBCOLLECTION = "languages";
const QUESTION_DIAGRAM_GROUPS_SUBCOLLECTION = "diagramGroups";
const QUESTION_ITEMS_SUBCOLLECTION = "questionItems";

const questionSyllabusDocumentIdPattern = "[syllabus_id]";
const questionTopicDocumentIdPattern = "[topic_id]";
const questionLanguageDocumentIdPattern = "[language_id]";
const questionDiagramGroupDocumentIdPattern = "[diagram_group]";
const questionDocumentIdPattern = "[auto_generated_id]";

const questionDiagramGroups = Object.freeze({
  WITH_DIAGRAM: "withDiagram",
  WITHOUT_DIAGRAM: "withoutDiagram",
});

const questionOptionKeys = {
  A: "a",
  B: "b",
  C: "c",
  D: "d"
};

const questionSchema = {
  collection: QUESTIONS_COLLECTION,
  documentId: questionSyllabusDocumentIdPattern,
  fields: {},
  subcollections: {
    topics: {
      collection: QUESTION_TOPICS_SUBCOLLECTION,
      documentId: questionTopicDocumentIdPattern,
      fields: {},
      subcollections: {
        languages: {
          collection: QUESTION_LANGUAGES_SUBCOLLECTION,
          documentId: questionLanguageDocumentIdPattern,
          fields: {
            language: "string",
          },
          subcollections: {
            diagramGroups: {
              collection: QUESTION_DIAGRAM_GROUPS_SUBCOLLECTION,
              documentId: questionDiagramGroupDocumentIdPattern,
              fields: {
                hasDiagram: "boolean",
              },
              subcollections: {
                questionItems: {
                  collection: QUESTION_ITEMS_SUBCOLLECTION,
                  documentId: questionDocumentIdPattern,
                  fields: {
                    questionText: "string",
                    options: {
                      type: "map",
                      fields: {
                        a: "string",
                        b: "string",
                        c: "string",
                        d: "string",
                      },
                    },
                    correctAnswer: "string",
                    group: {
                      type: "string",
                      enum: Object.values(practiceTypes),
                    },
                    hasDiagram: "boolean",
                    image: {type: "map|null", fields: {storagePath: "string", url: "string", description: "string"}},
                    firstUsedAt: {type: "timestamp|null", description: "First practice assignment or assessment publication. Null means unused, and an absent field means unknown."},
                    explanation: "string",
                    difficulty: "string",
                    specialInstruction: "string",
                    sourceId: "string",
                    language: "string",
                    syllabusId: "string",
                    topicId: "string",
                  },
                },
              },
            },
          }
        }
      }
    }
  }
};

module.exports = {
  QUESTIONS_COLLECTION,
  QUESTION_TOPICS_SUBCOLLECTION,
  QUESTION_LANGUAGES_SUBCOLLECTION,
  QUESTION_DIAGRAM_GROUPS_SUBCOLLECTION,
  QUESTION_ITEMS_SUBCOLLECTION,
  questionSyllabusDocumentIdPattern,
  questionTopicDocumentIdPattern,
  questionLanguageDocumentIdPattern,
  questionDiagramGroupDocumentIdPattern,
  questionDocumentIdPattern,
  questionDiagramGroups,
  questionOptionKeys,
  practiceTypes,
  questionSchema
};
