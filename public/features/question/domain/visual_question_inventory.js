const difficulties = ["easy", "medium", "hard"];

export function countVisualQuestions(records) {
  const counts = new Map(difficulties.map(difficulty =>
    [difficulty, {difficulty, total: 0, unused: 0, unknown: 0}]
  ));
  for (const record of records) {
    const level = String(record.difficulty ?? "").trim().toLowerCase();
    const difficulty = counts.has(level) && level !== "other" ? level : "other";
    if (!counts.has(difficulty)) counts.set(difficulty, {difficulty, total: 0, unused: 0, unknown: 0});
    const count = counts.get(difficulty);
    count.total += 1;
    if (record.firstUsedAt === null) count.unused += 1;
    else if (!record.firstUsedAt?.toDate && !(record.firstUsedAt instanceof Date)) count.unknown += 1;
  }
  return [...counts.values()];
}
