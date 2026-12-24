const { createHash } = require("node:crypto");
const { problem, parseConfirmation } = require("../domain/child_curriculum");

function createConfirmChildCurriculum({ repository, now = () => new Date() }) {
  return async (raw, context) => {
    const uid = context.auth?.uid;
    if (!uid) throw problem("Sign in as a Guardian to confirm the curriculum.", "unauthenticated");
    const input = parseConfirmation(raw);
    const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    return repository.confirm(uid, input, requestHash, now());
  };
}

module.exports = { createConfirmChildCurriculum };
