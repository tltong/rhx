const { HttpsError, onCall } = require("firebase-functions/v2/https");
const { confirmChildCurriculum } = require("./features/guardian/guardian_module");

function createGuardianChildSetupHandler(confirm = confirmChildCurriculum) {
  return async request => {
    try {
      return await confirm(request.data, { auth: request.auth });
    } catch (error) {
      if (["invalid-argument", "unauthenticated", "permission-denied", "already-exists", "failed-precondition"].includes(error.code)) {
        throw new HttpsError(error.code, error.message);
      }
      console.error("Guardian curriculum confirmation failed", { code: error.code || "unknown" });
      throw new HttpsError("unavailable", "Couldn’t confirm the curriculum. Try again.");
    }
  };
}

module.exports = {
  createGuardianChildSetupHandler,
  guardianChildSetup: onCall({ region: "us-central1" }, createGuardianChildSetupHandler())
};
