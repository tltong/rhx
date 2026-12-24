const assert = require("node:assert/strict");
const { test } = require("node:test");

test("Guardian confirmation validates the directory, stores private setups and replays safely", {
  skip: !process.env.FIRESTORE_EMULATOR_HOST
}, async () => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^(127\.0\.0\.1|localhost):\d+$/);
  assert.match(process.env.GCLOUD_PROJECT || "", /^demo-/);

  const { getFirestoreDb } = require("./utils/firebase/firebase_ops");
  const { createGuardianChildSetupHandler } = require("./guardian_child_setup");
  const { GUARDIAN_CONSENT_VERSION } = require("./schema/guardian_schema");
  const db = getFirestoreDb();
  const confirm = createGuardianChildSetupHandler();
  const uid = "setup-guardian";
  const malaysiaPrimary = { country: "Malaysia", level: "primary" };
  const chinese = { syllabusId: "fixture-math", subject: "Mathematics", language: "Chinese" };
  const malay = { ...chinese, language: "Bahasa Melayu" };
  const school = { ...malaysiaPrimary, name: "Fixture Directory School", status: "active", streamId: "setup-sjkc" };
  const setupCollection = db.collection("guardians").doc(uid).collection("childSetups");
  const data = {
    requestId: "fixture-directory", nickname: "Demo Child", country: "Malaysia", standard: 4,
    streamId: "setup-sjkc", schoolId: "fixture-school", subjects: [chinese]
  };
  const submit = (changes = {}, guardian = uid) => confirm({ data: { ...data, ...changes }, auth: { uid: guardian } });

  try {
    const batch = db.batch();
    const fixtures = {
      ["guardians/" + uid]: { consent: { version: GUARDIAN_CONSENT_VERSION, acceptedAt: new Date() } },
      "guardians/setup-no-consent": { name: "Fixture Guardian" },
      "syllabusScope/fixture-my": { country: "Malaysia", levels: { primary: { 4: true } } },
      "streams/setup-sk": { ...malaysiaPrimary, name: "SK" },
      "streams/setup-sjkc": { ...malaysiaPrimary, name: "SJKC" },
      "streams/setup-sk/years/4": { syllabuses: { "fixture-math": { language: malay.language } } },
      "streams/setup-sjkc/years/4": { syllabuses: { "fixture-math": { language: chinese.language } } },
      "syllabuses/fixture-math": {
        ...malaysiaPrimary, active: true, subject: chinese.subject, languages: [malay.language, chinese.language]
      },
      "schools/fixture-school": school
    };
    for (const [path, record] of Object.entries(fixtures)) batch.set(db.doc(path), record);
    await batch.commit();

    await assert.rejects(confirm({ data }), { code: "unauthenticated" });
    await assert.rejects(submit({}, "setup-no-consent"), { code: "permission-denied" });
    await assert.rejects(submit({ standard: 3 }), { code: "failed-precondition" });
    await assert.rejects(submit({ streamId: "setup-sk" }), { code: "failed-precondition" });
    await assert.rejects(submit({ manualSchoolName: "Fixture Manual School" }), { code: "invalid-argument" });
    await assert.rejects(submit({ subjects: [malay] }), { code: "failed-precondition" });
    assert.equal((await setupCollection.get()).size, 0);

    const [saved, replay] = await Promise.all([submit(), submit()]);
    assert.deepEqual(saved, {
      id: data.requestId, nickname: data.nickname, country: data.country, standard: data.standard,
      schoolName: school.name, subjects: [chinese]
    });
    assert.deepEqual(replay, saved);
    await assert.rejects(submit({ nickname: "A Different Nickname" }), { code: "already-exists" });
    const record = (await setupCollection.doc(data.requestId).get()).data();
    assert.equal(record.guardianId, uid);
    assert.equal(record.state, "curriculum-confirmed");
    assert.equal(record.schoolId, data.schoolId);

    const manual = await submit({
      requestId: "fixture-manual", schoolId: null, streamId: "setup-sk",
      manualSchoolName: "Fixture Manual School", subjects: [malay]
    });
    assert.equal(manual.schoolName, "Fixture Manual School");
    assert.deepEqual(manual.subjects, [malay]);
    assert.equal((await setupCollection.doc(manual.id).get()).data().schoolId, null);
    assert.equal((await db.collection("schools").get()).size, 1);
    assert.equal((await db.collection("students").get()).size, 0);

    await db.doc("schools/fixture-school").update({ status: "archived" });
    await assert.rejects(submit({ requestId: "fixture-stale" }), { code: "failed-precondition" });
    assert.deepEqual(await submit(), saved);
    assert.equal((await setupCollection.get()).size, 2);
  } finally {
    await db.terminate();
  }
});
