import { studentLevels } from "../../../../config/firebase/student_schema.js";
import { getStreamById } from "../../../stream/stream_module.js?v=20261104-fill-preassessment-v3";
import { getSyllabusById } from "../../../syllabus/syllabus_module.js?v=20261104-fill-preassessment-v3";

export const MALAYSIA = "Malaysia";
export const PRIMARY = studentLevels.PRIMARY;

const MALAYSIAN_STREAMS = new Map([
  ["SK", "SK · Sekolah Kebangsaan"],
  ["SJKC", "SJK(C) · Chinese national-type"]
]);

export function streamLabel(stream) {
  return stream.country === MALAYSIA
    ? MALAYSIAN_STREAMS.get(stream.name.toUpperCase().replace(/[^A-Z]/g, ""))
    : stream.name;
}

export async function loadChildCurriculum({ country, streamId, standard }, scope) {
  if (scope?.levels?.[PRIMARY]?.[standard] !== true) return null;

  const stream = await getStreamById(streamId);
  const assignments = stream?.getYearAssignment(standard)?.syllabuses;
  if (!stream || stream.country !== country || stream.level !== PRIMARY || !streamLabel(stream)
    || !assignments?.length) return null;

  const syllabuses = await Promise.all(assignments.map(({ syllabusId }) => getSyllabusById(syllabusId)));
  const subjects = [];
  for (const [index, syllabus] of syllabuses.entries()) {
    const { syllabusId, language } = assignments[index];
    if (!syllabus?.active || syllabus.country !== country || syllabus.level !== PRIMARY
      || !language || !syllabus.languages.includes(language)) return null;
    subjects.push({ syllabusId, subject: syllabus.subject, language });
  }
  return { stream, subjects };
}
