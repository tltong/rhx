import {imageGenerationClient} from "../../utils/llm/image_generation_client.js";
import {loadLlmPromptGeneratorOptions} from "../llm_prompt_generator/llm_prompt_generator_module.js?v=20261104-fill-preassessment-v3";
import {practiceTypes} from "../question/question_module.js?v=20261104-fill-preassessment-v3";

function generate(mode, configId, syllabusId, generationInput, options = {}) {
  return imageGenerationClient.request("generateAdminMcq", {mode, configId, syllabusId, generationInput, ...options},
    {timeoutMs: 610000});
}

export function generateQuestions(configId, syllabusId, input) {
  return generate("text", configId, syllabusId, input);
}

export function generateQuestionsWithDiagram(configId, syllabusId, input) {
  return generate("image", configId, syllabusId, input);
}

export function generatePlannedQuestions(configId, syllabusId, input) {
  return generate("planned", configId, syllabusId, input);
}

export function previewQuestion(configId, syllabusId, input, {hasDiagram = false} = {}) {
  return generate("preview", configId, syllabusId, input, {hasDiagram});
}

export const loadQuestionGeneratorOptions = loadLlmPromptGeneratorOptions;
export {practiceTypes};
