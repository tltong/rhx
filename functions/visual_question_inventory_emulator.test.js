const assert = require("node:assert/strict");
const {test} = require("node:test");
const {getFirestoreDb} = require("./utils/firebase/firebase_ops");
const {writeQuestion, createImportedQuestion} = require("./features/question/question_module");
const {createPracticeAssignmentHandler} = require("./triggers/student_practice_assignment_trigger");

test("visual inventory retains first use and distinguishes unused, used and unknown", {skip: !process.env.FIRESTORE_EMULATOR_HOST}, async () => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^(localhost|127\.0\.0\.1):\d+$/);
  assert.match(process.env.GCLOUD_PROJECT || "", /^demo-/);
  const db = getFirestoreDb();
  const syllabusId = "visual-inventory";
  const branch = `questions/${syllabusId}/topics/human/languages/tamil/diagramGroups/withDiagram/questionItems`;
  const blankBranch = `questions/${syllabusId}/topics/human/languages/chinese/diagramGroups/withDiagram/questionItems`;
  const storagePath = "mcq-question-images/" + "a".repeat(64) + ".png";
  const image = {storagePath, description: "A single canine tooth.", url: "https://firebasestorage.googleapis.com/v0/b/demo/o/"
    + encodeURIComponent(storagePath) + "?alt=media&token=test"};
  const input = {syllabusId, topicId: "human", language: "Tamil", difficulty: "Easy", group: "assessment",
    questionText: "What is its function?", correctAnswer: "a", options: {a: "Tearing", b: "Cutting", c: "Grinding", d: "Dissolving"},
    hasDiagram: true, image};
  await db.doc(`syllabuses/${syllabusId}`).set({country: "Malaysia", level: "primary", year: 3, subject: "Science", languages: ["Tamil", "Chinese"]});
  await db.doc(`syllabuses/${syllabusId}/topics/human`).set({topicName: "Human beings"});
  const tracked = await writeQuestion(input);
  const unused = await createImportedQuestion({...input, id: "imported", sourceId: "tracker:1"});
  await db.doc(`${branch}/legacy-png`).set(input);
  await db.doc(`${branch}/legacy-svg`).set({...input, image: null, svg: "<svg></svg>"});
  await db.doc(`${blankBranch}/invalid`).set({...input, image: {description: "Missing Storage URL"}});
  await writeQuestion({...input, hasDiagram: false, image: null});
  const trackedRef = db.doc(`${branch}/${tracked.id}`);
  assert.equal((await trackedRef.get()).get("firstUsedAt"), null);

  const practiceId = "visual-inventory-practice";
  const question = content => ({syllabusId, topicId: "human", language: "Tamil", hasDiagram: true, questionId: content.id});
  await db.doc("practices/" + practiceId).set({type: "assessment", dateGenerated: new Date(), questions: [question(tracked)]});
  await db.doc("practices/visual-inventory-placement").set({type: "pre assessment", dateGenerated: new Date(), questions: [question(unused)]});
  const assigned = createPracticeAssignmentHandler();
  const first = new Date("2026-01-02T00:00:00Z");
  const later = new Date("2026-01-03T00:00:00Z");
  const event = (id, date) => ({params: {practiceId: id}, data: {createTime: {toDate: () => date}}});
  await Promise.all([assigned(event(practiceId, later)), assigned(event(practiceId, first))]);
  await assigned(event(practiceId, later));
  await assigned(event("visual-inventory-placement", later));
  await writeQuestion({...tracked, questionText: "Edited question"});
  assert.equal((await trackedRef.get()).get("firstUsedAt").toMillis(), first.getTime());
  assert.equal((await db.doc(`${branch}/${unused.id}`).get()).get("firstUsedAt"), null);

  const original = globalThis.firebase;
  const app = {firestore: () => db};
  globalThis.firebase = {apps: [app], app: () => app, firestore: () => db, initializeApp: () => app};
  try {
    const {listVisualQuestionInventory} = await import("../public/features/question/question_module.js");
    const rows = (await listVisualQuestionInventory()).filter(row => row.syllabusId === syllabusId);
    assert.equal(rows.length, 6);
    const easy = rows.find(row => row.language === "Tamil" && row.difficulty === "easy");
    assert.deepEqual([easy.total, easy.unused, easy.unknown], [3, 1, 1]);
    assert.ok(rows.filter(row => row !== easy).every(row => row.total === 0));
  } finally {
    globalThis.firebase = original;
  }
});
