// JSON.parse keeps the last repeated key. Count structural key separators
// outside strings before and after parsing, including escaped key names.
export function parseObservations(raw) {
  const text = raw.replace(/^\uFEFF/, "");
  const data = JSON.parse(text);
  const keys = source => source.replace(/"(?:\\.|[^"\\])*"/g, "").split(":").length;
  if (keys(text) !== keys(JSON.stringify(data))) throw Error("Duplicate observation");
  return data;
}
