# ReadyHeroX Hosting release access

This is a manual, keyless Hosting-only release workflow. It does not grant or deploy Functions, Firestore rules, Storage permissions or question data. It trusts the exact main-branch workflow only and requires an expected main revision plus a successfully tested merged PR for release. The independent importer identity remains separate.

Run `bash scripts/setup-dot-hosting-release-access.sh --plan` first. A project owner may run `--apply` in Google Cloud Shell; no deployment runs during provisioning. The roles are Firebase Hosting Admin (Hosting resources in ReadyHeroX) and API Keys Viewer (required by the Firebase CLI for Hosting deployments), not project Owner/Editor. No service account keys are created.

After the PR is tested and merged, manually run the workflow on main in check mode with the exact main SHA. Only after the read-only check succeeds, run release mode with the exact same SHA and merged PR number. The workflow checks the PR's successful Demo tests run, refuses a stale main, deploys only Hosting and compares live files with the tested revision.

References: https://firebase.google.com/docs/projects/iam/roles-predefined-product#firebase-hosting-roles and https://firebase.google.com/docs/cli/.
