export const GUARDIANS_COLLECTION = "guardians";
export const GUARDIAN_CONSENT_VERSION = "guardian-learning-v1";

export const guardianAuthTypes = {
  EMAIL: "email",
  GOOGLE: "google"
};

export const guardianSchema = {
  authUid: "string",
  name: "string",
  email: "string",
  registrationDate: "timestamp",
  authMethod: "string",
  authType: "string",
  consent: "map"
};

export default {
  GUARDIANS_COLLECTION,
  guardianAuthTypes,
  guardianSchema
};
