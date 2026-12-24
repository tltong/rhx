const assert = require("node:assert/strict");
const {test} = require("node:test");
const sharp = require("sharp");
const {createMcqPictureService, validatePng} = require("./mcq_picture_service");

async function png() {
  return sharp({create: {width: 20, height: 20, channels: 3, background: "#aabbcc"}}).png().toBuffer();
}
const question = {questionText: "Read the scale.", options: {a: "1", b: "2", c: "3", d: "4"}, correctAnswer: "b",
  imageDescription: "The scale reads 2."};

test("PNG is verified before upload and identical image bytes reuse Storage", async () => {
  const bytes = await png(), calls = [];
  let metadata;
  const file = {
    async save(actual, options) {
      assert.deepEqual(actual, bytes);
      assert.equal(options.preconditionOpts.ifGenerationMatch, 0);
      if (metadata) throw Object.assign(new Error("Object exists"), {code: 412});
      metadata = options.metadata;
      calls.push("save");
    },
    async getMetadata() {return [metadata];},
  };
  const service = createMcqPictureService({
    getBucket: () => ({name: "test.appspot.com", file: () => file}),
    generate: async () => {calls.push("generate"); return {images: [{mimeType: "image/png", base64: bytes.toString("base64")}]};},
    review: async (input, options) => {
      calls.push("review");
      assert.equal(input.image.mimeType, "image/png");
      assert.equal(options.provider, "openai");
      return {matchesDescription: true, correctOption: "B"};
    },
  });
  const {image} = await service.create(question);
  assert.deepEqual(calls, ["generate", "review", "save"]);
  assert.match(image.storagePath, /^mcq-question-images\/[a-f0-9]{64}\.png$/);
  assert.equal(image.description, question.imageDescription);
  assert.deepEqual(await service.upload(bytes, question.imageDescription), image);
  assert.equal(calls.filter(call => call === "save").length, 1);
});

test("a mismatched visual is rejected and admin previews perform no Storage operations", async () => {
  const bytes = await png();
  let matchesDescription = false;
  const service = createMcqPictureService({
    getBucket: () => assert.fail("Preview or incorrect visual reached Storage"),
    generate: async () => ({images: [{mimeType: "image/png", base64: bytes.toString("base64")}]}),
    review: async () => ({matchesDescription, correctOption: "b"}),
  });
  await assert.rejects(() => service.create(question), /did not pass/);
  matchesDescription = true;
  const draft = await service.create(question, {previewOnly: true});
  assert.equal(draft.image, undefined);
  assert.deepEqual(draft.previewImage, {mimeType: "image/png", base64: bytes.toString("base64"), description: question.imageDescription});
  const jpeg = await sharp(bytes).jpeg().toBuffer();
  await assert.rejects(() => validatePng(jpeg), /PNG image/);
});
