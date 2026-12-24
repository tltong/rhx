const GUARDIANS_COLLECTION = "guardians";
const GUARDIAN_CONSENT_VERSION = "guardian-learning-v1";

const guardianAuthTypes = {
  EMAIL: "email",
  GOOGLE: "google"
};

const guardianSchema = {
  authUid: "string",
  name: "string",
  email: "string",
  registrationDate: "timestamp",
  authMethod: "string",
  authType: "string",
  consent: "map"
};

module.exports = {
  GUARDIANS_COLLECTION,
  GUARDIAN_CONSENT_VERSION,
  guardianAuthTypes,
  guardianSchema
};
