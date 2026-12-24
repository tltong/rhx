const MCQ_IMAGE_PATH = /^mcq-question-images\/[a-f0-9]{64}\.png$/;

function normalizeQuestionImage(image, hasDiagram) {
  if (!hasDiagram) {
    if (image != null) throw new Error("Only diagram questions can include an image.");
    return null;
  }
  if (!image || typeof image !== "object" || Array.isArray(image)) {
    throw new Error("A diagram question needs a PNG image.");
  }
  const {storagePath, url} = image;
  const description = typeof image.description === "string" ? image.description.trim() : "";
  if (typeof storagePath !== "string" || !MCQ_IMAGE_PATH.test(storagePath) ||
      !description || description.length > 4000 || typeof url !== "string") {
    throw new Error("The question image reference or description is invalid.");
  }
  const address = new URL(url);
  const match = address.pathname.match(/^\/v0\/b\/([^/]+)\/o\/([^/]+)$/);
  if (address.origin !== "https://firebasestorage.googleapis.com" || address.username || address.password ||
      !match || decodeURIComponent(match[2]) !== storagePath || address.searchParams.get("alt") !== "media" ||
      !address.searchParams.get("token") || address.hash) {
    throw new Error("The question image must use its Firebase Storage download URL.");
  }
  return Object.freeze({storagePath, url, description});
}

module.exports = {normalizeQuestionImage};
