const PRIMARY = "primary";
const MALAYSIAN_STREAMS = new Set(["SK", "SJKC"]);
const MAX_SUBJECTS = 100;

function problem(message, code = "invalid-argument") {
  return Object.assign(new Error(message), { code });
}

function inputObject(input, fields) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw problem("Provide the child setup details.");
  }
  if (Object.keys(input).some(key => !fields.includes(key))) {
    throw problem("The child setup contains an unexpected field.");
  }
  return input;
}

function text(value, field, max = 200) {
  const normalized = typeof value === "string" ? value.normalize("NFKC").trim().replace(/\s+/gu, " ") : "";
  if (!normalized || normalized.length > max) {
    throw problem(field + " must contain 1–" + max + " characters.");
  }
  return normalized;
}

function documentId(value, field) {
  const normalized = text(value, field, 128);
  if (normalized.includes("/") || [".", ".."].includes(normalized)) {
    throw problem(field + " is invalid.");
  }
  return normalized;
}

function parseConfirmation(raw) {
  const input = inputObject(raw, [
    "requestId", "nickname", "country", "standard", "streamId", "schoolId", "manualSchoolName", "subjects"
  ]);
  const schoolId = input.schoolId == null ? null : documentId(input.schoolId, "School");
  const manualSchoolName = input.manualSchoolName == null ? null : text(input.manualSchoolName, "School name");
  if (schoolId && manualSchoolName) throw problem("Choose a directory school or enter one manually.");

  if (!Number.isInteger(input.standard) || input.standard < 1 || input.standard > 6) {
    throw problem("Choose a Standard from 1 to 6.");
  }
  if (!Array.isArray(input.subjects) || !input.subjects.length || input.subjects.length > MAX_SUBJECTS) {
    throw problem("Review the assigned subjects before confirming.");
  }

  const subjects = input.subjects.map(rawSubject => {
    const entry = inputObject(rawSubject, ["syllabusId", "subject", "language"]);
    return {
      syllabusId: documentId(entry.syllabusId, "Syllabus"),
      subject: text(entry.subject, "Subject"),
      language: text(entry.language, "Language")
    };
  }).sort((first, second) => first.syllabusId.localeCompare(second.syllabusId));

  return {
    requestId: documentId(input.requestId, "Request ID"),
    nickname: text(input.nickname, "Child nickname", 36),
    country: text(input.country, "Country"),
    standard: input.standard,
    streamId: documentId(input.streamId, "School stream"),
    schoolId,
    manualSchoolName,
    subjects
  };
}

function standardIsAvailable(input, stream, scope) {
  const grades = (scope?.levels ?? scope)?.primary;
  return grades?.[input.standard] === true
    && stream?.country === input.country
    && stream.level === PRIMARY
    && (input.country !== "Malaysia" || MALAYSIAN_STREAMS.has(stream.name?.toUpperCase().replace(/[^A-Z]/g, "")));
}

function schoolMatches(input, school) {
  return school?.status === "active" && school.country === input.country
    && school.level === PRIMARY && school.streamId === input.streamId;
}

function assignmentEntries(assignments) {
  const entries = Object.entries(assignments ?? {}).sort(([first], [second]) => first.localeCompare(second));
  if (!entries.length || entries.length > MAX_SUBJECTS) {
    throw problem("No curriculum is available for this school stream and Standard.", "failed-precondition");
  }
  return entries;
}

function resolveSubjects(input, entries, syllabuses) {
  const subjects = entries.map(([syllabusId, assignment], index) => {
    const syllabus = syllabuses[index];
    const language = assignment?.language;
    if (!syllabus?.active || syllabus.country !== input.country || syllabus.level !== PRIMARY
      || !syllabus.subject || !language || !syllabus.languages?.includes(language)) {
      throw problem("An assigned subject is unavailable. Check the curriculum again.", "failed-precondition");
    }
    return { syllabusId, subject: text(syllabus.subject, "Subject"), language: text(language, "Language") };
  });
  if (JSON.stringify(subjects) !== JSON.stringify(input.subjects)) {
    throw problem("The assigned subjects changed. Check the curriculum again.", "failed-precondition");
  }
  return subjects;
}

module.exports = {
  PRIMARY, problem, parseConfirmation, documentId, standardIsAvailable, schoolMatches, assignmentEntries, resolveSubjects
};
