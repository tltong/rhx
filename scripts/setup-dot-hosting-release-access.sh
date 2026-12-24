#!/usr/bin/env bash
# Provision keyless Hosting-only access. Does not deploy or import data.
set -euo pipefail
umask 077
project=readyherox
project_number=788606405643
account_id=rhx-dot-hosting-release
account="${account_id}@${project}.iam.gserviceaccount.com"
pool=rhx-dot-hosting
provider=github
repo_id=1296445391
owner_id=13938342
workflow='tltong/rhx/.github/workflows/dot-hosting-release.yml@refs/heads/main'
condition="assertion.repository_id == '${repo_id}' && assertion.repository_owner_id == '${owner_id}' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == '${workflow}' && assertion.event_name == 'workflow_dispatch'"
mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
principal="principalSet://iam.googleapis.com/projects/${project_number}/locations/global/workloadIdentityPools/${pool}/attribute.repository_id/${repo_id}"
roles=(roles/firebasehosting.admin roles/serviceusage.apiKeysViewer)
case "${1:---plan}" in
 --plan|--apply) ;;
 *) echo "Usage: $0 [--plan|--apply]" >&2; exit 2 ;;
esac
cat <<PLAN
Project: $project ($project_number)
Hosting account: $account
Trust: manual GitHub workflow $workflow only.
Grant Firebase Hosting Admin and API Keys Viewer for Firebase CLI access.
No Firestore, Functions, Storage, user-managed keys, or data permissions.
No deployment run.
PLAN
[[ "${1:---plan}" == --apply ]] || exit 0
command -v gcloud >/dev/null
command -v python3 >/dev/null
active="$(gcloud auth list --filter=status:ACTIVE --format='value(account)')"
[[ -n "$active" ]] || { echo 'No active Google Cloud account; authenticate in Cloud Shell first.' >&2; exit 1; }
actual="$(gcloud projects describe "$project" --format='value(projectNumber)')"
[[ "$actual" == "$project_number" ]] || { echo 'Project number mismatch.' >&2; exit 1; }
printf 'Type %s to apply Hosting-only permission: ' "$project"
read -r answer
[[ "$answer" == "$project" ]] || { echo 'Cancelled; no change.'; exit 1; }
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebasehosting.googleapis.com --project="$project" --quiet
found="$(gcloud iam service-accounts list --project="$project" --filter="email=$account" --format='value(email)')"
if [[ -z "$found" ]]; then
  gcloud iam service-accounts create "$account_id" --project="$project" --display-name='RHX Dot Hosting release' --quiet
elif [[ "$found" != "$account" ]]; then
  echo 'Unexpected service account result.' >&2; exit 1
fi
keys="$(gcloud iam service-accounts keys list --iam-account="$account" --project="$project" --managed-by=user --format='value(name)')"
[[ -z "$keys" ]] || { echo 'Unexpected user-managed key; inspect existing identity first.' >&2; exit 1; }
check_project_roles() {
  gcloud projects get-iam-policy "$project" --format=json | python3 -c '
import json,sys
m="serviceAccount:"+sys.argv[1]
actual={(b["role"],bool(b.get("condition"))) for b in json.load(sys.stdin).get("bindings",[]) if m in b.get("members",[])}
expected={("roles/firebasehosting.admin",False),("roles/serviceusage.apiKeysViewer",False)}
assert actual <= expected and (sys.argv[2]!="exact" or actual==expected), "Unexpected existing project bindings"
' "$account" "$1"
}
check_project_roles subset
pool_name="projects/$project_number/locations/global/workloadIdentityPools/$pool"
provider_name="$pool_name/providers/$provider"
existing_pool="$(gcloud iam workload-identity-pools list --project="$project" --location=global --filter="name=$pool_name" --format='value(name)')"
if [[ -z "$existing_pool" ]]; then
  gcloud iam workload-identity-pools create "$pool" --project="$project" --location=global --display-name='RHX Dot Hosting' --quiet
elif [[ "$existing_pool" != "$pool_name" ]]; then
  echo 'Unexpected identity pool result.' >&2; exit 1
fi
existing_provider="$(gcloud iam workload-identity-pools providers list --project="$project" --location=global --workload-identity-pool="$pool" --format='value(name)')"
if [[ -z "$existing_provider" ]]; then
  gcloud iam workload-identity-pools providers create-oidc "$provider" --project="$project" --location=global --workload-identity-pool="$pool" --display-name='RHX manual GitHub Hosting' --issuer-uri='https://token.actions.githubusercontent.com' --attribute-mapping="$mapping" --attribute-condition="$condition" --quiet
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

for role in "${roles[@]}"; do
  gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$account" --role="$role" --condition=None --quiet >/dev/null
done
gcloud iam service-accounts add-iam-policy-binding "$account" --project="$project" --member="$principal" --role=roles/iam.workloadIdentityUser --quiet >/dev/null
check_project_roles exact
gcloud iam service-accounts get-iam-policy "$account" --project="$project" --format=json | python3 -c '
import json,sys
b=json.load(sys.stdin).get("bindings",[])
assert len(b)==1 and b[0]["role"]=="roles/iam.workloadIdentityUser" and b[0]["members"]==[sys.argv[1]] and not b[0].get("condition"), "Unexpected service account trust"
' "$principal"
printf 'Keyless Hosting bindings verified. Provider: %s. No deploy run.\n' "$provider_name"
