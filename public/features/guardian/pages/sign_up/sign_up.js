import {
  signUpGuardianWithEmail,
  signUpGuardianWithGoogle
} from "../../guardian_module.js?v=20261208-entry-access";

const GUARDIAN_LANDING_URL = "/features/guardian/pages/landing/landing.html";

const formEl = document.querySelector("#guardian-email-sign-up-form");
const emailSubmitEl = document.querySelector("#guardian-email-sign-up");
const googleSubmitEl = document.querySelector("#guardian-google-sign-up");
const statusEl = document.querySelector("#guardian-sign-up-status");
const googleStatusEl = document.querySelector("#guardian-google-sign-up-status");
const guardianAuthorityEl = document.querySelector("#guardian-authority");
const learningConsentEl = document.querySelector("#guardian-learning-consent");

let isSubmitting = false;

function getFriendlyError(error) {
  const messages = {
    "auth/email-already-in-use": "An account already exists for this email address.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/weak-password": "Use a password with at least 6 characters.",
    "auth/password-does-not-meet-requirements": "Choose a stronger password.",
    "auth/network-request-failed": "Check your connection and try again.",
    "auth/popup-blocked": "Allow pop-ups for this site, then try Google sign up again.",
    "auth/popup-closed-by-user": "Google sign up was cancelled.",
    "auth/cancelled-popup-request": "Google sign up was cancelled.",
    "auth/account-exists-with-different-credential": "This email already uses another sign-in method.",
    "auth/operation-not-allowed": "This sign-up method is not enabled yet.",
    "auth/unauthorized-domain": "Google sign up is not enabled for this website domain.",
    "guardian/consent-required": "Confirm that you are the parent or legal guardian and agree to the use of your child’s learning information."
  };

  return messages[error?.code] || error?.message || "Could not create the guardian account.";
}

function setStatus(message, isError = false, element = statusEl) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.hidden = false;
}

function updateActions() {
  emailSubmitEl.disabled = isSubmitting;
  googleSubmitEl.disabled = isSubmitting;
}

function setSubmitting(submitting) {
  isSubmitting = submitting;
  Array.from(formEl.elements).forEach((element) => {
    element.disabled = submitting;
  });
  updateActions();
}

function goToGuardianLanding() {
  window.location.assign(GUARDIAN_LANDING_URL);
}

function getConsent() {
  return {
    guardianAuthority: guardianAuthorityEl.checked,
    learningConsent: learningConsentEl.checked
  };
}

formEl.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (isSubmitting || !formEl.reportValidity()) {
    return;
  }

  const formData = new FormData(formEl);
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const consent = getConsent();

  if (!name) {
    setStatus("Enter your full name.", true);
    formEl.elements.namedItem("name").focus();
    return;
  }

  if (password !== confirmPassword) {
    setStatus("Passwords do not match.", true);
    return;
  }

  setSubmitting(true);
  googleStatusEl.hidden = true;
  setStatus("Creating your Guardian account…");

  try {
    await signUpGuardianWithEmail({ name, email, password, ...consent });
    goToGuardianLanding();
  } catch (error) {
    console.error(error);
    setStatus(getFriendlyError(error), true);
    setSubmitting(false);
  }
});

googleSubmitEl.addEventListener("click", async () => {
  if (isSubmitting || !guardianAuthorityEl.reportValidity() || !learningConsentEl.reportValidity()) {
    return;
  }

  const consent = getConsent();
  setSubmitting(true);
  statusEl.hidden = true;
  setStatus("Opening Google sign-up…", false, googleStatusEl);

  try {
    await signUpGuardianWithGoogle(consent);
    goToGuardianLanding();
  } catch (error) {
    console.error(error);
    setStatus(getFriendlyError(error), true, googleStatusEl);
    setSubmitting(false);
  }
});

updateActions();
