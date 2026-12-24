# PNG visuals for multiple-choice questions

A visual MCQ keeps `hasDiagram: true` and stores an `image` reference with a Storage path, download URL and description. The bytes live in the project's default Firebase Storage bucket under `mcq-question-images/{sha256}.png`. The description serves as alt text and provides the Tutor with the visual details. A text-only MCQ carries no image.

Topic practice and subject assessments look for unused questions first and prefer supplied questions. Topic practice uses the topic's existing diagram allocation, so configure a positive diagram percentage on topics that should draw from the visual pool. Placement builds its own tests using the configured difficulty and visual split. Demo keeps its own selection flow.

For pool shortages, OpenAI generates the MCQ and any required PNG through the existing LLM utility. A second OpenAI request inspects the actual PNG and solves the question. An illegible, mismatched or unsolvable visual fails the generation before the question can enter the pool. Administration uses the existing authenticated image-generation function, with a verified site-admin check for MCQ generation. Preview images are returned to the admin browser without being stored.

## Import from Drive

Keep the tracker and the per-question `question.json` and `photo.png` files. Download the directories and prepare a manifest next to them with one object per tracker row. Use the Firebase IDs of the intended syllabus and topic and the exact syllabus language. The December 24 pilot used `drive:<spreadsheetFileId>:<questionRowId>` for each source ID. Reuse that convention for later imports from the same trackers. Each translation has its own question row ID. Keep live manifests and question files outside the repository.

```json
[
  {
    "sourceId": "drive:spreadsheet-file-id:Q001",
    "syllabusId": "firebase-syllabus-id",
    "topicId": "firebase-topic-id",
    "language": "Chinese",
    "difficulty": "medium",
    "directory": "Q001"
  }
]
```

Validate the local files and duplicates with `node scripts/import-mcq-questions.cjs --manifest /path/to/manifest.json`. To upload, add `--apply --project PROJECT --bucket BUCKET` using the configured Firebase credential for that project. The importer checks the live syllabus, topic and language before any uploads, skips matching imports and rejects conflicts. Supplied questions enter the regular MCQ pool.

## Cutover

The December 24 production release used `bash scripts/deploy-firebase.sh mcq-release` to publish Hosting, Firestore rules and the eight Functions involved in visual MCQ use. The rules preserve the guardian access and consent rules that were already active in production. The release requires the existing OpenAI secret and the project's default Storage bucket.

SVG-only MCQs are excluded from new selection. For the December 24 cutover, the open assignments and placement tests that still depended on SVG received PNG equivalents with their original question records and answers preserved. This compatibility work and the 54-question pilot were separate Firebase data operations. The recovery branch contains source code and synthetic test fixtures.

The Visual Question Bank dashboard counts PNG questions under configured syllabuses. Deploy the Firestore rules and the `onStudentPracticeAssigned` trigger before seeding the pool. The trigger records an assignment after Firestore delivers the event. Subject assessment publication records usage in the same transaction as the assessment. Existing PNG records without a first-use field show as unknown until usage is recorded.

To check the dashboard layout with synthetic counts, serve `public/` at `http://127.0.0.1:8769` and run `node scripts/test-visual-question-bank-browser.cjs`. The browser script accepts `VISUAL_QUESTION_BANK_TEST_ORIGIN` for another localhost port and `CHROME_BIN` for a Chrome or Chromium executable.
