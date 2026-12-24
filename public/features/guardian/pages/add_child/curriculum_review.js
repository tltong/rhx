import { confirmChildSetup, getGuardianChildSetup } from "../../guardian_module.js?v=20261212-recovery";
import { createSearchableList } from "../../../searchable_list/searchable_list_module.js?v=20261110-autocomplete-v1";
import { createSchoolSearchProvider } from "../../../school/school_search_module.js?v=20261110-autocomplete-v1";
import { loadChildCurriculum, PRIMARY, streamLabel } from "./curriculum.js?v=20261212-g05";

export function createCurriculumReview({ showPanel, getGuardianId, getCountryScope, onBack, setStatus }) {
  const reviewPanel = document.querySelector("#curriculum-review");
  const reviewTitle = document.querySelector("#curriculum-review-title");
  const reviewSummary = document.querySelector("#curriculum-summary");
  const subjectsList = document.querySelector("#curriculum-subjects");
  const editor = document.querySelector("#school-editor");
  const pickerContainer = document.querySelector("#school-picker");
  const editorStatus = document.querySelector("#school-editor-status");
  const confirmStatus = document.querySelector("#confirm-curriculum-status");
  const editSchoolButton = document.querySelector("#edit-school");
  const confirmButton = document.querySelector("#confirm-curriculum");
  const backButton = document.querySelector("#edit-child-details");
  const cancelEditButton = document.querySelector("#cancel-school-edit");
  const manualForm = document.querySelector("#manual-school-form");
  const manualInput = document.querySelector("#manual-school-name");
  const toggleManualButton = document.querySelector("#toggle-manual-school");
  const useManualButton = document.querySelector("#use-manual-school");
  const confirmedPanel = document.querySelector("#curriculum-confirmed");
  const confirmedTitle = document.querySelector("#curriculum-confirmed-title");
  const confirmedSummary = document.querySelector("#curriculum-confirmed-summary");

  let original;
  let current;
  let requestId;
  let requestOwner;
  let busy = false;

  const schoolPicker = createSearchableList({
    container: pickerContainer,
    loadItems: createSchoolSearchProvider(),
    label: "School",
    placeholder: "Search by school name",
    getItemDescription: school => [school.localityName, school.stateName].filter(Boolean).join(" · "),
    onSelect: school => { if (school) void selectSchool(school); }
  });

  function updateControls() {
    confirmButton.disabled = busy || !editor.hidden;
    editSchoolButton.disabled = busy || !editor.hidden;
    backButton.disabled = busy;
    backButton.hidden = !editor.hidden;
    cancelEditButton.disabled = busy;
    toggleManualButton.disabled = busy;
    useManualButton.disabled = busy;
    manualInput.disabled = busy;
    schoolPicker.setDisabled(busy || editor.hidden || pickerContainer.hidden);
  }

  function setManualMode(manual) {
    manualForm.hidden = !manual;
    pickerContainer.hidden = manual;
    toggleManualButton.textContent = manual ? "Choose from the school directory" : "Enter school manually";
    setStatus(editorStatus, "");
    updateControls();
    (manual ? manualInput : pickerContainer.querySelector("input")).focus();
  }

  function closeEditor() {
    editor.hidden = true;
    editSchoolButton.setAttribute("aria-expanded", "false");
    updateControls();
  }

  function render() {
    const { nickname, country, standard, stream, school, subjects } = current;
    reviewSummary.textContent = [nickname, country, school?.name, streamLabel(stream), "Standard " + standard]
      .filter(Boolean).join(" · ");
    subjectsList.replaceChildren(...subjects.map(({ subject, language }) => {
      const item = document.createElement("li");
      const details = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = subject;
      const languageLabel = document.createElement("span");
      languageLabel.className = "curriculum-language";
      languageLabel.textContent = language;
      const badge = document.createElement("span");
      badge.className = "curriculum-required";
      badge.textContent = "Required";
      details.append(name, languageLabel);
      item.append(details, badge);
      return item;
    }));
  }

  function open(draft) {
    original = draft;
    current = draft;
    if (requestOwner !== getGuardianId()) {
      requestOwner = getGuardianId();
      requestId = crypto.randomUUID();
    }
    busy = false;
    closeEditor();
    setStatus(confirmStatus, "");
    render();
    showPanel(reviewPanel);
    reviewTitle.focus();
  }

  function showConfirmed(saved) {
    confirmedSummary.textContent = [saved.nickname, saved.country, saved.schoolName, "Standard " + saved.standard]
      .filter(Boolean).join(" · ");
    history.replaceState(null, "", "#setup=" + saved.id);
    showPanel(confirmedPanel);
    confirmedTitle.focus();
  }

  async function restore(guardianId) {
    const match = location.hash.match(/^#setup=([0-9a-f-]{36})$/i);
    if (!match) return false;

    const saved = await getGuardianChildSetup(match[1]);
    if (guardianId !== getGuardianId()) return false;
    if (!saved) {
      history.replaceState(null, "", location.pathname + location.search);
      return false;
    }
    showConfirmed(saved);
    return true;
  }

  async function selectSchool(school) {
    if (busy || editor.hidden) return;
    const guardianId = getGuardianId();
    const base = current;
    busy = true;
    updateControls();
    setStatus(editorStatus, "Checking the school’s curriculum…");
    try {
      const result = school.streamId && await loadChildCurriculum({
        country: base.country, streamId: school.streamId, standard: base.standard
      }, getCountryScope(base.country));
      if (current !== base || guardianId !== getGuardianId()) return;
      if (!result) {
        setStatus(editorStatus, "The selected school has no curriculum for this Standard. Choose another school.", true);
        return;
      }
      current = { ...base, ...result, school };
      render();
      closeEditor();
      editSchoolButton.focus();
    } catch (error) {
      console.error(error);
      if (current === base && guardianId === getGuardianId()) {
        setStatus(editorStatus, "Couldn’t check this school. Select it again to retry.", true);
      }
    } finally {
      busy = false;
      updateControls();
    }
  }

  editSchoolButton.addEventListener("click", () => {
    editor.hidden = false;
    editSchoolButton.setAttribute("aria-expanded", "true");
    setStatus(confirmStatus, "");
    schoolPicker.setFilters({ country: current.country, level: PRIMARY, status: "active" });
    schoolPicker.setSelection(current.school?.id ? current.school : null);
    manualInput.value = current.school?.id ? "" : current.school?.name || "";
    setManualMode(Boolean(manualInput.value));
  });

  toggleManualButton.addEventListener("click", () => setManualMode(manualForm.hidden));
  cancelEditButton.addEventListener("click", () => { closeEditor(); editSchoolButton.focus(); });
  manualInput.addEventListener("input", () => manualInput.setCustomValidity(""));
  manualForm.addEventListener("submit", event => {
    event.preventDefault();
    const name = manualInput.value.trim();
    if (!name) {
      manualInput.setCustomValidity("Enter the school’s name.");
      manualInput.reportValidity();
      return;
    }
    current = { ...original, school: { name } };
    render();
    closeEditor();
    editSchoolButton.focus();
  });

  backButton.addEventListener("click", () => { closeEditor(); onBack(); });

  confirmButton.addEventListener("click", async () => {
    if (busy || !editor.hidden) return;
    const id = getGuardianId();
    busy = true;
    updateControls();
    setStatus(confirmStatus, "Confirming the curriculum…");
    history.replaceState(null, "", "#setup=" + requestId);

    try {
      const { nickname, country, standard, stream, school, subjects } = current;
      const saved = await confirmChildSetup({
        requestId, nickname, country, standard, streamId: stream.id, subjects,
        schoolId: school?.id || null,
        manualSchoolName: school && !school.id ? school.name : null
      });
      if (id === getGuardianId()) showConfirmed(saved);
    } catch (error) {
      console.error(error);
      if (id === getGuardianId()) setStatus(confirmStatus, error.message || "Couldn’t confirm the curriculum. Try again.", true);
    } finally {
      busy = false;
      updateControls();
    }
  });

  return { open, restore };
}
