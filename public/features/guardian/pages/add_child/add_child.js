import {
  getGuardianById,
  onGuardianAuthStateChanged,
  recordGuardianConsent,
  signOutGuardian
} from "../../guardian_module.js?v=20261212-recovery";
import { GUARDIAN_CONSENT_VERSION } from "../../../../config/firebase/guardian_schema.js?v=20261212-g04";
import { listStreams } from "../../../stream/stream_module.js?v=20261104-fill-preassessment-v3";
import { listSyllabusScopes } from "../../../syllabusscope/syllabusscope_module.js?v=20261104-fill-preassessment-v3";
import { loadChildCurriculum, MALAYSIA, PRIMARY, streamLabel } from "./curriculum.js?v=20261212-g05";
import { createCurriculumReview } from "./curriculum_review.js?v=20261212-template";

const accountStatus = document.querySelector("#add-child-status");
const retryButton = document.querySelector("#retry-child-setup");
const signOutButton = document.querySelector("#setup-sign-out");
const setupPanel = document.querySelector("#child-setup");
const consentPanel = document.querySelector("#child-consent");
const consentForm = document.querySelector("#child-consent-form");
const consentButton = document.querySelector("#save-child-consent");
const childForm = document.querySelector("#child-form");
const childFields = document.querySelector("#child-fields");
const nicknameInput = document.querySelector("#child-nickname");
const countrySelect = document.querySelector("#child-country");
const streamSelect = document.querySelector("#child-stream");
const checkButton = document.querySelector("#check-curriculum");
const curriculumStatus = document.querySelector("#curriculum-status");
const reviewPanel = document.querySelector("#curriculum-review");
const confirmedPanel = document.querySelector("#curriculum-confirmed");

let guardianId = null;
let countryScopes = new Map();
let primaryStreams = [];

const review = createCurriculumReview({
  showPanel,
  getGuardianId: () => guardianId,
  getCountryScope: country => countryScopes.get(country),
  onBack: () => {
    showPanel(setupPanel);
    document.querySelector("#child-setup-title").focus();
  },
  setStatus
});

function setStatus(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.hidden = !message;
}

function showPanel(panel) {
  for (const section of [setupPanel, consentPanel, reviewPanel, confirmedPanel]) {
    section.hidden = section !== panel;
  }
}

function renderStreamOptions() {
  const streams = primaryStreams.filter(stream => stream.country === countrySelect.value);
  streamSelect.replaceChildren(new Option("Select a school stream", ""));
  for (const stream of streams) streamSelect.add(new Option(streamLabel(stream), stream.id));
  streamSelect.disabled = streams.length === 0;
  checkButton.disabled = streams.length === 0;
  setStatus(curriculumStatus, streams.length ? "" : "No school streams are configured for this country.", !streams.length);
}

async function loadGuardianAccount(id) {
  retryButton.hidden = true;
  showPanel(null);
  setStatus(accountStatus, "Checking your Guardian account…");

  try {
    const guardian = await getGuardianById(id);
    if (id !== guardianId) return;
    if (!guardian) {
      window.location.replace("../sign_in/sign_in.html");
      return;
    }
    if (guardian.consent?.version !== GUARDIAN_CONSENT_VERSION || !guardian.consent.acceptedAt) {
      setStatus(accountStatus, "");
      showPanel(consentPanel);
      return;
    }
    if (await review.restore(id)) {
      setStatus(accountStatus, "");
      return;
    }
    if (id !== guardianId) return;

    setStatus(accountStatus, "Loading school streams…");
    const [scopes, streams] = await Promise.all([listSyllabusScopes(), listStreams()]);
    if (id !== guardianId) return;

    countryScopes = new Map(scopes
      .filter(scope => Object.values(scope.levels?.[PRIMARY] ?? {}).some(enabled => enabled === true))
      .map(scope => [scope.country, scope]));
    primaryStreams = streams.filter(stream => stream.level === PRIMARY && streamLabel(stream));

    const countries = new Set([MALAYSIA, ...countryScopes.keys()]);
    countrySelect.replaceChildren(...[...countries].map(country => new Option(country, country)));
    countrySelect.value = MALAYSIA;
    renderStreamOptions();
    childFields.disabled = false;
    setStatus(accountStatus, "");
    showPanel(setupPanel);
  } catch (error) {
    if (id !== guardianId) return;
    console.error(error);
    setStatus(accountStatus, "Couldn’t load your Guardian setup. Try again.", true);
    retryButton.hidden = false;
  }
}

onGuardianAuthStateChanged(user => {
  if (!user) {
    guardianId = null;
    childForm.reset();
    consentForm.reset();
    showPanel(null);
    window.location.replace("../sign_in/sign_in.html");
    return;
  }
  if (user.uid === guardianId) return;
  guardianId = user.uid;
  childForm.reset();
  consentForm.reset();
  void loadGuardianAccount(guardianId);
});

retryButton.addEventListener("click", () => loadGuardianAccount(guardianId));

signOutButton.addEventListener("click", async () => {
  signOutButton.disabled = true;
  try {
    await signOutGuardian();
    window.location.replace("/index.html");
  } catch (error) {
    console.error(error);
    setStatus(accountStatus, "Couldn’t sign out. Try again.", true);
    signOutButton.disabled = false;
  }
});

consentForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!guardianId || consentButton.disabled || !consentForm.reportValidity()) return;

  const id = guardianId;
  const formData = new FormData(consentForm);
  consentButton.disabled = true;
  setStatus(accountStatus, "Saving Guardian consent…");
  try {
    await recordGuardianConsent({
      guardianAuthority: formData.has("guardianAuthority"),
      learningConsent: formData.has("learningConsent")
    });
    if (id === guardianId) await loadGuardianAccount(id);
  } catch (error) {
    if (id !== guardianId) return;
    console.error(error);
    setStatus(accountStatus, "Couldn’t save your consent. Try again.", true);
  } finally {
    consentButton.disabled = false;
  }
});

countrySelect.addEventListener("change", renderStreamOptions);
childForm.addEventListener("input", () => {
  nicknameInput.setCustomValidity("");
  if (!streamSelect.disabled) setStatus(curriculumStatus, "");
});

childForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!guardianId || childFields.disabled || !childForm.reportValidity()) return;

  const id = guardianId;
  const nickname = nicknameInput.value.trim();
  if (!nickname) {
    nicknameInput.setCustomValidity("Enter a nickname for your child.");
    nicknameInput.reportValidity();
    return;
  }

  const { country, streamId, standard: selectedStandard } = Object.fromEntries(new FormData(childForm));
  const standard = Number(selectedStandard);
  childFields.disabled = true;
  setStatus(curriculumStatus, "Checking curriculum…");

  try {
    const curriculum = await loadChildCurriculum({ country, streamId, standard }, countryScopes.get(country));
    if (id !== guardianId) return;
    if (!curriculum) {
      setStatus(curriculumStatus, "The selected curriculum is unavailable. Choose a different school stream or Standard.", true);
      return;
    }

    setStatus(curriculumStatus, "");
    review.open({ nickname, country, standard, ...curriculum });
  } catch (error) {
    if (id !== guardianId) return;
    console.error(error);
    setStatus(curriculumStatus, "Couldn’t check the curriculum. Try again.", true);
  } finally {
    if (id === guardianId) childFields.disabled = false;
  }
});
