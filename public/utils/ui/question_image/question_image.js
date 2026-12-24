export function createQuestionImage(document, visual, className = "") {
  if (typeof visual?.url !== "string" || !visual.url.startsWith("https://")) return null;
  const {url, description} = visual;
  const image = document.createElement("img");
  image.src = url;
  image.alt = description || "";
  image.className = className;
  return image;
}

export function createQuestionFigure(document, visual) {
  const image = createQuestionImage(document, visual);
  if (!image) return null;
  const figure = document.createElement("figure");
  figure.className = "question-diagram";
  figure.append(image);
  return figure;
}
