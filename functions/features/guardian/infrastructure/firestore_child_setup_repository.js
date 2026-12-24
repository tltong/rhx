const { getFirestoreDb } = require("../../../utils/firebase/firebase_ops");
const { GUARDIAN_CONSENT_VERSION, GUARDIANS_COLLECTION } = require("../../../schema/guardian_schema");
const {
  PRIMARY, problem, documentId, standardIsAvailable, schoolMatches, assignmentEntries, resolveSubjects
} = require("../domain/child_curriculum");

function receipt(data, id) {
  return {
    id, nickname: data.nickname, country: data.country, standard: data.standard,
    schoolName: data.schoolName, subjects: data.subjects
  };
}

function createFirestoreChildSetupRepository(getDb = getFirestoreDb) {
  return {
    async confirm(uid, input, requestHash, confirmedAt) {
      const db = getDb();
      const guardianRef = db.collection(GUARDIANS_COLLECTION).doc(uid);
      const setupRef = guardianRef.collection("childSetups").doc(input.requestId);

      return db.runTransaction(async transaction => {
        const [guardian, existing] = await Promise.all([transaction.get(guardianRef), transaction.get(setupRef)]);
        const consent = guardian.data()?.consent;
        if (consent?.version !== GUARDIAN_CONSENT_VERSION || !consent.acceptedAt) {
          throw problem("Record Guardian consent before confirming the curriculum.", "permission-denied");
        }

        if (existing.exists) {
          const saved = existing.data();
          if (saved.requestHash !== requestHash) throw problem("This setup has already been confirmed.", "already-exists");
          return receipt(saved, existing.id);
        }

        const streamRef = db.collection("streams").doc(input.streamId);
        const scopeQuery = db.collection("syllabusScope").where("country", "==", input.country).limit(1);
        const [stream, year, scopes, schoolSnapshot] = await Promise.all([
          transaction.get(streamRef),
          transaction.get(streamRef.collection("years").doc(String(input.standard))),
          transaction.get(scopeQuery),
          input.schoolId ? transaction.get(db.collection("schools").doc(input.schoolId)) : null
        ]);
        if (!standardIsAvailable(input, stream.data(), scopes.docs[0]?.data())) {
          throw problem("This school stream and Standard are unavailable. Check the curriculum again.", "failed-precondition");
        }

        const school = schoolSnapshot?.data();
        if (input.schoolId && !schoolMatches(input, school)) {
          throw problem("The selected school or its stream changed. Choose the school again.", "failed-precondition");
        }

        const entries = assignmentEntries(year.data()?.syllabuses);
        const syllabuses = await Promise.all(entries.map(async ([id]) => {
          const syllabus = await transaction.get(db.collection("syllabuses").doc(documentId(id, "Syllabus")));
          return syllabus.data();
        }));
        const subjects = resolveSubjects(input, entries, syllabuses);
        const record = {
          guardianId: uid,
          nickname: input.nickname,
          country: input.country,
          level: PRIMARY,
          standard: input.standard,
          streamId: input.streamId,
          schoolId: input.schoolId,
          schoolName: school?.name ?? input.manualSchoolName,
          subjects,
          state: "curriculum-confirmed",
          confirmedAt,
          requestHash
        };
        transaction.create(setupRef, record);
        return receipt(record, setupRef.id);
      });
    }
  };
}

module.exports = { createFirestoreChildSetupRepository };
