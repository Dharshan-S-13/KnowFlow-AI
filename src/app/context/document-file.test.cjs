const assert = require("node:assert/strict");
const { test } = require("node:test");
const { resolveDocumentFile } = require("./document-file.ts");

test("resolves the selected library PDF by document ID", () => {
  const file = new File(["pdf content"], "lecture.pdf", {
    type: "application/pdf",
  });
  const filesById = new Map([["document-123", file]]);

  assert.equal(resolveDocumentFile(filesById, "document-123"), file);
});

test("returns no file when the selected library PDF is unavailable", () => {
  const filesById = new Map();

  assert.equal(resolveDocumentFile(filesById, "document-after-refresh"), null);
});
