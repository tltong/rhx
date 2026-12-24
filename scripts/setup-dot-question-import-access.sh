#!/usr/bin/env bash
# Provision a keyless, create-only question importer. No app release or data import.
set -euo pipefail
umask 077
project=readyherox
project_number=788606405643
bucket=readyherox.firebasestorage.app
account_id=rhx-dot-question-import
account="${account_id}@${project}.iam.gserviceaccount.com"
pool=rhx-dot-import
provider=github
repo_id=1296445391
owner_id=13938342
workflow='tltong/rhx/.github/workflows/dot-question-import.yml@refs/heads/main'
condition="assertion.repository_id == '${repo_id}' && assertion.repository_owner_id == '${owner_id}' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == '${workflow}' && assertion.event_name == 'workflow_dispatch'"
mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
principal="principalSet://iam.googleapis.com/projects/${project_number}/locations/global/workloadIdentityPools/${pool}/attribute.repository_id/${repo_id}"
db_role=RhxDotQuestionCreate
image_role=RhxDotQuestionImages
db_permissions='datastore.databases.get,datastore.entities.get,datastore.entities.list,datastore.entities.create'
image_permissions='storage.objects.create,storage.objects.get'
db_expression="resource.name == 'projects/${project}/databases/(default)'"
db_condition="expression=${db_expression},title=RHX_Dot_default_database_create"
image_expression="resource.name.startsWith('projects/_/buckets/${bucket}/objects/mcq-question-images/')"
image_condition="expression=${image_expression},title=RHX_Dot_question_images"
case "${1:---plan}" in
  --plan|--apply) ;;
  *) echo "Usage: $0 [--plan|--apply]" >&2; exit 2 ;;
esac
cat <<PLAN
Project: $project ($project_number)
Importer account: $account
Trust: manual GitHub Actions workflow $workflow only
Firestore: read and create in the default database; IAM is database-wide,
not collection-specific. No document update/delete or database admin rights.
Storage: create/read ONLY mcq-question-images/ in gs://$bucket.
No keys, no deployment roles, no Firebase rules or app data changes.
Enable IAM, STS, IAM Credentials, Drive and Sheets APIs if necessary.
Drive file access is separate; do not share other files.
PLAN
[[ "${1:---plan}" == --apply ]] || exit 0
command -v gcloud >/dev/null || { echo 'Run this in Google Cloud Shell.' >&2; exit 1; }
command -v python3 >/dev/null || exit 1
active="$(gcloud auth list --filter=status:ACTIVE --format='value(account)')"
[[ -n "$active" ]] || { echo 'No active Google Cloud account; authenticate in Cloud Shell first.' >&2; exit 1; }
actual="$(gcloud projects describe "$project" --format='value(projectNumber)')"
[[ "$actual" == "$project_number" ]] || { echo 'Project number mismatch.' >&2; exit 1; }
# The published app config was confirmed to name this bucket. Verify that it exists
# in the same project before changing any role bindings.
gcloud storage buckets describe "gs://$bucket" --raw --format=json | python3 -c 'import json,sys; x=json.load(sys.stdin); p=x.get("project_number",x.get("projectNumber")); assert str(p)==sys.argv[1], "Bucket project mismatch"' "$project_number"
printf 'Type %s to apply the above permissions: ' "$project"
read -r answer
[[ "$answer" == "$project" ]] || { echo 'Cancelled; no change.'; exit 1; }

gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com drive.googleapis.com sheets.googleapis.com --project="$project" --quiet
# Create only if absent. A failing list command stops instead of assuming absence.
found="$(gcloud iam service-accounts list --project="$project" --filter="email=$account" --format='value(email)')"
if [[ -z "$found" ]]; then
  gcloud iam service-accounts create "$account_id" --project="$project" --display-name='RHX Dot question importer' --quiet
elif [[ "$found" != "$account" ]]; then
  echo 'Unexpected service account result.' >&2; exit 1
fi
# Refuse an existing account with unrelated project roles or user-managed keys.
gcloud projects get-iam-policy "$project" --format=json | python3 -c '
import json,sys
member="serviceAccount:"+sys.argv[1]
expected={(sys.argv[2],sys.argv[4],"RHX_Dot_default_database_create"),(sys.argv[3],sys.argv[5],"RHX_Dot_question_images")}
actual={(b.get("role"),b.get("condition",{}).get("expression"),b.get("condition",{}).get("title")) for b in json.load(sys.stdin).get("bindings",[]) if member in b.get("members",[])}
assert actual <= expected, "Unexpected existing project binding for importer; review first."
' "$account" "projects/$project/roles/$db_role" "projects/$project/roles/$image_role" "$db_expression" "$image_expression"
keys="$(gcloud iam service-accounts keys list --iam-account="$account" --project="$project" --managed-by=user --format='value(name)')"
[[ -z "$keys" ]] || { echo 'Unexpected user-managed key; review existing importer identity first.' >&2; exit 1; }

ensure_role() {
  local id="$1" permissions="$2" title="$3" found
  found="$(gcloud iam roles list --project="$project" --filter="name=projects/$project/roles/$id" --format='value(name)')"
  if [[ -z "$found" ]]; then
    gcloud iam roles create "$id" --project="$project" --title="$title" --permissions="$permissions" --stage=GA --quiet
  fi
  gcloud iam roles describe "$id" --project="$project" --format=json | python3 -c 'import json,sys; d=json.load(sys.stdin); assert not d.get("deleted") and set(d.get("includedPermissions",[]))==set(sys.argv[1].split(",")), "Existing role permissions differ; refusing to broaden them"' "$permissions"
}
ensure_role "$db_role" "$db_permissions" "RHX Dot read/create documents"
ensure_role "$image_role" "$image_permissions" "RHX Dot read/create question images"

pool_name="projects/$project_number/locations/global/workloadIdentityPools/$pool"
provider_name="$pool_name/providers/$provider"
existing_pool="$(gcloud iam workload-identity-pools list --project="$project" --location=global --filter="name=$pool_name" --format='value(name)')"
if [[ -z "$existing_pool" ]]; then
  gcloud iam workload-identity-pools create "$pool" --project="$project" --location=global --display-name='RHX Dot importer' --quiet
elif [[ "$existing_pool" != "$pool_name" ]]; then
  echo 'Unexpected identity pool result.' >&2; exit 1
fi
existing_provider="$(gcloud iam workload-identity-pools providers list --project="$project" --location=global --workload-identity-pool="$pool" --format='value(name)')"
if [[ -z "$existing_provider" ]]; then
  gcloud iam workload-identity-pools providers create-oidc "$provider" --project="$project" --location=global --workload-identity-pool="$pool" --display-name='RHX manual GitHub import' --issuer-uri='https://token.actions.githubusercontent.com' --attribute-mapping="$mapping" --attribute-condition="$condition" --quiet
elif [[ "$existing_provider" != "$provider_name" ]]; then
  echo 'Unexpected additional provider in dedicated pool; review before proceeding.' >&2; exit 1
fi
gcloud iam workload-identity-pools providers describe "$provider" --project="$project" --location=global --workload-identity-pool="$pool" --format=json | python3 -c '
import json,sys
x=json.load(sys.stdin)
assert x.get("state")=="ACTIVE" and not x.get("disabled"), "Provider not active"
assert x.get("oidc",{}).get("issuerUri")=="https://token.actions.githubusercontent.com", "Issuer mismatch"
assert x.get("attributeCondition")==sys.argv[1], "Trust condition mismatch"
assert x.get("attributeMapping")=={"google.subject":"assertion.sub","attribute.repository_id":"assertion.repository_id"}, "Mapping mismatch"
' "$condition"

# Refuse unexpected impersonation grants before adding any resource permissions.
gcloud iam service-accounts get-iam-policy "$account" --project="$project" --format=json | python3 -c '
import json,sys
bindings=json.load(sys.stdin).get("bindings",[])
assert not bindings or (len(bindings)==1 and bindings[0]["role"]=="roles/iam.workloadIdentityUser" and bindings[0]["members"]==[sys.argv[1]] and not bindings[0].get("condition")), "Unexpected existing service account trust; inspect before proceeding"
' "$principal"

# Bind only these two scoped roles, then permit only the trusted provider's repository.
gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$account" --role="projects/$project/roles/$db_role" --condition="$db_condition" --quiet >/dev/null
gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$account" --role="projects/$project/roles/$image_role" --condition="$image_condition" --quiet >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$account" --project="$project" --member="$principal" --role=roles/iam.workloadIdentityUser --quiet >/dev/null
# Read back all effective binding shapes without printing credentials.
gcloud projects get-iam-policy "$project" --format=json | python3 -c '
import json,sys
p=json.load(sys.stdin)
m="serviceAccount:"+sys.argv[1]
actual={(b.get("role"),b.get("condition",{}).get("expression"),b.get("condition",{}).get("title")) for b in p.get("bindings",[]) if m in b.get("members",[])}
expected={(sys.argv[2],sys.argv[4],"RHX_Dot_default_database_create"),(sys.argv[3],sys.argv[5],"RHX_Dot_question_images")}
assert actual==expected, "Unexpected IAM binding; inspect before import"
' "$account" "projects/$project/roles/$db_role" "projects/$project/roles/$image_role" "$db_expression" "$image_expression"
gcloud iam service-accounts get-iam-policy "$account" --project="$project" --format=json | python3 -c '
import json,sys
bindings=json.load(sys.stdin).get("bindings",[])
assert len(bindings)==1 and bindings[0]["role"]=="roles/iam.workloadIdentityUser" and bindings[0]["members"]==[sys.argv[1]] and not bindings[0].get("condition"), "Unexpected service account trust; inspect before import"
' "$principal"

printf 'Keyless bindings verified. Provider: %s. No deployment or question import run.\n' "$provider_name"
