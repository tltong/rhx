import {
  loadCurrentStudent,
  onStudentAuthStateChanged,
  signInStudent,
  signOutStudent
} from "../../student_module.js?v=20261110-student-profile-v1";

const STUDENT_EMAIL_DOMAIN = "rhx.com";
const STUDENT_LANDING_URL =
  "/features/student/pages/landing/landing.html";
const SECRET_CODE_PATTERN = /^\d{6}$/;
const USERNAME_PATTERN = /^[a-z0-9._-]{3,40}$/;

const formEl = document.querySelector("#student-sign-in-form");
const usernameEl = document.querySelector("#student-username");
const pinEl = document.querySelector("#student-pin");
const submitButton = document.querySelector("#student-sign-in-submit");
const statusEl = document.querySelector("#student-sign-in-status");

let redirecting = false;
let isCheckingSession = true;
let isSubmitting = false;

function redirectToStudentLanding() {
  if (redirecting) {
    return;
  }

  redirecting = true;
  window.location.replace(STUDENT_LANDING_URL);
}

function normalizeUsername(value) {
  const username = String(value ?? "").trim().toLowerCase();

  if (!USERNAME_PATTERN.test(username)) {
    throw new Error(
      "Username must be 3-40 characters using letters, numbers, dot, underscore, or hyphen."
    );
  }

  return username;
}

function normalizeSecretCode(value) {
  const code = String(value ?? "").trim();

  if (!SECRET_CODE_PATTERN.test(code)) {
    throw new Error("Enter a six-digit Secret Code.");
  }

  return code;
}

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("is-error", isError);
  statusEl.hidden = false;
}

function updateSubmitState() {
  const busy = isCheckingSession || isSubmitting || redirecting;
  submitButton.disabled = busy;
  usernameEl.disabled = isSubmitting || redirecting;
  pinEl.disabled = isSubmitting || redirecting;
}

function getErrorMessage(error, username) {
  const authCode = String(error?.code ?? "");

  if (
    authCode === "auth/invalid-credential" ||
    authCode === "auth/user-not-found" ||
    authCode === "auth/wrong-password" ||
    authCode === "auth/invalid-login-credentials"
  ) {
    return "Check your username and Secret Code, or ask your Guardian.";
  }

  const internalEmail = `${username}@${STUDENT_EMAIL_DOMAIN}`;

  return String(error?.message || "Could not sign in.")
    .replaceAll(internalEmail, username);
}

onStudentAuthStateChanged(async (authUser) => {
  try {
    if (authUser && !isSubmitting && !redirecting && await loadCurrentStudent(authUser.uid)) {
      redirectToStudentLanding();
    }
  } catch (error) {
    console.error("Could not check the current Student session.", error);
  } finally {
    isCheckingSession = false;
    updateSubmitState();
  }
});

formEl.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (isCheckingSession || isSubmitting || redirecting || !formEl.reportValidity()) {
    return;
  }

  let username = usernameEl.value.trim().toLowerCase();

  isSubmitting = true;
  updateSubmitState();
  setStatus("Signing in…");

  try {
    username = normalizeUsername(username);
    const secretCode = normalizeSecretCode(pinEl.value);
    const authUser = await signInStudent({
      email: `${username}@${STUDENT_EMAIL_DOMAIN}`,
      password: secretCode
    });
    const student = await loadCurrentStudent(authUser.uid);

    if (!student) {
      await signOutStudent();
      throw new Error("Student profile was not found.");
    }

    setStatus("Signed in. Opening Hero HQ…");
    redirectToStudentLanding();
  } catch (error) {
    console.error(error);
    setStatus(getErrorMessage(error, username), true);
  } finally {
    isSubmitting = false;
    updateSubmitState();
  }
});

updateSubmitState();
