const readBatchSize = 8;

export async function listVisualQuestionInventory({listSyllabuses, repository}) {
  const syllabuses = await listSyllabuses();
  const branches = syllabuses.flatMap(syllabus => syllabus.topics.flatMap(topic =>
    syllabus.languages.map(language => ({
      syllabusId: syllabus.id,
      topicId: topic.id,
      country: syllabus.country,
      level: syllabus.level,
      year: syllabus.year,
      subject: syllabus.subject,
      topic: topic.topicName,
      language,
    }))
  ));
  const rows = [];
  for (let offset = 0; offset < branches.length; offset += readBatchSize) {
    const batch = await Promise.all(branches.slice(offset, offset + readBatchSize).map(async branch => {
      const counts = await repository.getVisualQuestionCounts(branch);
      return counts.map(count => ({...branch, ...count}));
    }));
    rows.push(...batch.flat());
  }
  return rows.sort((first, second) =>
    first.country.localeCompare(second.country)
    || first.level.localeCompare(second.level)
    || first.year - second.year
    || first.subject.localeCompare(second.subject)
    || first.topic.localeCompare(second.topic)
    || first.language.localeCompare(second.language)
  );
}
