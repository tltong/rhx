const {createHash} = require("node:crypto");
const {readFile} = require("node:fs/promises");
const path = require("node:path");
const {parseArgs} = require("node:util");
const {createRequire} = require("node:module");

const modules = createRequire(path.resolve(__dirname, "../functions/package.json"));
const {initializeFirebaseServiceAccount} = modules("./utils/firebase/firebase_auth");
const {getSyllabusById} = modules("./features/syllabus/syllabus_module");
const {createImportedQuestion, getQuestion} = modules("./features/question/question_module");
const {uploadQuestionPng, validateQuestionPng} = modules("./features/question_generator/question_generator_module");

function text(value, field, maxLength = Infinity) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) throw new Error(`Invalid ${field}.`);
  return value.trim();
}

async function loadQuestion(row, root) {
  const sourceId = text(row.sourceId, "source ID", 256);
  const syllabusId = text(row.syllabusId, "syllabus ID");
  const topicId = text(row.topicId, "topic ID");
  const language = text(row.language, "language");
  const difficulty = text(row.difficulty, "difficulty").toLowerCase();
  if (![syllabusId, topicId].every(id => !/[\/\\]/.test(id) && id !== "." && id !== "..") ||
      !["easy", "medium", "hard"].includes(difficulty)) throw new Error("Invalid syllabus, topic or difficulty.");
  const directory = path.resolve(root, text(row.directory, "question folder"));
  const relative = path.relative(root, directory);
  if (relative === ".." || relative.startsWith(".." + path.sep)) throw new Error("Question folder must be within the manifest directory.");
  const draft = JSON.parse((await readFile(path.join(directory, "question.json"), "utf8")).replace(/^\uFEFF/, ""));
  const bytes = await readFile(path.join(directory, "photo.png"));
  await validateQuestionPng(bytes);
  const originalOptions = draft.options;
  if (!originalOptions || Object.keys(originalOptions).length !== 4 ||
      new Set(Object.keys(originalOptions).map(key => key.toUpperCase())).size !== 4) throw new Error("Provide four options.");
  const options = Object.fromEntries("abcd".split("").map(letter => [letter, text(originalOptions[letter.toUpperCase()] ?? originalOptions[letter], "option " + letter)]));
  if (new Set(Object.values(options).map(option => option.normalize("NFKC").toLowerCase())).size !== 4) throw new Error("Options must be distinct.");
  const correctAnswer = text(draft.correct_option, "correct option").toLowerCase();
  if (!Object.hasOwn(options, correctAnswer)) throw new Error("The correct option must be A–D.");
  return {
    question: {id: "drive-" + createHash("sha256").update(sourceId).digest("hex"), sourceId, syllabusId, topicId, language, difficulty,
      questionText: text(draft.question, "question"), explanation: text(draft.explanation, "explanation"),
      correctAnswer, options, hasDiagram: true, group: "assessment"},
    bytes,
    description: text(draft.photo_description, "photo description", 4000),
  };
}

function matches(existing, question, description, bytes) {
  const checksum = createHash("sha256").update(bytes).digest("hex");
  return ["questionText", "correctAnswer", "difficulty", "sourceId", "explanation"].every(field => existing[field] === question[field])
    && ["a", "b", "c", "d"].every(key => existing.options[key] === question.options[key])
    && existing.image?.description === description
    && existing.image?.storagePath === `mcq-question-images/${checksum}.png`;
}

async function main() {
  const {values} = parseArgs({options: {manifest: {type: "string"}, project: {type: "string"}, bucket: {type: "string"}, apply: {type: "boolean"}}});
  if (!values.manifest) throw new Error("Use --manifest FILE to validate an import. Add --apply --project ID --bucket NAME to save.");
  const rows = JSON.parse(await readFile(values.manifest, "utf8"));
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("The manifest must be a nonempty array.");
  const planned = [], ids = new Set(), failures = [];
  for (const [index, row] of rows.entries()) {
    try {
      const item = await loadQuestion(row, path.dirname(path.resolve(values.manifest)));
      if (ids.has(item.question.sourceId)) throw new Error("Duplicate source ID.");
      ids.add(item.question.sourceId);
      planned.push(item);
    } catch (error) {
      failures.push({row: index + 1, reason: error.message});
    }
  }
  if (failures.length) {
    console.error(JSON.stringify({valid: planned.length, failures}));
    process.exitCode = 1;
    return;
  }
  if (!values.apply) {
    console.log(JSON.stringify({valid: planned.length, applied: false}));
    return;
  }

  const credential = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "null");
  if (!values.project || !values.bucket || credential?.project_id !== values.project ||
      ![values.project + ".appspot.com", values.project + ".firebasestorage.app"].includes(values.bucket)) {
    throw new Error("The Firebase credential and default Storage bucket must match the explicit --project.");
  }
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_STORAGE_EMULATOR_HOST) throw new Error("This importer requires a consistent live Firebase target.");
  initializeFirebaseServiceAccount({credentials: credential, projectId: values.project, storageBucket: values.bucket});
  const syllabuses = new Map(), pending = [];
  let skipped = 0;
  for (const item of planned) {
    const {question, bytes, description} = item;
    if (!syllabuses.has(question.syllabusId)) syllabuses.set(question.syllabusId, await getSyllabusById(question.syllabusId));
    const syllabus = syllabuses.get(question.syllabusId);
    if (!syllabus?.languages.includes(question.language) || !syllabus.topics.some(topic => topic.id === question.topicId)) {
      throw new Error(`Check the syllabus, topic and language for ${question.sourceId}.`);
    }
    const reference = {...question, questionId:question.id};
    const existing = await getQuestion(reference);
    if (!existing) pending.push(item);
    else if (matches(existing, question, description, bytes)) skipped++;
    else throw new Error(`A different question already uses ${question.sourceId}.`);
  }
  let imported = 0;
  for (const {question, bytes, description} of pending) {
    const image = await uploadQuestionPng(bytes, description);
    try {
      await createImportedQuestion({...question, image});
      imported++;
    } catch (error) {
      if (error.code !== "already-exists") throw error;
      const existing = await getQuestion({...question, questionId:question.id});
      if (!existing || !matches(existing, question, description, bytes)) throw error;
      skipped++;
    }
  }
  console.log(JSON.stringify({project: values.project, imported, skipped}));
}

if (require.main === module) main().catch(error => {
  // Provider and credential errors may contain request data. Report only their codes.
  console.error(error.code ? `Import failed (${error.code}).` : error.message);
  process.exitCode = 1;
});
