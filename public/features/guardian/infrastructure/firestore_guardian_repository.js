import { Guardian } from "../domain/guardian.js";
import { GuardianRepository } from "../domain/guardian_repository.js";
import {
  GUARDIANS_COLLECTION,
  guardianAuthTypes
} from "../../../config/firebase/guardian_schema.js";
import {
  createDocumentIfAbsent,
  getDocumentRef,
  getFirebaseNamespace,
  getFirestoreDb,
  readDocument
} from "../../../utils/firebase/firebase_ops.js";

const GUARDIAN_AUTH_TYPE_VALUES = new Set(Object.values(guardianAuthTypes));

function toGuardian(data) {
  if (!data) {
    return null;
  }

  return new Guardian({
    id: data.id,
    authUid: data.authUid,
    name: data.name,
    email: data.email,
    registrationDate: data.registrationDate,
    authMethod: data.authMethod,
    authType: data.authType,
    consent: data.consent
  });
}

function toGuardianRecord(guardian) {
  if (!GUARDIAN_AUTH_TYPE_VALUES.has(guardian.authType)) {
    throw new Error(
      `authType must be one of: ${Object.values(guardianAuthTypes).join(", ")}.`
    );
  }

  return {
    authUid: guardian.authUid,
    name: guardian.name,
    email: guardian.email,
    registrationDate: guardian.registrationDate,
    authMethod: guardian.authMethod,
    authType: guardian.authType,
    consent: toConsentRecord(guardian.consent)
  };
}

function toConsentRecord({ version }) {
  return { version, acceptedAt: getFirebaseNamespace().firestore.FieldValue.serverTimestamp() };
}

export class FirestoreGuardianRepository extends GuardianRepository {
  async getById(guardianId) {
    const data = await readDocument(GUARDIANS_COLLECTION, guardianId);

    return toGuardian(data);
  }

  async save(guardian) {
    await createDocumentIfAbsent(
      GUARDIANS_COLLECTION,
      guardian.id,
      toGuardianRecord(guardian)
    );

    return guardian;
  }

  async recordConsent(guardianId, consent) {
    const reference = getDocumentRef(GUARDIANS_COLLECTION, guardianId);
    await getFirestoreDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists) {
        throw new Error("No Guardian profile was found for this account.");
      }
      const existing = snapshot.data().consent;
      if (existing?.version === consent.version && existing.acceptedAt) {
        return;
      }
      transaction.update(reference, { consent: toConsentRecord(consent) });
    });
  }

  async getChildSetup(guardianId, setupId) {
    return readDocument(GUARDIANS_COLLECTION + "/" + guardianId + "/childSetups", setupId, { source: "server" });
  }
}
