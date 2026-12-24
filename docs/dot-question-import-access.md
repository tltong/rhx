# Dot question import access

This setup is independent of application releases. It prepares an importer identity
for the existing Standard 4 Maths and Science MCQ workflow. It does not deploy Hosting,
Functions or rules, and does not import any questions.

## One-time project setup

From an authorized Google Cloud Shell, review and execute
`scripts/setup-dot-question-import-access.sh --plan` first, then `--apply`.
The script verifies the project ID and number and the Firebase default bucket.
It provisions a dedicated service account and GitHub Workload Identity Federation.
Only a manually dispatched workflow at the exact `.github/workflows/dot-question-import.yml`
path on main of the immutable repository and owner IDs can impersonate the account.
Do not create/download a service account key.

The custom Firestore role allows database metadata, document reads/listing and creation
in the default database only. Firestore IAM is not collection-specific: this identity has
database-wide read/create capability, so it must be restricted to the trusted importer
workflow. It cannot update/delete existing documents. The Storage custom role permits
create/read only under `mcq-question-images/`, with no delete/overwrite or list permission.
No access to deployment, authorization or billing APIs is granted.

After the bootstrap, run the manual access-check workflow on main. It requests a
10-minute token and reads one syllabus year using a field mask, without printing data.
A green check demonstrates Authentication and a read, not a successful import.

## Before adding the write mode

1. Reconcile the existing production-only Codex workspaces with main before integrating
   the importer. Use the exact source ID prefix and live data schema used by the
   already-imported 54 questions; don't invent a new ID scheme.
2. Adapt the import CLI to explicitly accept federated Application Default Credentials
   for the verified project. Preserve its local dry run. Adapt imported-question parent
   records to create-if-absent (never upsert existing parents); guarantee the document
   write uses an absence precondition, not a merge or unconditional set. Unit/emulator
   tests must cover existing parents, retries, conflicts and no updates/deletes.
3. Read-only Drive access may be granted to the exact question bank folders and tracker
   sheets for the dedicated importer identity. Do not share unrelated files or expose
   private question contents or Drive file IDs in the public repository or public
   Action logs/artifacts. Dot's existing Drive connector can mark tracker rows after
   verified write/readback. Store any necessary private IDs in GitHub secrets (not
   workflow inputs, repo variables or source files). Request the minimal Drive scope
   only during the import workflow.
4. Resolve the exact six active Standard 4 syllabuses from production (three languages,
   Maths and Science). Validate every selected source, check the live group count
   and source ID, enforce the 30-per-group limit, and use serial checkpointed batches.
   Verify each actual Firestore record and corresponding image before marking
   its exact tracker row Imported. First test one trilingual family and rerun the same
   batch to confirm idempotency. Never import beyond the cap or copy flagged questions.
5. Do not use this workflow to deploy the app or consume OpenAI credits. If any existing
   code path needs broader IAM privileges, stop and change the importer instead.

The access check deliberately has no production write mode until the above integration
and tests are complete.
