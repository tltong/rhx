/**
 * External API contracts
 *
 * generateQuestions(configId, syllabusId, generationInput)
 * generateQuestionsWithDiagram(configId, syllabusId, generationInput)
 *   generationInput: {
 *     numberOfQuestions: number,
 *     difficultyLevel: string,
 *     language: string,
 *     group: "assessment"|"pre assessment",
 *     topicId: string,
 *     additionalInstructions?: string,
 *     avoidQuestionTexts?: string[] // assessment only
 *   }
 *   Output: Promise<{prompts: string[], questions: Question[]}>.
 *
 * generatePlannedQuestions(configId, syllabusId, generationInput)
 *   generationInput: {
 *     categories: Array<{
 *       numberOfQuestions: number,
 *       difficultyLevel: string,
 *       hasDiagram: boolean
 *     }>,
 *     language: string,
 *     group: "assessment"|"pre assessment",
 *     topicId: string,
 *     additionalInstructions?: string
 *   }
 *   Output: Promise<{
 *     prompts: string[],
 *     questions: Question[],
 *     batches: Object[]
 *   }>.
 *
 * loadQuestionGeneratorOptions()
 *   Output: Promise<{promptConfigs: Object[], syllabuses: Object[]}>.
 *
 * Generation runs in batches of at most five. The server generates and verifies PNG images before storing new questions.
 */
const {createMcqPictureService, validatePng} = require("./infrastructure/mcq_picture_service");
const {requireVerifiedSiteAdministrator} = require("../site_admin/site_admin_module");
const {
  generateLlmPrompt,
  generateLlmPromptFromPlan,
  generateLlmPromptWithDiagram,
  loadLlmPromptGeneratorOptions,
} = require("../llm_prompt_generator/llm_prompt_generator_module");
const {
  writePreAssessmentQuestions,
} = require("../pre_assessment_question/pre_assessment_question_module");
const {
  getSyllabusById,
} = require("../syllabus/syllabus_module");
const {
  practiceTypes,
  writeQuestions,
} = require("../question/question_module");
const {
  generateLlmText,
} = require("../../utils/llm/llm_ops");
const {
  GeneratePlannedQuestions,
} = require("./application/generate_planned_questions");
const {
  GenerateQuestions,
} = require("./application/generate_questions");
const {
  LoadQuestionGeneratorOptions,
} = require("./application/load_question_generator_options");
const {
  WriteGeneratedQuestions,
} = require("./application/write_generated_questions");

const writerUseCase = new WriteGeneratedQuestions({
  [practiceTypes.ASSESSMENT]: writeQuestions,
  [practiceTypes.PRE_ASSESSMENT]: writePreAssessmentQuestions,
});
const writeGeneratedQuestions = (inputs) => writerUseCase.execute(inputs);
const pictures = createMcqPictureService();
const openAi = {provider: "openai", timeoutMs: 80000};
const generateQuestionsUseCase = new GenerateQuestions({
  generatePrompt: generateLlmPrompt,
  generateLlmText,
  getSyllabusById,
  writeQuestions: writeGeneratedQuestions,
  llmOptions: openAi,
});
const generateQuestionsWithDiagramUseCase = new GenerateQuestions({
  generatePrompt: generateLlmPromptWithDiagram,
  generateLlmText,
  getSyllabusById,
  writeQuestions: writeGeneratedQuestions,
  createPicture: pictures.create,
  hasDiagram: true,
  llmOptions: openAi,
});
const generatePlannedQuestionsUseCase = new GeneratePlannedQuestions({
  generatePrompt: generateLlmPromptFromPlan,
  generateLlmText,
  getSyllabusById,
  writeQuestions: writeGeneratedQuestions,
  createPicture: pictures.create,
  llmOptions: openAi,
});
const loadOptionsUseCase = new LoadQuestionGeneratorOptions(
  loadLlmPromptGeneratorOptions,
);

async function generateQuestions(configId, syllabusId, generationInput) {
  return generateQuestionsUseCase.execute(configId, syllabusId, generationInput);
}

async function generateQuestionsWithDiagram(
  configId,
  syllabusId,
  generationInput,
) {
  return generateQuestionsWithDiagramUseCase.execute(
    configId,
    syllabusId,
    generationInput,
  );
}

async function generatePlannedQuestions(configId, syllabusId, generationInput) {
  return generatePlannedQuestionsUseCase.execute(
    configId,
    syllabusId,
    generationInput,
  );
}

async function loadQuestionGeneratorOptions() {
  return loadOptionsUseCase.execute();
}

async function draftQuestion(configId, syllabusId, input, {hasDiagram = false, previewOnly = false} = {}) {
  const generator = new GenerateQuestions({
    generatePrompt: hasDiagram ? generateLlmPromptWithDiagram : generateLlmPrompt,
    generateLlmText,
    getSyllabusById,
    writeQuestions: async questions => questions,
    createPicture: question => pictures.create(question, {previewOnly}),
    hasDiagram,
    llmOptions: openAi,
  });
  const result = await generator.execute(configId, syllabusId, {...input, numberOfQuestions: 1});
  return result.questions[0];
}

async function generateAdminMcq(input, context) {
  await requireVerifiedSiteAdministrator(context?.updatedBy);
  const {mode, configId, syllabusId, generationInput} = input || {};
  if (!generationInput || typeof generationInput !== "object" || Array.isArray(generationInput)) {
    throw Object.assign(new Error("Provide a question generation request."), {code: "invalid-argument"});
  }
  const argumentsForGeneration = [configId, syllabusId, generationInput];
  switch (mode) {
    case "text": return generateQuestions(...argumentsForGeneration);
    case "image": return generateQuestionsWithDiagram(...argumentsForGeneration);
    case "planned": return generatePlannedQuestions(...argumentsForGeneration);
    case "preview": return draftQuestion(...argumentsForGeneration, {hasDiagram: input.hasDiagram === true, previewOnly: true});
    default: throw Object.assign(new Error("Choose a question generation mode."), {code: "invalid-argument"});
  }
}

module.exports = {
  generatePlannedQuestions,
  generateAdminMcq,
  draftQuestion,
  uploadQuestionPng: pictures.upload,
  validateQuestionPng: validatePng,
  generateQuestions,
  generateQuestionsWithDiagram,
  loadQuestionGeneratorOptions,
  practiceTypes,
};
