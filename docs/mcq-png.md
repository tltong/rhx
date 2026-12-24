# PNG visuals for multiple-choice questions

A visual MCQ keeps `hasDiagram: true` and stores an `image` reference with a Storage path, download URL and description. The bytes live in the project's default Firebase Storage bucket under `mcq-question-images/{sha256}.png`. The description serves as alt text and provides the Tutor with the visual details. A text-only MCQ carries no image.

Topic practice and subject assessments look for unused questions first and prefer supplied questions. Topic practice uses the topic's existing diagram allocation, so configure a positive diagram percentage on topics that should draw from the visual pool. Placement builds its own tests using the configured difficulty and visual split. Demo keeps its own selection flow.

For pool shortages, OpenAI generates the MCQ and any required PNG through the existing LLM utility. A second OpenAI request inspects the actual PNG and solves the question. An illegible, mismatched or unsolvable visual fails the generation before the question can enter the pool. Administration uses the existing authenticated image-generation function, with a verified site-admin check for MCQ generation. Preview images are returned to the admin browser without being stored.

## Import from Drive

Keep the tracker and the per-question `question.json` and `photo.png` files. Download the directories and prepare a manifest next to them with one object per tracker row. Use the Firebase IDs of the intended syllabus and topic and the exact syllabus language. Prefix each tracker ID with a stable identifier for its tracker, so IDs from different trackers can coexist. Use a distinct source ID for each translation.

```json
[
  {
    "sourceId": "year4-mcq-tracker:Q001",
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

Deploy Hosting and the Functions that generate MCQs together. Configure the existing OpenAI secret and the project's default Storage bucket. SVG-only MCQs are excluded from new selection. Any old assignments, placement tests or assessment records referencing those visuals need retirement or replacement as part of the separate data cutover. The importer does not delete historical records.
