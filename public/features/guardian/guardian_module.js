import { CreateGuardian } from "./application/create_guardian.js";
import { GetGuardian } from "./application/get_guardian.js";
import { SignInGuardian } from "./application/sign_in_guardian.js";
import { requireGuardianConsent, SignUpGuardian } from "./application/sign_up_guardian.js?v=20261212-g04";
import { GuardianAuthService } from "./auth/guardian_auth_service.js?v=20261208-entry-access";
import { FirestoreGuardianRepository } from "./infrastructure/firestore_guardian_repository.js?v=20261212-g04";
import { confirmChildSetup } from "./infrastructure/child_setup_gateway.js";

const guardianRepository = new FirestoreGuardianRepository();
const guardianAuthService = new GuardianAuthService();
const createGuardian = new CreateGuardian(guardianRepository);
const getGuardian = new GetGuardian(guardianRepository);
const signInGuardian = new SignInGuardian({
  guardianRepository,
  guardianAuthService
});
const signUpGuardian = new SignUpGuardian({
  guardianRepository,
  createGuardian,
  guardianAuthService
});

async function signUpGuardianWithEmail(input) {
  return signUpGuardian.withEmail(input);
}

async function signUpGuardianWithGoogle(input) {
  return signUpGuardian.withGoogle(input);
}

async function signInGuardianWithEmail(input) {
  return signInGuardian.withEmail(input);
}

async function signInGuardianWithGoogle() {
  return signInGuardian.withGoogle();
}

async function sendGuardianPasswordReset(email) {
  return guardianAuthService.sendPasswordReset(email);
}

async function getGuardianById(guardianId) {
  return getGuardian.execute(guardianId);
}

async function recordGuardianConsent(input) {
  const consent = requireGuardianConsent(input);
  const { uid } = guardianAuthService.requireCurrentUser();
  await guardianRepository.recordConsent(uid, consent);
}

async function getGuardianChildSetup(setupId) {
  const { uid } = guardianAuthService.requireCurrentUser();
  return guardianRepository.getChildSetup(uid, setupId);
}

async function signOutGuardian() {
  return guardianAuthService.signOut();
}

function onGuardianAuthStateChanged(callback) {
  return guardianAuthService.onAuthStateChanged(callback);
}

export {
  confirmChildSetup,
  getGuardianById,
  getGuardianChildSetup,
  onGuardianAuthStateChanged,
  recordGuardianConsent,
  sendGuardianPasswordReset,
  signInGuardianWithEmail,
  signInGuardianWithGoogle,
  signOutGuardian,
  signUpGuardianWithEmail,
  signUpGuardianWithGoogle
};
