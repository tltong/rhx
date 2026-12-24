import assert from "node:assert/strict";
import test from "node:test";

import { SignUpGuardian } from "./sign_up_guardian.js";

const confirmedConsent = { guardianAuthority: true, learningConsent: true };

test("email signup creates a guardian record keyed by the auth UID", async () => {
  let guardianInput = null;
  const useCase = new SignUpGuardian({
    guardianRepository: { getById: async () => null },
    createGuardian: {
      execute: async (input) => {
        guardianInput = input;
        return input;
      }
    },
    guardianAuthService: {
      signUpWithEmail: async () => ({
        uid: "guardian-1",
        email: "guardian@example.com"
      }),
      deleteEmailAccount: async () => ({ deleted: true })
    }
  });

  const result = await useCase.withEmail({
    name: "Guardian One",
    email: "guardian@example.com",
    password: "secret1",
    ...confirmedConsent
  });

  assert.equal(result.guardian.id, "guardian-1");
  assert.equal(guardianInput.authUid, "guardian-1");
  assert.equal(guardianInput.authType, "email");
  assert.equal(guardianInput.authMethod, "password");
  assert.deepEqual(guardianInput.consent, { version: "guardian-learning-v1" });
  assert.ok(guardianInput.registrationDate instanceof Date);
});

test("email signup deletes the new auth account when persistence fails", async () => {
  let rollbackCount = 0;
  const useCase = new SignUpGuardian({
    guardianRepository: { getById: async () => null },
    createGuardian: {
      execute: async () => {
        throw new Error("Firestore unavailable");
      }
    },
    guardianAuthService: {
      signUpWithEmail: async () => ({
        uid: "guardian-2",
        email: "guardian2@example.com"
      }),
      deleteEmailAccount: async () => {
        rollbackCount += 1;
      }
    }
  });

  await assert.rejects(
    useCase.withEmail({
      name: "Guardian Two",
      email: "guardian2@example.com",
      password: "secret2",
      ...confirmedConsent
    }),
    /Firestore unavailable/
  );
  assert.equal(rollbackCount, 1);
});

test("Google signup reuses an existing guardian record", async () => {
  let createCount = 0;
  const existingGuardian = { id: "guardian-3", authType: "google" };
  const useCase = new SignUpGuardian({
    guardianRepository: {
      getById: async () => existingGuardian
    },
    createGuardian: {
      execute: async () => {
        createCount += 1;
      }
    },
    guardianAuthService: {
      signUpWithGoogle: async () => ({
        user: {
          uid: "guardian-3",
          email: "guardian3@example.com",
          displayName: "Guardian Three"
        },
        additionalUserInfo: { isNewUser: false }
      })
    }
  });

  const result = await useCase.withGoogle(confirmedConsent);

  assert.equal(result.guardian, existingGuardian);
  assert.equal(result.isNewGuardian, false);
  assert.equal(createCount, 0);
});

test("both signup providers require authority and consent before authenticating", async () => {
  const useCase = new SignUpGuardian({
    guardianAuthService: {
      signUpWithEmail: () => assert.fail("Email signup should not be called"),
      signUpWithGoogle: () => assert.fail("Google signup should not be called")
    }
  });

  for (const partialConsent of [{ guardianAuthority: true }, { learningConsent: true }]) {
    await assert.rejects(useCase.withEmail(partialConsent), { code: "guardian/consent-required" });
    await assert.rejects(useCase.withGoogle(partialConsent), { code: "guardian/consent-required" });
  }
});

test("a new Google account gets the same consent record as an email account", async () => {
  const useCase = new SignUpGuardian({
    guardianRepository: { getById: async () => null },
    createGuardian: { execute: async (guardian) => guardian },
    guardianAuthService: {
      signUpWithGoogle: async () => ({
        user: { uid: "guardian-4", email: "guardian4@example.com", displayName: "Guardian Four" },
        additionalUserInfo: { isNewUser: true }
      })
    }
  });

  const result = await useCase.withGoogle(confirmedConsent);
  assert.equal(result.isNewGuardian, true);
  assert.deepEqual(result.guardian.consent, { version: "guardian-learning-v1" });
});

test("concurrent Google signup returns the record created by the other attempt", async () => {
  const guardian = { id: "guardian-5" };
  let reads = 0;
  const useCase = new SignUpGuardian({
    guardianRepository: { getById: async () => reads++ === 0 ? null : guardian },
    createGuardian: {
      execute: async () => { throw Object.assign(new Error(), { code: "already-exists" }); }
    },
    guardianAuthService: {
      signUpWithGoogle: async () => ({
        user: { uid: guardian.id, email: "guardian5@example.com" },
        additionalUserInfo: { isNewUser: true }
      }),
      deleteGoogleAccount: () => assert.fail("The existing account should be kept")
    }
  });

  const result = await useCase.withGoogle(confirmedConsent);
  assert.equal(result.guardian, guardian);
  assert.equal(result.isNewGuardian, false);
});
