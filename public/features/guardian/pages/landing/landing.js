import {
  getGuardianById,
  onGuardianAuthStateChanged,
  signOutGuardian
} from "../../guardian_module.js?v=20260825-guardian-sign-in-v1";
import {
  searchStudents,
  studentLevels
} from "../../../student/student_module.js?v=20261110-student-profile-v1";
import {
  guardianStudentRelationships,
  confirmStudentLogin,
  linkStudentToGuardian,
  listLinkedStudentsForGuardian
} from "../../../guardian_student_link/guardian_student_link_module.js?v=20261110-student-login-proof-v1";
import {
  isCurrentUserSiteAdmin
} from "../../../site_admin/site_admin_module.js?v=20260827-site-admin-nav-v1";
import {createLinkedStudentEditor} from "./linked_student_editor.js?v=20261110-autocomplete-v1";

const studentEditor = createLinkedStudentEditor({
  dialog: document.querySelector("#student-edit-dialog"),
  onSaved: () => loadLinkedStudents(),
});

const HOME_URL = "/index.html";
const MANAGE_PAYMENTS_URL = "/features/stripe_payment/pages/guardian/manage_subscription_payment.html";

function addPaymentManagementLink(card, studentId) {
  const link = document.createElement("a");
  link.className = "subscription-management-link";
  link.href = MANAGE_PAYMENTS_URL + "?studentId=" + encodeURIComponent(studentId);
  link.textContent = "Manage subscription and payments";
  card.append(link);
}
const STUDENT_SUBSCRIPTIONS_URL =
  "/features/syllabus_subscription/pages/manage_student/manage_student_subscriptions.html";
const STUDENT_PROGRESS_URL =
  "/features/guardian/pages/student_dashboard/student_dashboard.html";

const profileEl = document.querySelector("#guardian-profile");
const nameEl = document.querySelector("#guardian-name");
const emailEl = document.querySelector("#guardian-email");
const authTypeEl = document.querySelector("#guardian-auth-type");
const initialsEl = document.querySelector("#guardian-initials");
const welcomeEl = document.querySelector("#welcome-heading");
const setupHeaderEl = document.querySelector("#guardian-setup-header");
const dashboardHeaderEl = document.querySelector("#guardian-dashboard-header");
const setupEl = document.querySelector("#guardian-setup");
const linkExistingChildEl = document.querySelector("#guardian-link-existing-child");
const linkedPanelEl = document.querySelector("#linked-students-panel");
const linkedListEl = document.querySelector("#linked-student-list");
const showLinkStudentEl = document.querySelector("#show-link-student");
const linkPanelEl = document.querySelector("#link-student-panel");
const linkHeadingEl = document.querySelector("#link-student-heading");
const cancelLinkStudentEl = document.querySelector("#cancel-link-student");
const searchFormEl = document.querySelector("#student-search-form");
const searchLevelEl = document.querySelector("#student-search-level");
const relationshipEl = document.querySelector("#student-link-relationship");
const searchSubmitEl = document.querySelector("#student-search-submit");
const searchResultsEl = document.querySelector("#student-search-results");
const searchResultListEl = document.querySelector("#student-search-result-list");
const statusEl = document.querySelector("#guardian-landing-status");
const signOutEl = document.querySelector("#guardian-sign-out");
const setupSignOutEl = document.querySelector("#guardian-setup-sign-out");
const siteAdminNavigationEl = document.querySelector("#site-admin-navigation");
const proofDialog = document.querySelector("#student-login-proof-dialog");
document.querySelector("#cancel-student-login-proof").addEventListener("click", () => proofDialog.close("cancel"));
function requestStudentLogin(student) {
  return new Promise(resolve => {
    document.querySelector("#student-login-proof-heading").textContent = `Confirm ${student.name}'s login`;
    proofDialog.returnValue = "cancel";
    proofDialog.addEventListener("close", () => {
      const credentials = proofDialog.returnValue === "confirm" ? {
        username: document.querySelector("#proof-student-username").value,
        pin: document.querySelector("#proof-student-pin").value,
      } : null;
      document.querySelector("#student-login-proof-form").reset();
      resolve(credentials);
    }, {once: true});
    proofDialog.showModal();
  });
}

let currentGuardianId = null;
let linkedStudentIds = new Set();
let isSearchBusy = false;
let hasLoadedGuardian = false;

function titleCase(value) {
  const text = String(value ?? "").trim();

  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Unknown";
}

function getInitials(name) {
  return String(name)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("is-error", isError);
  statusEl.hidden = !message;
}

async function updateSiteAdminNavigation() {
  siteAdminNavigationEl.hidden = true;

  try {
    const status = await isCurrentUserSiteAdmin();
    siteAdminNavigationEl.hidden = !status.isAdmin;
  } catch (error) {
    console.error("Could not check site-admin access.", error);
  }
}

function renderOptions(select, values, labelFormatter = titleCase) {
  Object.values(values).forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = labelFormatter(value);
    select.append(option);
  });
}

function renderGuardian(guardian) {
  nameEl.textContent = guardian.name;
  emailEl.textContent = guardian.email;
  authTypeEl.textContent = titleCase(guardian.authType);
  initialsEl.textContent = getInitials(guardian.name);
  welcomeEl.textContent = `Welcome, ${guardian.name}`;
}

function createStudentCard(
  student,
  relationship = null,
  linkAction = null,
  showSubscriptionLink = false
) {
  const card = document.createElement("article");
  const header = document.createElement("div");
  const studentName = document.createElement("h3");
  const meta = document.createElement("p");

  card.className = "student-card";
  header.className = "student-card-header";
  studentName.textContent = student?.name || "Student unavailable";
  meta.className = "student-meta";
  meta.textContent = student
    ? `${titleCase(student.level)} / Year ${student.grade} / Born ${student.yearOfBirth}`
    : "The student profile could not be loaded.";
  header.append(studentName);

  if (relationship) {
    const badge = document.createElement("span");
    badge.className = "relationship-badge";
    badge.textContent = relationship;
    header.append(badge);
  }

  card.append(header, meta);

  if (showSubscriptionLink && student) {
    const editButton = document.createElement("button");
    editButton.className = "secondary-button edit-student-button";
    editButton.type = "button";
    editButton.dataset.studentId = student.id;
    editButton.textContent = "Edit student";
    editButton.addEventListener("click", () => studentEditor.open(student.id));
    const progressLink = document.createElement("a");
    const subscriptionLink = document.createElement("a");

    progressLink.className = "subscription-management-link";
    progressLink.href =
      `${STUDENT_PROGRESS_URL}?studentId=${encodeURIComponent(student.id)}`;
    progressLink.textContent = "View student progress";
    subscriptionLink.className = "subscription-management-link";
    subscriptionLink.href =
      `${STUDENT_SUBSCRIPTIONS_URL}?studentId=${encodeURIComponent(student.id)}`;
    subscriptionLink.textContent = "Manage syllabus subscriptions";
    card.append(editButton, progressLink, subscriptionLink);
    void addPaymentManagementLink(card, student.id);
  }

  if (linkAction && student) {
    const button = document.createElement("button");
    button.className = "link-button";
    button.type = "button";
    button.dataset.studentId = student.id;
    button.textContent = linkedStudentIds.has(student.id) ? "Already linked" : "Link student";
    button.disabled = linkedStudentIds.has(student.id);
    button.addEventListener("click", () => linkAction(student, button));
    card.append(button);
  }

  return card;
}

function updateSearchAvailability() {
  searchSubmitEl.disabled = isSearchBusy || !searchFormEl.checkValidity();
}

function setSearchBusy(busy) {
  isSearchBusy = busy;
  cancelLinkStudentEl.disabled = busy;
  Array.from(searchFormEl.elements).forEach((element) => {
    element.disabled = busy;
  });
  searchResultListEl.querySelectorAll("button").forEach((button) => {
    button.disabled = busy || linkedStudentIds.has(button.dataset.studentId);
  });
  updateSearchAvailability();
}

function showSearchPanel(show) {
  setupEl.hidden = show || setupHeaderEl.hidden;
  linkPanelEl.hidden = !show;
  cancelLinkStudentEl.hidden = !show;

  if (!show) {
    searchResultsEl.hidden = true;
  }
}

async function loadLinkedStudents() {
  const linkedStudents = await listLinkedStudentsForGuardian(currentGuardianId);

  linkedStudentIds = new Set(linkedStudents.map(({ link }) => link.studentId));
  linkedListEl.replaceChildren();
  linkedStudents.forEach(({ link, student }) => {
    linkedListEl.append(createStudentCard(student, link.relationship, null, true));
  });

  const hasLinkedStudents = linkedStudents.length > 0;
  document.title = hasLinkedStudents ? "Guardian Dashboard" : "Guardian setup | ReadyHeroX";
  document.body.classList.toggle("guardian-setup-page", !hasLinkedStudents);
  setupHeaderEl.hidden = hasLinkedStudents;
  dashboardHeaderEl.hidden = !hasLinkedStudents;
  profileEl.hidden = !hasLinkedStudents;
  showLinkStudentEl.hidden = !hasLinkedStudents;
  linkedPanelEl.hidden = !hasLinkedStudents;
  showSearchPanel(false);
}

async function linkStudent(student, button) {
  if (!relationshipEl.value || isSearchBusy) {
    return;
  }

  setSearchBusy(true);
  button.textContent = "Linking...";
  setStatus("Linking student...");

  try {
    const credentials = await requestStudentLogin(student);
    if (!credentials) {button.textContent = "Link student"; setStatus("Student linking cancelled."); return;}
    const proof = await confirmStudentLogin(credentials);
    if (proof.studentId !== student.id) throw new Error("Those login details belong to a different student.");
    await linkStudentToGuardian({
      guardianId: currentGuardianId,
      studentId: student.id,
      relationship: relationshipEl.value,
      studentIdToken: proof.studentIdToken
    });
    await loadLinkedStudents();
    searchFormEl.reset();
    searchResultListEl.replaceChildren();
    searchResultsEl.hidden = true;
    setStatus(`${student.name} is now linked to your guardian account.`);
  } catch (error) {
    console.error(error);
    button.textContent = "Link student";
    setStatus(error.message || "Could not link the student.", true);
  } finally {
    setSearchBusy(false);
  }
}

searchFormEl.addEventListener("input", updateSearchAvailability);
searchFormEl.addEventListener("change", updateSearchAvailability);

searchFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (isSearchBusy || !searchFormEl.reportValidity()) {
    return;
  }

  const formData = new FormData(searchFormEl);
  setSearchBusy(true);
  setStatus("Searching for matching students...");

  try {
    const students = await searchStudents({
      name: formData.get("name"),
      yearOfBirth: Number(formData.get("yearOfBirth")),
      level: formData.get("level"),
      grade: Number(formData.get("grade"))
    });

    searchResultListEl.replaceChildren();

    if (students.length === 0) {
      const emptyResult = document.createElement("p");
      emptyResult.className = "empty-message";
      emptyResult.textContent = "No student matched all four search fields.";
      searchResultListEl.append(emptyResult);
    } else {
      students.forEach((student) => {
        searchResultListEl.append(createStudentCard(student, null, linkStudent));
      });
    }

    searchResultsEl.hidden = false;
    setStatus("");
  } catch (error) {
    console.error(error);
    setStatus(error.message || "Could not search for students.", true);
  } finally {
    setSearchBusy(false);
  }
});

function openLinkStudent() {
  showSearchPanel(true);
  linkHeadingEl.focus();
}

showLinkStudentEl.addEventListener("click", openLinkStudent);
linkExistingChildEl.addEventListener("click", openLinkStudent);

cancelLinkStudentEl.addEventListener("click", () => {
  showSearchPanel(false);
  (setupEl.hidden ? showLinkStudentEl : linkExistingChildEl).focus();
});

onGuardianAuthStateChanged(async (authUser) => {
  if (!authUser) {
    window.location.replace(HOME_URL);
    return;
  }

  if (hasLoadedGuardian) {
    return;
  }

  hasLoadedGuardian = true;
  currentGuardianId = authUser.uid;

  try {
    const guardian = await getGuardianById(authUser.uid);

    if (!guardian) {
      throw new Error("No guardian profile was found for this account.");
    }

    renderGuardian(guardian);
    await Promise.all([
      loadLinkedStudents(),
      updateSiteAdminNavigation()
    ]);
    setStatus("");
  } catch (error) {
    console.error(error);
    hasLoadedGuardian = false;
    setStatus(error.message || "Could not load the guardian account.", true);
  }
});

async function handleSignOut(event) {
  const button = event.currentTarget;
  button.disabled = true;

  try {
    await signOutGuardian();
    window.location.replace(HOME_URL);
  } catch (error) {
    console.error(error);
    setStatus(error.message || "Could not log out.", true);
    button.disabled = false;
  }
}

signOutEl.addEventListener("click", handleSignOut);
setupSignOutEl.addEventListener("click", handleSignOut);

renderOptions(searchLevelEl, studentLevels);
renderOptions(relationshipEl, guardianStudentRelationships);
document.querySelector("input[name='yearOfBirth']").max = String(new Date().getFullYear());
updateSearchAvailability();
