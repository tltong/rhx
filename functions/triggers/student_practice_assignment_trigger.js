const {onDocumentCreated} = require("firebase-functions/v2/firestore");
const {getPracticeById, practiceTypes} = require("../features/practice/practice_module");
const {recordFirstVisualUse} = require("../features/question/question_module");

function createPracticeAssignmentHandler({getPractice = getPracticeById, recordUsage = recordFirstVisualUse} = {}) {
  return async event => {
    if (!event.data) return;
    const practice = await getPractice(event.params.practiceId);
    if (practice?.type !== practiceTypes.ASSESSMENT) return;
    await recordUsage(practice.questions, event.data.createTime.toDate());
  };
}

const onStudentPracticeAssigned = onDocumentCreated({
  document: "studentPractices/{studentId}/assignedPractices/{practiceId}",
  region: "us-central1",
  retry: true,
}, createPracticeAssignmentHandler());

module.exports = {createPracticeAssignmentHandler, onStudentPracticeAssigned};
