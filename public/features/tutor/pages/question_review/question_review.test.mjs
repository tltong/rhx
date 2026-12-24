import assert from "node:assert/strict";
import {test} from "node:test";
import {readFile} from "node:fs/promises";
import {mountQuestionReview} from "./question_review.js";
import {tutorGuideId} from "../../domain/tutor_guide_version.js";

const html = await readFile(new URL("./question_review.html", import.meta.url), "utf8");
class Element {
  constructor(tag = "div") {
    this.tagName = tag;
    this.nodeType = 1;
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.classes = new Set();
    this.classList = {toggle: (name, enabled) => enabled ? this.classes.add(name) : this.classes.delete(name)};
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.textContent = "";
  }
  append(...children) {this.children.push(...children);}
  replaceChildren(...children) {this.children = children;}
  setAttribute(name, value) {this.attributes.set(name, value);}
  addEventListener(name, listener) {this.listeners.set(name, listener);}
  removeEventListener(name, listener) {if (this.listeners.get(name) === listener) this.listeners.delete(name);}
  focus() {this.focused = true;}
  async click() {if (!this.disabled) return this.listeners.get("click")?.();}
  async submit() {return this.listeners.get("submit")?.({preventDefault() {}});}
}
const storagePath = "mcq-question-images/" + "a".repeat(64) + ".png";
const picture = {storagePath, url: "https://firebasestorage.googleapis.com/v0/b/demo/o/" + encodeURIComponent(storagePath) + "?alt=media&token=test", description: "Angle A = 60°"};

const question = {
  id: "q", language: "English", questionText: "Two triangle angles are 60° and 70°. Find the third.",
  options: {a: "30°", b: "40°", c: "50°", d: "60°"}, correctAnswer: "c",
  explanation: "180° − 60° − 70° = 50°.",
  hasDiagram: true, image: picture,
};
const config = {
  miniQuestionCount: 2,
  correctAnswerMessage: {English: "Well done!", "中文": "答对了"},
  incorrectAnswerMessage: {English: "Try again.", "中文": "再试一次"},
};
function miniSet(language = "English", count = 2) {
  const steps = [
    {sequence: 1, questionText: "What do a triangle's angles add up to?", expectedAnswer: "180°",
      acceptedAnswers: ["180"], answerExplanation: "All three interior angles add to 180°."},
    {sequence: 2, questionText: "What is the missing angle?", expectedAnswer: "50°",
      acceptedAnswers: ["50"], answerExplanation: "Subtract the two known angles from 180°."},
  ];
  return {questionId: "q", language, miniQuestionCount: count,
    miniQuestions: Array.from({length: count}, (_, index) => ({
      ...steps[index === 0 ? 0 : 1], sequence: index + 1,
    })),
  };
}
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {resolve = res; reject = rej;});
  return {promise, resolve, reject};
}
function harness(options = {}) {
  const elements = new Map([...html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)].map(match => {
    const element = new Element(match[0].match(/^<(\w+)/)[1]);
    element.hidden = /\bhidden\b/.test(match[0]);
    element.disabled = /\bdisabled\b/.test(match[0]);
    return [match[1], element];
  }));
  const root = {getElementById: id => elements.get(id), createElement: tag => new Element(tag)};
  const get = id => elements.get(id);
  let authListener;
  let unsubscribed = false;
  const loads = [];
  const checks = [];
  const navigations = [];
  const errors = [];
  const page = mountQuestionReview({
    root, params: new URLSearchParams(options.query ?? "questionId=q"),
    loadQuestion: async id => {loads.push(["question", id]); return options.loadQuestion ? options.loadQuestion(id) : question;},
    loadConfig: async () => {loads.push(["config"]); return options.loadConfig ? options.loadConfig() : config;},
    loadSet: async input => {loads.push(["set", input]); return options.loadSet ? options.loadSet(input) : miniSet(input.language, input.miniQuestionCount);},
    checkAnswer: async input => {
      checks.push(input);
      return options.checkAnswer ? options.checkAnswer(input) : {isCorrect: input.answer === (input.sequence === 1 ? "180" : "50")};
    },
    onAuthChanged: callback => {authListener = callback; return () => {unsubscribed = true;};},
    navigate: url => navigations.push(url),
    reportError: details => errors.push(details),
  });
  const authenticate = user => authListener(user);
  const ready = options.noAuth ? Promise.resolve() : authenticate({uid: "student-1"});
  return {page, ready, get, loads, checks, navigations, errors, authenticate, get unsubscribed() {return unsubscribed;}};
}

test("shows an indeterminate progress bar and the original question while mini questions are pending", async () => {
  const waiting = deferred();
  let called;
  const started = deferred();
  const h = harness({loadSet: input => {called = input; started.resolve(); return waiting.promise;}});
  await started.promise;
  assert.deepEqual(called, {questionId: "q", language: "English", miniQuestionCount: 2});
  assert.equal(h.get("review-original").hidden, false);
  assert.equal(h.get("review-diagram").children[0].src, picture.url);
  assert.equal(h.get("review-preparation").hidden, false);
  assert.equal(h.get("review-preparation-message").textContent, "Preparing your guided questions…");
  assert.equal(h.get("review-guidance").attributes.get("aria-busy"), "true");
  assert.equal(h.get("review-answer-form").hidden, true);
  assert.equal(h.get("check-review-answer").disabled, true);
  assert.equal(h.get("next-review-question").disabled, true);
  assert.equal(h.get("review-final-answer").textContent, "");
  waiting.resolve(miniSet());
  await h.ready;
  assert.equal(h.get("review-preparation").hidden, true);
  assert.equal(h.get("review-guidance").attributes.get("aria-busy"), "false");
  assert.equal(h.get("review-answer-form").hidden, false);
  assert.equal(h.get("review-step").textContent, "Step 1 of 2");
  assert.equal(h.get("review-mini-question").textContent, miniSet().miniQuestions[0].questionText);
  assert.equal(h.get("review-answer").disabled, false);
  assert.equal(h.get("review-answer").focused, true);
  assert.equal(h.get("review-step-explanation").hidden, true);
});

test("fast cached responses also clear the preparation indicator", async () => {
  const h = harness();
  await h.ready;
  assert.equal(h.get("review-preparation").hidden, true);
  assert.equal(h.get("review-answer-form").hidden, false);
  assert.equal(h.get("review-options").children.length, 4);
  assert.equal(h.get("review-complete").hidden, true);
  assert.equal(h.get("review-final-explanation").textContent, "");
});

test("result links are available while loading and preserve the practice using the signed-in student", async () => {
  const waiting = deferred();
  const practiceId = "practice #1 & review";
  const h = harness({
    query: new URLSearchParams({questionId: "q", practiceId, studentId: "another-student"}).toString(),
    loadSet: () => waiting.promise,
  });
  for (const id of ["review-back-to-results", "review-complete-back-to-results"]) {
    assert.equal(h.get(id).hidden, false);
    const href = new URL(h.get(id).href, "https://readyherox.web.app");
    assert.equal(href.pathname, "/features/practice_result/pages/result/practice_result.html");
    assert.equal(href.searchParams.get("practiceId"), practiceId);
    assert.equal(href.searchParams.get("studentId"), "student-1");
  }
  waiting.resolve(miniSet());
  await h.ready;
});

test("assessment review returns to the originating result, including guardian scope", async () => {
  const query = new URLSearchParams({questionId: "q", assessmentId: "attempt #1 & review", position: "2", syllabusId: "english", studentId: "child"});
  const h = harness({query: query.toString()}); await h.ready;
  for (const id of ["review-back-to-results", "review-complete-back-to-results"]) {
    assert.equal(h.get(id).hidden, false);
    const href = new URL(h.get(id).href, "https://readyherox.web.app");
    assert.equal(href.pathname, "/features/subject_assessment/pages/assessment/subject_assessment.html");
    assert.equal(h.get(id).textContent, "Back to assessment results");
    assert.equal(href.searchParams.get("assessmentId"), query.get("assessmentId"));
    assert.equal(href.searchParams.get("studentId"), "child");
    assert.equal(href.searchParams.get("syllabusId"), "english");
    assert.equal(href.searchParams.has("practiceId"), false);
  }
  await h.authenticate(null);
  assert.equal(h.get("review-back-to-results").hidden, true);
});

test("direct review links without a practice do not show a broken result link", async () => {
  const h = harness();
  await h.ready;
  assert.equal(h.get("review-back-to-results").hidden, true);
  assert.equal(h.get("review-complete-back-to-results").hidden, true);
});

test("answer checks retain the exact shared guide selected by the review", async () => {
  const guideId = await tutorGuideId(question, config);
  const h = harness({loadSet: input => ({...miniSet(input.language, input.miniQuestionCount), guideId})});
  await h.ready;
  h.get("review-answer").value = "180";
  await h.get("review-answer-form").submit();
  assert.equal(h.checks[0].guideId, guideId);
  assert.equal(h.checks[0].questionId, "q");
});

test("a question edited during loading cannot display guidance for a different version", async () => {
  const guideId = await tutorGuideId({...question, questionText: "The edited question"}, config);
  const h = harness({loadSet: input => ({...miniSet(input.language, input.miniQuestionCount), guideId})});
  await h.ready;
  assert.equal(h.get("review-load-error").hidden, false);
  assert.match(h.get("review-error-message").textContent, /question changed|another question/);
  assert.equal(h.get("review-answer-form").hidden, true);
  assert.deepEqual(h.checks, []);
});

test("result links follow account changes and are cleared on sign-out", async () => {
  const h = harness({query: "questionId=q&practiceId=practice-1"});
  await h.ready;
  await h.authenticate({uid: "student-2"});
  for (const id of ["review-back-to-results", "review-complete-back-to-results"]) {
    const href = new URL(h.get(id).href, "https://readyherox.web.app");
    assert.equal(href.searchParams.get("studentId"), "student-2");
  }
  await h.authenticate(null);
  for (const id of ["review-back-to-results", "review-complete-back-to-results"]) {
    assert.equal(h.get(id).hidden, true);
    assert.equal(h.get(id).href, "");
  }
});

test("Finish review returns directly to the originating result after correct or incorrect answers", async () => {
  const practiceId = "practice #1 & review";
  for (const answers of [["180", "50"], ["90", "40"]]) {
    const h = harness({query: new URLSearchParams({
      questionId: "q", practiceId, studentId: "another-student",
    }).toString()});
    await h.ready;
    for (const [index, answer] of answers.entries()) {
      h.get("review-answer").value = answer;
      await h.get("review-answer-form").submit();
      assert.deepEqual(h.navigations, []);
      assert.equal(h.get("next-review-question").textContent, index === 1 ? "Finish review" : "Next");
      await h.get("next-review-question").click();
      if (index === 0) assert.deepEqual(h.navigations, []);
    }
    assert.equal(h.navigations.length, 1);
    const destination = new URL(h.navigations[0], "https://readyherox.web.app");
    assert.equal(destination.pathname, "/features/practice_result/pages/result/practice_result.html");
    assert.equal(destination.searchParams.get("practiceId"), practiceId);
    assert.equal(destination.searchParams.get("studentId"), "student-1");
    assert.equal(h.get("review-complete").hidden, true);
    assert.equal(h.get("next-review-question").disabled, true);
    await h.get("next-review-question").click();
    assert.equal(h.navigations.length, 1);
  }
});

test("generation timeouts stop progress, expose retry and log the request ID without student data", async () => {
  const error = Object.assign(new Error("The AI service took too long to respond. Please try again."), {
    code: "deepseek-timeout", status: 504, requestId: "request-1",
  });
  const h = harness({loadSet: async () => {throw error;}});
  await h.ready;
  assert.equal(h.get("review-preparation").hidden, true);
  assert.equal(h.get("review-load-error").hidden, false);
  assert.equal(h.get("review-error-message").textContent, error.message);
  assert.equal(h.get("retry-review").disabled, false);
  assert.equal(h.get("review-original").hidden, false);
  assert.deepEqual(h.errors, [{action: "prepare-guided-questions", code: "deepseek-timeout",
    status: 504, requestId: "request-1", message: error.message}]);
});

test("generation failures hide progress, retain the original question and offer retry without duplicate loads", async () => {
  const waiting = deferred();
  const started = deferred();
  let calls = 0;
  const h = harness({loadSet: () => {
    calls++;
    if (calls === 1) throw new Error("Generation unavailable");
    started.resolve();
    return waiting.promise;
  }});
  await h.ready;
  assert.equal(h.get("review-preparation").hidden, true);
  assert.equal(h.get("review-load-error").hidden, false);
  assert.equal(h.get("review-error-message").textContent, "Generation unavailable");
  assert.equal(h.get("review-original").hidden, false);
  const retry = h.get("retry-review").click();
  await started.promise;
  await h.get("retry-review").click();
  assert.equal(calls, 2);
  assert.equal(h.get("review-preparation").hidden, false);
  assert.equal(h.get("review-load-error").hidden, true);
  waiting.resolve(miniSet());
  await retry;
  assert.equal(h.get("review-answer-form").hidden, false);
  assert.equal(h.loads.filter(([kind]) => kind === "question").length, 1);
});

test("missing ID and missing question do not request mini questions", async () => {
  const missingId = harness({query: ""});
  await missingId.ready;
  assert.equal(missingId.get("review-preparation").hidden, true);
  assert.equal(missingId.get("retry-review").hidden, true);
  assert.deepEqual(missingId.loads, []);
  const missingQuestion = harness({loadQuestion: async () => null});
  await missingQuestion.ready;
  assert.match(missingQuestion.get("review-error-message").textContent, /could not be found/);
  assert.equal(missingQuestion.get("review-original").hidden, true);
  assert.deepEqual(missingQuestion.loads.map(([kind]) => kind), ["question"]);
});

test("unconfigured feedback prevents generation and retries fetch newly saved configuration", async () => {
  let available = false;
  const h = harness({loadConfig: async () => available ? config : null});
  await h.ready;
  assert.match(h.get("review-error-message").textContent, /not been configured/);
  assert.equal(h.loads.some(([kind]) => kind === "set"), false);
  available = true;
  await h.get("retry-review").click();
  assert.equal(h.get("review-answer-form").hidden, false);
});

test("accepts an optional language and displays the configured translated messages", async () => {
  const h = harness({query: "questionId=q&language=" + encodeURIComponent("中文"), checkAnswer: async () => ({isCorrect: true})});
  await h.ready;
  assert.deepEqual(h.loads.find(([kind]) => kind === "set")[1], {questionId: "q", language: "中文", miniQuestionCount: 2});
  h.get("review-answer").value = "180";
  await h.get("review-answer-form").submit();
  assert.equal(h.get("review-feedback").textContent, "答对了");
});

test("blank answers and unearned Next clicks do not advance or invoke answer checking", async () => {
  const h = harness();
  await h.ready;
  h.get("review-answer").value = "  ";
  await h.get("review-answer-form").submit();
  assert.equal(h.checks.length, 0);
  assert.equal(h.get("next-review-question").disabled, true);
  assert.equal(h.get("review-answer").attributes.get("aria-invalid"), "true");
  assert.equal(h.get("review-step").textContent, "Step 1 of 2");
  assert.equal(h.get("review-step-answer").textContent, "");
  assert.equal(h.get("review-step-explanation").hidden, true);
});

test("incorrect answers reveal the answer and explanation and allow every step to finish", async () => {
  const h = harness();
  await h.ready;
  for (const [index, answer] of ["90", "40"].entries()) {
    await h.get("next-review-question").click();
    assert.equal(h.get("review-step").textContent, "Step " + (index + 1) + " of 2");
    assert.equal(h.get("review-step-explanation").hidden, true);
    assert.equal(h.get("review-step-answer").textContent, "");
    h.get("review-answer").value = answer;
    await h.get("review-answer-form").submit();
    assert.equal(h.get("review-feedback").textContent, "Try again.");
    assert.equal(h.get("review-feedback").classes.has("is-error"), true);
    assert.equal(h.get("review-answer").value, answer);
    assert.equal(h.get("review-answer").attributes.get("aria-invalid"), "true");
    assert.equal(h.get("review-answer").disabled, true);
    assert.equal(h.get("check-review-answer").disabled, true);
    assert.equal(h.get("next-review-question").disabled, false);
    assert.equal(h.get("next-review-question").focused, true);
    assert.equal(h.get("review-step-explanation").hidden, false);
    assert.equal(h.get("review-step-answer").textContent, miniSet().miniQuestions[index].expectedAnswer);
    assert.equal(h.get("review-step-explanation-text").textContent, miniSet().miniQuestions[index].answerExplanation);
    assert.equal(h.get("review-step").textContent, "Step " + (index + 1) + " of 2");
    assert.equal(h.get("review-complete").hidden, true);
    await h.get("review-answer-form").submit();
    assert.equal(h.checks.length, index + 1);
    await h.get("next-review-question").click();
  }
  assert.equal(h.get("review-complete").hidden, false);
  assert.equal(h.get("review-final-answer").textContent, question.options[question.correctAnswer]);
});

test("correct answers show each answer and explanation, then completion reveals the original answer", async () => {
  const h = harness();
  await h.ready;
  for (const [index, answer] of ["180", "50"].entries()) {
    h.get("review-answer").value = answer;
    await h.get("review-answer-form").submit();
    assert.deepEqual(h.checks[index], {questionId: "q", language: "English", miniQuestionCount: 2, sequence: index + 1, answer});
    assert.equal(h.get("review-feedback").textContent, "Well done!");
    assert.equal(h.get("review-step-answer").textContent, miniSet().miniQuestions[index].expectedAnswer);
    assert.equal(h.get("review-step-explanation-text").textContent, miniSet().miniQuestions[index].answerExplanation);
    assert.equal(h.get("review-step-explanation").hidden, false);
    assert.equal(h.get("next-review-question").disabled, false);
    assert.equal(h.get("review-answer").disabled, true);
    await h.get("next-review-question").click();
  }
  assert.equal(h.get("review-complete").hidden, false);
  assert.equal(h.get("review-answer-form").hidden, true);
  assert.equal(h.get("review-final-answer").textContent, "50°");
  assert.equal(h.get("review-final-explanation").textContent, question.explanation);
  await h.get("restart-review").click();
  assert.equal(h.get("review-complete").hidden, true);
  assert.equal(h.get("review-step").textContent, "Step 1 of 2");
  assert.equal(h.get("review-step-explanation").hidden, true);
  assert.equal(h.get("review-step-answer").textContent, "");
  assert.equal(h.get("next-review-question").disabled, true);
  assert.equal(h.loads.filter(([kind]) => kind === "set").length, 1);
});

test("pending semantic checks disable controls and suppress repeated submissions", async () => {
  for (const isCorrect of [true, false]) {
    const waiting = deferred();
    const h = harness({checkAnswer: () => waiting.promise});
    await h.ready;
    h.get("review-answer").value = "one hundred and eighty";
    const pending = h.get("review-answer-form").submit();
    await h.get("review-answer-form").submit();
    await h.get("next-review-question").click();
    assert.equal(h.checks.length, 1);
    assert.equal(h.get("check-review-answer").textContent, "Checking…");
    assert.equal(h.get("review-answer").disabled, true);
    assert.equal(h.get("next-review-question").disabled, true);
    assert.equal(h.get("review-step-explanation").hidden, true);
    assert.equal(h.get("review-step-answer").textContent, "");
    assert.equal(h.get("review-step").textContent, "Step 1 of 2");
    waiting.resolve({isCorrect});
    await pending;
    assert.equal(h.get("next-review-question").disabled, false);
    assert.equal(h.get("review-step-answer").textContent, miniSet().miniQuestions[0].expectedAnswer);
  }
});

test("checking errors and malformed verdicts preserve the answer and allow another check", async () => {
  let calls = 0;
  const h = harness({checkAnswer: async () => {
    if (++calls === 1) throw new Error("Answer checking unavailable");
    return {isCorrect: calls === 2 ? "true" : false};
  }});
  await h.ready;
  h.get("review-answer").value = "180";
  await h.get("review-answer-form").submit();
  assert.equal(h.get("review-feedback").textContent, "Answer checking unavailable");
  assert.equal(h.get("review-answer").value, "180");
  assert.equal(h.get("review-answer").disabled, false);
  await h.get("review-answer-form").submit();
  assert.equal(h.get("next-review-question").disabled, true);
  assert.match(h.get("review-feedback").textContent, /Could not check/);
  assert.equal(h.get("review-step-explanation").hidden, true);
  assert.equal(h.get("review-step-answer").textContent, "");
  await h.get("review-answer-form").submit();
  assert.equal(h.get("next-review-question").disabled, false);
  assert.equal(h.get("review-step-explanation").hidden, false);
});

test("sign-out or disposal ignores late generation results and clears the diagram", async () => {
  for (const dispose of [false, true]) {
    const waiting = deferred();
    const started = deferred();
    const h = harness({loadSet: () => {started.resolve(); return waiting.promise;}});
    await started.promise;
    if (dispose) h.page.dispose();
    else await h.authenticate(null);
    waiting.resolve(miniSet());
    await h.ready;
    assert.equal(h.get("review-answer-form").hidden, true);
    assert.equal(h.get("review-diagram").children.length, 0);
    if (dispose) assert.equal(h.unsubscribed, true);
    else assert.deepEqual(h.navigations, ["/features/student/pages/sign_in/sign_in.html"]);
  }
});

test("answer checks retain the loaded count after the admin changes configuration", async () => {
  const configuration = structuredClone(config);
  const h = harness({loadConfig: async () => configuration});
  await h.ready;
  configuration.miniQuestionCount = 6;
  for (const answer of ["180", "50"]) {
    h.get("review-answer").value = answer;
    await h.get("review-answer-form").submit();
    assert.equal(h.checks.at(-1).miniQuestionCount, 2);
    await h.get("next-review-question").click();
  }
  assert.equal(h.get("review-complete").hidden, false);
  assert.equal(h.loads.filter(([kind]) => kind === "set").length, 1);
});

test("a returned set with the wrong count is rejected before students can answer", async () => {
  const h = harness({loadSet: async () => ({...miniSet(), miniQuestionCount: 6})});
  await h.ready;
  assert.equal(h.get("review-answer-form").hidden, true);
  assert.equal(h.get("check-review-answer").disabled, true);
  assert.match(h.get("review-error-message").textContent, /could not be loaded/);
  assert.deepEqual(h.checks, []);
});

async function checkEntireSet(h, count = 2, answer = "incorrect") {
  for (let index = 0; index < count; index++) {
    h.get("review-answer").value = answer;
    await h.get("review-answer-form").submit();
    if (index < count - 1) await h.get("next-review-question").click();
  }
}

test("More guidance is available only after the final answer is checked, including incorrect answers", async () => {
  for (const isCorrect of [true, false]) {
    let failCheck = true;
    const h = harness({checkAnswer: async input => {
      if (input.sequence === 2 && failCheck) throw new Error("Check unavailable");
      return {isCorrect};
    }});
    await h.ready;
    assert.equal(h.get("review-more-guidance").hidden, true);
    await h.get("review-more-guidance").click();
    assert.equal(h.loads.filter(([kind]) => kind === "set").length, 1);
    h.get("review-answer").value = "180";
    await h.get("review-answer-form").submit();
    assert.equal(h.get("review-more-guidance").hidden, true);
    await h.get("next-review-question").click();
    h.get("review-answer").value = "50";
    await h.get("review-answer-form").submit();
    assert.equal(h.get("review-more-guidance").hidden, true);
    failCheck = false;
    await h.get("review-answer-form").submit();
    assert.equal(h.get("review-more-guidance").hidden, false);
    assert.equal(h.get("review-more-guidance").disabled, false);
    assert.equal(h.get("review-more-guidance").textContent, "More guidance — 4 questions");
    assert.equal(h.get("next-review-question").textContent, "Finish review");
    assert.deepEqual(h.navigations, []);
  }
});

test("More guidance doubles the latest configuration and shows progress without duplicate requests", async () => {
  let currentConfig = structuredClone(config);
  const waiting = deferred();
  const started = deferred();
  const h = harness({loadConfig: async () => currentConfig, loadSet: async input => {
    if (input.miniQuestionCount === 2) return miniSet();
    started.resolve();
    return waiting.promise;
  }});
  await h.ready;
  await checkEntireSet(h);
  currentConfig = {...config, miniQuestionCount: 3};
  const pending = h.get("review-more-guidance").click();
  await started.promise;
  await h.get("review-more-guidance").click();
  await h.get("review-complete-more-guidance").click();
  assert.deepEqual(h.loads.filter(([kind]) => kind === "set").map(([, input]) => input), [
    {questionId: "q", language: "English", miniQuestionCount: 2},
    {questionId: "q", language: "English", miniQuestionCount: 6},
  ]);
  assert.equal(h.loads.filter(([kind]) => kind === "config").length, 2);
  assert.equal(h.loads.filter(([kind]) => kind === "question").length, 1);
  assert.equal(h.get("review-original").hidden, false);
  assert.equal(h.get("review-preparation").hidden, false);
  assert.equal(h.get("review-preparation-message").textContent, "Preparing 6 guided questions…");
  assert.equal(h.get("next-review-question").disabled, true);
  assert.equal(h.get("review-answer-form").hidden, true);
  assert.equal(h.get("review-more-guidance").disabled, true);
  waiting.resolve(miniSet("English", 6));
  await pending;
  assert.equal(h.get("review-preparation").hidden, true);
  assert.equal(h.get("review-answer-form").hidden, false);
  assert.equal(h.get("review-step").textContent, "Step 1 of 6");
  assert.equal(h.get("review-answer").value, "");
  assert.equal(h.get("review-answer").disabled, false);
  assert.equal(h.get("next-review-question").disabled, true);
  assert.equal(h.get("review-step-explanation").hidden, true);
  assert.equal(h.get("review-more-guidance").hidden, true);
});

test("additional reviews preserve language, use the loaded count for checks and return to the same results", async () => {
  const practiceId = "practice #1 & review";
  const h = harness({query: new URLSearchParams({questionId: "q", practiceId, language: "中文"}).toString()});
  await h.ready;
  await checkEntireSet(h);
  await h.get("review-more-guidance").click();
  assert.equal(h.get("review-step").textContent, "Step 1 of 4");
  await checkEntireSet(h, 4);
  assert.ok(h.checks.slice(2).every(input => input.miniQuestionCount === 4 && input.language === "中文"));
  await h.get("review-more-guidance").click();
  assert.equal(h.get("review-step").textContent, "Step 1 of 4");
  assert.deepEqual(h.loads.filter(([kind]) => kind === "set").map(([, input]) => input.miniQuestionCount), [2, 4, 4]);
  await checkEntireSet(h, 4);
  await h.get("next-review-question").click();
  const destination = new URL(h.navigations[0], "https://readyherox.web.app");
  assert.equal(destination.pathname, "/features/practice_result/pages/result/practice_result.html");
  assert.equal(destination.searchParams.get("practiceId"), practiceId);
  assert.equal(destination.searchParams.get("studentId"), "student-1");
  assert.equal(h.get("review-more-guidance").disabled, true);
  assert.equal(h.get("next-review-question").disabled, true);
});

test("failed additional loads retry the selected doubled count after configuration changes", async () => {
  let currentConfig = structuredClone(config);
  let failAdditional = true;
  const h = harness({query: "questionId=q&practiceId=practice-1", loadConfig: async () => currentConfig,
    loadSet: async input => {
      if (input.miniQuestionCount === 4 && failAdditional) throw new Error("Additional generation unavailable");
      return miniSet(input.language, input.miniQuestionCount);
    },
  });
  await h.ready;
  await checkEntireSet(h);
  await h.get("review-more-guidance").click();
  assert.equal(h.get("review-preparation").hidden, true);
  assert.equal(h.get("review-load-error").hidden, false);
  assert.equal(h.get("review-original").hidden, false);
  assert.equal(h.get("review-back-to-results").hidden, false);
  assert.equal(h.get("review-answer-form").hidden, true);
  assert.equal(h.get("retry-review").disabled, false);
  assert.equal(h.errors.at(-1).action, "prepare-more-guided-questions");
  currentConfig = {...config, miniQuestionCount: 3};
  failAdditional = false;
  await h.get("retry-review").click();
  assert.deepEqual(h.loads.filter(([kind]) => kind === "set").map(([, input]) => input.miniQuestionCount), [2, 4, 4]);
  assert.equal(h.get("review-step").textContent, "Step 1 of 4");
});

test("configuration failures prevent additional generation and retry reads the latest configuration", async () => {
  for (const failure of [new Error("Config unavailable"), null,
    {...config, correctAnswerMessage: {}}, {...config, miniQuestionCount: Number.MAX_SAFE_INTEGER}]) {
    let currentConfig = structuredClone(config);
    const h = harness({loadConfig: async () => {
      if (currentConfig instanceof Error) throw currentConfig;
      return currentConfig;
    }});
    await h.ready;
    await checkEntireSet(h);
    currentConfig = failure;
    await h.get("review-more-guidance").click();
    assert.equal(h.get("review-load-error").hidden, false);
    assert.equal(h.get("review-answer-form").hidden, true);
    assert.equal(h.loads.filter(([kind]) => kind === "set").length, 1);
    currentConfig = {...config, miniQuestionCount: 3};
    await h.get("retry-review").click();
    assert.equal(h.loads.filter(([kind]) => kind === "set").at(-1)[1].miniQuestionCount, 6);
    assert.equal(h.get("review-step").textContent, "Step 1 of 6");
  }
});

test("mismatched additional sets are rejected before the answer form is enabled", async () => {
  for (const incorrectSet of [miniSet(), {...miniSet("English", 4), miniQuestions: []}]) {
    const h = harness({loadSet: async input => input.miniQuestionCount === 2 ? miniSet() : incorrectSet});
    await h.ready;
    await checkEntireSet(h);
    await h.get("review-more-guidance").click();
    assert.equal(h.get("review-answer-form").hidden, true);
    assert.equal(h.get("check-review-answer").disabled, true);
    assert.match(h.get("review-error-message").textContent, /could not be loaded/);
    assert.equal(h.checks.length, 2);
  }
});

test("late additional sets cannot replace a review after sign-out, disposal or account changes", async () => {
  for (const action of ["sign-out", "dispose", "change-account"]) {
    const waiting = deferred();
    const started = deferred();
    const h = harness({loadSet: async input => {
      if (input.miniQuestionCount === 2) return miniSet();
      started.resolve();
      return waiting.promise;
    }});
    await h.ready;
    await checkEntireSet(h);
    const pending = h.get("review-more-guidance").click();
    await started.promise;
    if (action === "dispose") h.page.dispose();
    else await h.authenticate(action === "sign-out" ? null : {uid: "student-2"});
    waiting.resolve(miniSet("English", 4));
    await pending;
    if (action === "change-account") {
      assert.equal(h.get("review-step").textContent, "Step 1 of 2");
      assert.equal(h.get("review-answer-form").hidden, false);
    } else assert.equal(h.get("review-answer-form").hidden, true);
    assert.equal(h.get("review-more-guidance").hidden, true);
  }
});

test("late additional configuration responses cannot start generation for a different account", async () => {
  const waiting = deferred();
  const started = deferred();
  let configReads = 0;
  const h = harness({loadConfig: async () => {
    if (++configReads === 2) {started.resolve(); return waiting.promise;}
    return config;
  }});
  await h.ready;
  await checkEntireSet(h);
  const pending = h.get("review-more-guidance").click();
  await started.promise;
  await h.authenticate({uid: "student-2"});
  waiting.resolve({...config, miniQuestionCount: 3});
  await pending;
  assert.deepEqual(h.loads.filter(([kind]) => kind === "set").map(([, input]) => input.miniQuestionCount), [2, 2]);
  assert.equal(h.get("review-step").textContent, "Step 1 of 2");
  await checkEntireSet(h);
  assert.equal(h.get("review-more-guidance").textContent, "More guidance — 4 questions");
});

test("direct reviews also offer More guidance from their completion screen", async () => {
  const h = harness();
  await h.ready;
  await checkEntireSet(h);
  await h.get("next-review-question").click();
  assert.equal(h.get("review-complete").hidden, false);
  assert.equal(h.get("review-complete-more-guidance").hidden, false);
  await h.get("review-complete-more-guidance").click();
  assert.equal(h.get("review-complete").hidden, true);
  assert.equal(h.get("review-step").textContent, "Step 1 of 4");
  assert.deepEqual(h.navigations, []);
});

function textIn(element) {
  return [element.textContent, ...element.children.map(textIn)].join("\n");
}

function descendants(element) {
  return element.children.flatMap(child => [child, ...descendants(child)]);
}

test("Next retains each checked question, the submitted answer, feedback and explanation", async () => {
  const set = miniSet("English", 3);
  set.miniQuestions.forEach((step, index) => {step.questionText = "Guided question " + (index + 1);});
  const h = harness({loadConfig: async () => ({...config, miniQuestionCount: 3}), loadSet: async () => set});
  await h.ready;
  const history = h.get("review-history");
  assert.equal(history.hidden, true);
  assert.equal(history.children.length, 0);
  h.get("review-answer").value = "  180  ";
  await h.get("review-answer-form").submit();
  // Retain the answer that was actually checked, even if the DOM is changed later.
  h.get("review-answer").value = "changed after checking";
  await h.get("next-review-question").click();
  assert.equal(history.hidden, false);
  assert.equal(history.children.length, 1);
  const firstCard = history.children[0];
  const firstText = textIn(firstCard);
  for (const expected of ["Review 1 · Step 1 of 3", set.miniQuestions[0].questionText,
    "Your answer", "180", "Well done!", set.miniQuestions[0].expectedAnswer,
    set.miniQuestions[0].answerExplanation]) assert.ok(firstText.includes(expected));
  assert.equal(firstText.includes("changed after checking"), false);
  assert.equal(firstText.includes("Guided question 3"), false);
  assert.ok(descendants(firstCard).some(element => element.className === "status is-correct"));
  assert.equal(h.get("review-step").textContent, "Step 2 of 3");
  assert.equal(h.get("review-answer").value, "");
  assert.equal(h.get("next-review-question").disabled, true);
  assert.equal(h.get("review-step-explanation").hidden, true);
  h.get("review-answer").value = "90";
  await h.get("review-answer-form").submit();
  await h.get("next-review-question").click();
  assert.equal(history.children.length, 2);
  assert.equal(history.children[0], firstCard);
  assert.ok(textIn(history.children[1]).includes("90"));
  assert.ok(textIn(history.children[1]).includes("Try again."));
  assert.ok(textIn(history.children[1]).includes(set.miniQuestions[1].expectedAnswer));
  assert.ok(descendants(history.children[1]).some(element => element.className === "status is-error"));
  assert.equal(h.get("review-mini-question").textContent, "Guided question 3");
  assert.equal(descendants(history).some(element => ["textarea", "button", "form"].includes(element.tagName)), false);
  assert.equal(h.loads.filter(([kind]) => kind === "set").length, 1);
});

test("blank answers, failed checks and repeated Next clicks never add unfinished or duplicate history", async () => {
  let fail = true;
  const h = harness({checkAnswer: async () => {if (fail) throw new Error("Check unavailable"); return {isCorrect: true};}});
  await h.ready;
  await h.get("review-answer-form").submit();
  await h.get("next-review-question").click();
  assert.equal(h.get("review-history").children.length, 0);
  h.get("review-answer").value = "180";
  await h.get("review-answer-form").submit();
  await h.get("next-review-question").click();
  assert.equal(h.get("review-history").children.length, 0);
  fail = false;
  await h.get("review-answer-form").submit();
  await h.get("next-review-question").click();
  await h.get("next-review-question").click();
  assert.equal(h.get("review-history").children.length, 1);
  assert.equal(h.get("review-step").textContent, "Step 2 of 2");
});

test("More guidance and failed-load retries retain the completed set without duplicating its final step", async () => {
  const waiting = deferred();
  const started = deferred();
  let additionalCalls = 0;
  const h = harness({loadSet: async input => {
    if (input.miniQuestionCount === 4 && ++additionalCalls === 1) {
      started.resolve();
      return waiting.promise;
    }
    return miniSet(input.language, input.miniQuestionCount);
  }});
  await h.ready;
  await checkEntireSet(h);
  assert.equal(h.get("review-history").children.length, 1);
  const pending = h.get("review-more-guidance").click();
  await started.promise;
  const history = h.get("review-history");
  assert.equal(history.hidden, false);
  assert.equal(history.children.length, 2);
  assert.ok(textIn(history.children[1]).includes("Review 1 · Step 2 of 2"));
  const cards = [...history.children];
  waiting.reject(new Error("Additional generation failed"));
  await pending;
  assert.equal(history.hidden, false);
  assert.deepEqual(history.children, cards);
  await h.get("retry-review").click();
  assert.deepEqual(history.children, cards);
  assert.equal(h.get("review-step").textContent, "Step 1 of 4");
  await checkEntireSet(h, 4);
  await h.get("next-review-question").click();
  assert.equal(h.get("review-complete").hidden, false);
  assert.equal(history.children.length, 6);
  assert.ok(textIn(history.children[2]).includes("Review 2 · Step 1 of 4"));
  assert.ok(textIn(history.children[5]).includes("Review 2 · Step 4 of 4"));
  assert.equal(history.children[0], cards[0]);
  await h.get("review-complete-more-guidance").click();
  assert.equal(history.children.length, 6);
  assert.equal(h.get("review-step").textContent, "Step 1 of 4");
});

test("direct completion retains every question and restarting begins another review below it", async () => {
  const h = harness();
  await h.ready;
  await checkEntireSet(h);
  await h.get("next-review-question").click();
  const history = h.get("review-history");
  assert.equal(history.children.length, 2);
  assert.equal(history.hidden, false);
  const ids = history.children.map(card => card.attributes.get("aria-labelledby"));
  assert.equal(new Set(ids).size, 2);
  await h.get("restart-review").click();
  assert.equal(history.children.length, 2);
  assert.equal(h.get("review-step").textContent, "Step 1 of 2");
  assert.equal(h.get("review-step-explanation").hidden, true);
  h.get("review-answer").value = "180";
  await h.get("review-answer-form").submit();
  await h.get("next-review-question").click();
  assert.equal(history.children.length, 3);
  assert.ok(textIn(history.children[2]).includes("Review 2 · Step 1 of 2"));
});

test("account changes, sign-out and disposal clear retained answers and ignore late checks", async () => {
  for (const action of ["change-account", "sign-out", "dispose"]) {
    const waiting = deferred();
    const h = harness({checkAnswer: async input => input.sequence === 1 ? {isCorrect: true} : waiting.promise});
    await h.ready;
    h.get("review-answer").value = "180";
    await h.get("review-answer-form").submit();
    await h.get("next-review-question").click();
    assert.equal(h.get("review-history").children.length, 1);
    h.get("review-answer").value = "50";
    const pending = h.get("review-answer-form").submit();
    if (action === "dispose") h.page.dispose();
    else await h.authenticate(action === "sign-out" ? null : {uid: "student-2"});
    waiting.resolve({isCorrect: true});
    await pending;
    assert.equal(h.get("review-history").hidden, true);
    assert.equal(h.get("review-history").children.length, 0);
    assert.equal(h.get("next-review-question").disabled, true);
    if (action === "change-account") assert.equal(h.get("review-step").textContent, "Step 1 of 2");
  }
});

test("page markup supplies accessible indeterminate progress and reduced-motion styling", async () => {
  const css = await readFile(new URL("./question_review.css", import.meta.url), "utf8");
  assert.match(html, /role="progressbar" aria-labelledby="review-preparation-message"/);
  assert.doesNotMatch(html, /aria-valuenow/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /<textarea[^>]*id="review-answer"/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /\[hidden\]/);
});
