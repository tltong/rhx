import {
  getGuardianById,
  onGuardianAuthStateChanged,
  sendGuardianPasswordReset,
  signInGuardianWithEmail,
  signInGuardianWithGoogle
} from "../../guardian_module.js?v=20261208-entry-access";

const GUARDIAN_LANDING_URL = "/features/guardian/pages/landing/landing.html";

const formEl = document.querySelector("#guardian-email-sign-in-form");
const emailSubmitEl = document.querySelector("#guardian-email-sign-in");
const googleSubmitEl = document.querySelector("#guardian-google-sign-in");
const statusEl = document.querySelector("#guardian-sign-in-status");
const resetDetailsEl = document.querySelector("#guardian-password-reset");
const resetFormEl = document.querySelector("#guardian-password-reset-form");
const resetEmailEl = document.querySelector("#guardian-password-reset-email");
const resetSubmitEl = document.querySelector("#guardian-password-reset-submit");
const resetStatusEl = document.querySelector("#guardian-password-reset-status");
const signInEmailEl = document.querySelector("#guardian-email");

let isSubmitting = false;
let isCheckingSession = true;

function getFriendlyError(error) {
  const messages = {
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/invalid-login-credentials": "Email or password is incorrect.",
    "auth/wrong-password": "Email or password is incorrect.",
    "auth/user-not-found": "Email or password is incorrect.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/user-disabled": "This account has been disabled.",
    "auth/too-many-requests": "Too many attempts. Please wait before trying again.",
    "auth/network-request-failed": "Check your connection and try again.",
    "auth/popup-blocked": "Allow pop-ups for this site, then try Google sign in again.",
    "auth/popup-closed-by-user": "Google sign in was cancelled.",
    "auth/cancelled-popup-request": "Google sign in was cancelled.",
    "auth/account-exists-with-different-credential": "This email uses another sign-in method.",
    "auth/unauthorized-domain": "Google sign in is not enabled for this website domain.",
    "guardian/profile-not-found": "No guardian account was found for these credentials."
  };

  return messages[error?.code] || error?.message || "Could not sign in.";
}

function setStatus(message, isError = false, element = statusEl) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.hidden = false;
}

function updateActions() {
  const busy = isCheckingSession || isSubmitting;
  emailSubmitEl.disabled = busy;
  googleSubmitEl.disabled = busy;
  resetSubmitEl.disabled = busy;
}

function setSubmitting(submitting) {
  isSubmitting = submitting;
  Array.from(formEl.elements).forEach((element) => {
    element.disabled = submitting;
  });
  updateActions();
}

function goToGuardianLanding() {
  window.location.replace(GUARDIAN_LANDING_URL);
}

resetDetailsEl.addEventListener("toggle", () => {
  if (resetDetailsEl.open && !resetEmailEl.value) {
    resetEmailEl.value = signInEmailEl.value.trim();
  }
});

resetFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (isCheckingSession || isSubmitting || !resetFormEl.reportValidity()) {
    return;
  }

  const acceptedMessage = "If an email sign-in account exists for this address, you’ll receive a password reset link.";
  const email = resetEmailEl.value.trim().toLowerCase();
  setSubmitting(true);
  resetEmailEl.disabled = true;
  setStatus("Requesting a password reset…", false, resetStatusEl);

  try {
    await sendGuardianPasswordReset(email);
    setStatus(acceptedMessage, false, resetStatusEl);
  } catch (error) {
    if (error.code === "auth/user-not-found") {
      setStatus(acceptedMessage, false, resetStatusEl);
    } else {
      setStatus("Couldn’t request a password reset. Please try again.", true, resetStatusEl);
    }
  } finally {
    resetEmailEl.disabled = false;
    setSubmitting(false);
  }
});

formEl.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (isCheckingSession || isSubmitting || !formEl.reportValidity()) {
    return;
  }

  const formData = new FormData(formEl);
  setSubmitting(true);
  setStatus("Signing in…");

  try {
    await signInGuardianWithEmail({
      email: String(formData.get("email") ?? "").trim().toLowerCase(),
      password: String(formData.get("password") ?? "")
    });
    goToGuardianLanding();
  } catch (error) {
    console.error(error);
    setStatus(getFriendlyError(error), true);
    setSubmitting(false);
  }
});

googleSubmitEl.addEventListener("click", async () => {
  if (isCheckingSession || isSubmitting) {
    return;
  }

  setSubmitting(true);
  setStatus("Opening Google sign-in…");

  try {
    await signInGuardianWithGoogle();
    goToGuardianLanding();
  } catch (error) {
    console.error(error);
    setStatus(getFriendlyError(error), true);
    setSubmitting(false);
  }
});

onGuardianAuthStateChanged(async (authUser) => {
  try {
    if (authUser && !isSubmitting) {
      const guardian = await getGuardianById(authUser.uid);

      if (guardian) {
        goToGuardianLanding();
        return;
      }
    }
  } catch (error) {
    console.error(error);
    setStatus(error.message || "Could not check the current session.", true);
  } finally {
    isCheckingSession = false;
    updateActions();
  }
});

updateActions();
