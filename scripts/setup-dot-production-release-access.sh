#!/usr/bin/env bash
# Provision project-scoped keyless release access, without deploying anything.
set -euo pipefail
umask 077
project=readyherox
project_number=788606405643
runtime='788606405643-compute@developer.gserviceaccount.com'
appspot='readyherox@appspot.gserviceaccount.com'
account_id=rhx-dot-production-release
account="$account_id@$project.iam.gserviceaccount.com"
pool=rhx-dot-release
provider=github
repo_id=1296445391
owner_id=13938342
ref=refs/heads/dot/rhx-release-control
workflow='tltong/rhx/.github/workflows/dot-hosting-release.yml@refs/heads/dot/rhx-release-control'
mode=${1:---plan}
[[ "$mode" == --plan || "$mode" == --apply ]] || { echo 'Use --plan or --apply'; exit 2; }
cd "$(dirname "$0")/.."
sha=$(git rev-parse HEAD)
[[ "$sha" =~ ^[a-f0-9]{40}$ ]] || exit 2
condition="assertion.repository_id == '$repo_id' && assertion.repository_owner_id == '$owner_id' && assertion.actor_id == '$owner_id' && assertion.ref == '$ref' && assertion.workflow_ref == '$workflow' && assertion.workflow_sha == '$sha' && assertion.event_name == 'workflow_dispatch'"
mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
pool_name="projects/$project_number/locations/global/workloadIdentityPools/$pool"
provider_name="$pool_name/providers/$provider"
principal="principalSet://iam.googleapis.com/$pool_name/attribute.repository_id/$repo_id"
rules_role="projects/$project/roles/RhxDotReleaseRules"
rule_permissions='firebaserules.releases.create,firebaserules.releases.get,firebaserules.releases.list,firebaserules.releases.update,firebaserules.rulesets.create,firebaserules.rulesets.get,firebaserules.rulesets.list,firebaserules.rulesets.test'
roles=(roles/firebasehosting.admin roles/serviceusage.apiKeysViewer roles/serviceusage.serviceUsageConsumer roles/cloudfunctions.admin roles/datastore.indexAdmin roles/cloudscheduler.admin roles/eventarc.viewer roles/pubsub.viewer roles/secretmanager.viewer "$rules_role")
cat <<PLAN
Project: $project ($project_number)
Release identity: $account
Trusted workflow: $workflow
Exact workflow revision: $sha (manual dispatch by repository owner only)
Grant project-scoped Hosting, Cloud Functions, Firestore rules/indexes and scheduler release access; Eventarc/PubSub and Secret Manager metadata read access.
Allow acting as the existing Functions runtime/build account: $runtime.
If $appspot exists, also grant its scoped Service Account User role because Firebase CLI 15.34 checks the App Engine default account even for Gen 2.
Deploying approved code as this runtime can indirectly access its existing application data and secrets; no new direct data or secret-value role is granted.
No Owner/Editor, general IAM administration, permanent keys, runtime policy changes, or deployment in this script.
PLAN
[[ "$mode" == --apply ]] || exit 0
command -v gcloud >/dev/null && command -v python3 >/dev/null
[[ -n "$(gcloud auth list --filter=status:ACTIVE --format='value(account)')" ]] || { echo 'No active Cloud Shell account'; exit 1; }
[[ "$(gcloud projects describe "$project" --format='value(projectNumber)')" == "$project_number" ]] || { echo 'Project mismatch'; exit 1; }
[[ "$(git ls-remote https://github.com/tltong/rhx.git "$ref" | cut -f1)" == "$sha" ]] || { echo 'Release-controller revision mismatch'; exit 1; }
# Confirm this remains the only live runtime and explicit build identity, without printing environment variables.
gcloud functions list --project="$project" --format=json | python3 -c 'import sys,json; a=json.load(sys.stdin); expected=sys.argv[1]; assert a, "No functions"; assert all((f.get("environment")=="GEN_2" and f.get("serviceConfig",{}).get("serviceAccountEmail")==expected and f.get("buildConfig",{}).get("serviceAccount", "").endswith("/"+expected)) for f in a), "Runtime/build identities changed"; print(f"Verified {len(a)} Functions use the expected account.")' "$runtime"
gcloud iam service-accounts describe "$runtime" --project="$project" --format='value(email)' >/dev/null
act_as=("$runtime")
existing_appspot=$(gcloud iam service-accounts list --project="$project" --filter="email=$appspot" --format='value(email)')
if [[ "$existing_appspot" == "$appspot" ]]; then act_as+=("$appspot"); elif [[ -n "$existing_appspot" ]]; then exit 1; fi
printf 'Scoped Service Account User grants: %s\n' "${act_as[@]}"
printf 'Type %s to apply the above release permissions: ' "$project"; read -r answer
[[ "$answer" == "$project" ]] || { echo 'Cancelled'; exit 1; }
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebasehosting.googleapis.com firebaserules.googleapis.com cloudfunctions.googleapis.com firestore.googleapis.com --project="$project" --quiet
found=$(gcloud iam service-accounts list --project="$project" --filter="email=$account" --format='value(email)')
if [[ -z "$found" ]]; then gcloud iam service-accounts create "$account_id" --project="$project" --display-name='RHX Dot production release' --quiet; elif [[ "$found" != "$account" ]]; then exit 1; fi
[[ -z "$(gcloud iam service-accounts keys list --iam-account="$account" --project="$project" --managed-by=user --format='value(name)')" ]] || { echo 'Refusing identity with existing user-managed key'; exit 1; }
check_roles() { gcloud projects get-iam-policy "$project" --format=json | python3 -c 'import json,sys; x=json.load(sys.stdin); m="serviceAccount:"+sys.argv[1]; a={(b["role"],bool(b.get("condition"))) for b in x.get("bindings",[]) if m in b.get("members",[])}; e={(r,False) for r in sys.argv[3:]}; assert a <= e and (sys.argv[2]!="exact" or a==e), "Unexpected project grants"' "$account" "$1" "${roles[@]}"; }
check_roles subset
if ! gcloud iam roles describe RhxDotReleaseRules --project="$project" --format=json >/dev/null 2>&1; then
 gcloud iam roles create RhxDotReleaseRules --project="$project" --title='RHX Dot release security rules' --permissions="$rule_permissions" --stage=GA --quiet
fi
gcloud iam roles describe RhxDotReleaseRules --project="$project" --format=json | python3 -c 'import sys,json; x=json.load(sys.stdin); assert not x.get("deleted") and set(x["includedPermissions"])==set(sys.argv[1].split(",")), "Rules role mismatch"' "$rule_permissions"
found=$(gcloud iam workload-identity-pools list --project="$project" --location=global --filter="name=$pool_name" --format='value(name)')
if [[ -z "$found" ]]; then gcloud iam workload-identity-pools create "$pool" --project="$project" --location=global --display-name='RHX Dot production' --quiet; elif [[ "$found" != "$pool_name" ]]; then exit 1; fi
found=$(gcloud iam workload-identity-pools providers list --project="$project" --location=global --workload-identity-pool="$pool" --format='value(name)')
if [[ -z "$found" ]]; then
 gcloud iam workload-identity-pools providers create-oidc "$provider" --project="$project" --location=global --workload-identity-pool="$pool" --display-name='RHX pinned GitHub production' --issuer-uri='https://token.actions.githubusercontent.com' --attribute-mapping="$mapping" --attribute-condition="$condition" --quiet
elif [[ "$found" != "$provider_name" ]]; then echo 'Unexpected provider; refusing to broaden trust'; exit 1; fi
gcloud iam workload-identity-pools providers describe "$provider" --project="$project" --location=global --workload-identity-pool="$pool" --format=json | python3 -c 'import sys,json; x=json.load(sys.stdin); assert x.get("state")=="ACTIVE" and not x.get("disabled") and x["oidc"]["issuerUri"]=="https://token.actions.githubusercontent.com" and x["attributeCondition"]==sys.argv[1] and x["attributeMapping"]=={"google.subject":"assertion.sub","attribute.repository_id":"assertion.repository_id"}, "Provider mismatch"' "$condition"
check_trust() { gcloud iam service-accounts get-iam-policy "$account" --project="$project" --format=json | python3 -c 'import sys,json; b=json.load(sys.stdin).get("bindings",[]); assert (not b and sys.argv[2]=="subset") or (len(b)==1 and b[0]["role"]=="roles/iam.workloadIdentityUser" and b[0]["members"]==[sys.argv[1]] and not b[0].get("condition")), "Unexpected release identity trust"' "$principal" "$1"; }
check_trust subset
for role in "${roles[@]}"; do gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$account" --role="$role" --condition=None --quiet >/dev/null; done
for sa in "${act_as[@]}"; do gcloud iam service-accounts add-iam-policy-binding "$sa" --project="$project" --member="serviceAccount:$account" --role=roles/iam.serviceAccountUser --condition=None --quiet >/dev/null; done
gcloud iam service-accounts add-iam-policy-binding "$account" --project="$project" --member="$principal" --role=roles/iam.workloadIdentityUser --quiet >/dev/null
check_roles exact; check_trust exact
for sa in "${act_as[@]}"; do gcloud iam service-accounts get-iam-policy "$sa" --project="$project" --format=json | python3 -c 'import sys,json; m="serviceAccount:"+sys.argv[1]; a={(b["role"],bool(b.get("condition"))) for b in json.load(sys.stdin).get("bindings",[]) if m in b.get("members",[])}; assert a=={("roles/iam.serviceAccountUser",False)}, "Unexpected runtime binding"' "$account"; done
printf 'Keyless production release bindings verified. Provider: %s. No deployment run.\n' "$provider_name"
