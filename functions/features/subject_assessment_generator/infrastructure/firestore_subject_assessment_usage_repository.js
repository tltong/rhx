const {readCollection} = require("../../../utils/firebase/firebase_ops");
const {SUBJECT_ASSESSMENT_USAGE} = require("../../../schema/subject_assessment_usage_schema");
function requirePathId(value) {
  if (typeof value !== "string" || !value.trim() || value.includes("/") || [".", ".."].includes(value.trim())) {
    throw Object.assign(new Error("The question history scope is invalid."), {code: "invalid-argument"});
  }
  return value.trim();
}

function inconsistentHistory() {
  return Object.assign(new Error("The student's MCQ assessment history is inconsistent."), {code: "failed-precondition"});
}


async function listSubjectAssessmentUsedMcqs({studentId, syllabusId, topicId, language}) {
  const path = `${SUBJECT_ASSESSMENT_USAGE}/${requirePathId(studentId)}/items`;
  const normalizedLanguage = language.normalize("NFKC").trim().toLowerCase();
  const languageKey = encodeURIComponent(normalizedLanguage);
  const prefix = `questions/${requirePathId(syllabusId)}/topics/${requirePathId(topicId)}/languages/${languageKey}/diagramGroups/`;
  const used = await readCollection(path, query => query.where("questionType", "==", "normal"));
  return used.filter(row => row.syllabusId === syllabusId && row.topicId === topicId &&
    row.language?.normalize("NFKC").trim().toLowerCase() === normalizedLanguage).map(row => {
    const reference = row.sourceReference;
    if (typeof reference !== "string" || !reference.startsWith(prefix)) {
      throw inconsistentHistory();
    }
    const [branch, items, questionId, extra] = reference.slice(prefix.length).split("/");
    if (!["withDiagram", "withoutDiagram"].includes(branch) || items !== "questionItems" || !questionId || extra !== undefined) {
      throw inconsistentHistory();
    }
    return {syllabusId, topicId, language, hasDiagram: branch === "withDiagram", questionId};
  });
}

module.exports = {listSubjectAssessmentUsedMcqs};
