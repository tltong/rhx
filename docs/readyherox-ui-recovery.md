# ReadyHeroX UI recovery

## Production release on December 8, 2026

Firebase Hosting released version `73b608c25a855807` at 14:21 UTC and version `b83a7bfde400deb9` at 15:29 UTC. The first recovery commit restores the final December 8 release.

- **E01** is the ReadyHeroX entry page with links to the Guardian and Student access flows.
- **G01** and **G02** are Guardian sign-in and sign-up, with email and password, Google authentication, and password reset. Sign-up records Guardian consent.
- **S01** is Student sign-in using the existing username and PIN flow.
- The release includes the shared access styles, three original template or brand assets, and Firestore rules for Guardian consent at account creation.

The recovered Hosting files match all 18 published file hashes changed from the preceding version, and the two obsolete stylesheets were removed. The recovered Firestore rules match ruleset `a05a1d99-c862-471a-94f4-1eede51f8415`. Hosting version `0e15e78975ed905c` superseded the December 8 release on December 24.

## Subsequent Guardian setup

The later edits were reconstructed from the prior implementation record. The preserved checkout started at `f9858e1` with a clean worktree and contained no pending source edits. The recovery branch was prepared in a separate checkout based on `4f0ceef` from GitHub `main`.

| Screen | Recovered behavior |
| --- | --- |
| G03 | After sign-in, the Guardian landing page shows the setup view when the active linked-student lookup returns empty. The Guardian can add a child or link an existing Student. |
| G04 | The Guardian enters a child nickname, country, school stream and current Standard. Malaysia is the default. A Guardian with a legacy account can record consent before entering the child’s details. |
| G05 | The Guardian reviews required subjects and teaching languages. The searchable school directory is filtered to the selected country and primary level. A directory choice supplies its stream. Manual entry keeps the stream chosen in G04. The confirmation saves an owner-scoped setup and reloadable receipt. |

The Firebase Hosting release manifests from December 8 through December 24 contain the older Guardian landing page and no add-child route. G03–G05 were recovered as workspace work. The G05 callable and Firestore rules belong with the G04–G05 web files when this work is deployed.

G06 and RC01–RC05 remain design work. G05 saves the curriculum, and Student account provisioning and linking for a newly entered child are unfinished. G06 still needs the Guardian’s shareable Ready Check link tied to the Guardian and linked Student. The Student Ready Check entry, subject assessments and wrap-up also remain unfinished.

## Verification

The Guardian sign-in and sign-up tests, school-search tests, Guardian student-link proof and Student profile edit browser tests passed. A Chromium smoke test used fixture services to check G04 and G05 at widths of 390 and 1440 pixels. It covered the consent gate, the Malaysia default, unavailable curriculum handling, directory and manual school selection, subject languages and receipt reload. The Firestore emulator test exercised the real curriculum confirmation handler and checked authentication, consent, stale curriculum and school validation, replay, and private storage for a manually entered school.

Run the unit tests from the repository root.

```sh
node --test public/features/guardian/application/sign_in_guardian.test.mjs \
  public/features/guardian/application/sign_up_guardian.test.mjs \
  public/features/school/school_search_module.test.mjs
```

With the Functions dependencies installed, run the backend test against an isolated demo project.

```sh
firebase emulators:exec --only firestore --project demo-rhx-recovery \
  'GCLOUD_PROJECT=demo-rhx-recovery node --test functions/guardian_child_setup_emulator.test.js'
```
