const { createConfirmChildCurriculum } = require("./application/confirm_child_curriculum");
const { createFirestoreChildSetupRepository } = require("./infrastructure/firestore_child_setup_repository");

const confirmChildCurriculum = createConfirmChildCurriculum({ repository: createFirestoreChildSetupRepository() });

module.exports = { confirmChildCurriculum };
