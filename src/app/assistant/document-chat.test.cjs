const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  createDocumentChatFormData,
  resolveAssistantDocuments,
  toggleDocumentSelection,
  validateAssistantPdf,
} = require("./document-chat.ts");

function document(id, name, type = "application/pdf") {
  return {
    id,
    name,
    size: 12,
    type,
    createdAt: null,
    storageStatus: "local_only",
    file: null,
    addedAt: new Date(0),
  };
}

test("selects and resolves multiple library PDFs by document ID", () => {
  const firstFile = new File(["first"], "first.pdf", {
    type: "application/pdf",
  });
  const secondFile = new File(["second"], "second.pdf", {
    type: "application/pdf",
  });
  const docs = [document("one", "first.pdf"), document("two", "second.pdf")];
  const selectedIds = toggleDocumentSelection(
    toggleDocumentSelection([], "one"),
    "two",
  );
  const resolved = resolveAssistantDocuments(
    docs,
    selectedIds,
    (id) => new Map([["one", firstFile], ["two", secondFile]]).get(id) ?? null,
  );

  assert.deepEqual(
    resolved.map(({ document: item, file }) => [item.id, file?.name]),
    [
      ["one", "first.pdf"],
      ["two", "second.pdf"],
    ],
  );
});

test("removing a document removes it from the active selection", () => {
  assert.deepEqual(toggleDocumentSelection(["one", "two"], "one"), ["two"]);
});

test("marks a selected metadata entry unavailable when its File is missing", () => {
  const resolved = resolveAssistantDocuments(
    [document("old", "old.pdf")],
    ["old"],
    () => null,
  );

  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].file, null);
});

test("sends selected files, filenames, IDs, question, and history as multipart form data", async () => {
  const firstFile = new File(["first"], "first.pdf", {
    type: "application/pdf",
  });
  const secondFile = new File(["second"], "second.pdf", {
    type: "application/pdf",
  });
  const formData = createDocumentChatFormData(
    "Compare these PDFs.",
    [{ role: "user", content: "Earlier question" }],
    [
      { documentId: "one", file: firstFile },
      { documentId: "two", file: secondFile },
    ],
  );

  assert.equal(formData.get("message"), "Compare these PDFs.");
  assert.deepEqual(JSON.parse(formData.get("document_ids")), ["one", "two"]);
  assert.deepEqual(JSON.parse(formData.get("history")), [
    { role: "user", content: "Earlier question" },
  ]);
  assert.deepEqual(
    formData.getAll("files").map((file) => file.name),
    ["first.pdf", "second.pdf"],
  );
});

test("supports a directly attached PDF without a library document ID", () => {
  const file = new File(["direct"], "direct.pdf", {
    type: "application/pdf",
  });
  const formData = createDocumentChatFormData("Question", [], [
    { documentId: null, file },
  ]);

  assert.deepEqual(JSON.parse(formData.get("document_ids")), [null]);
  assert.equal(formData.getAll("files")[0].name, "direct.pdf");
});

test("validates invalid and oversized direct PDF attachments", () => {
  const invalid = new File(["text"], "notes.txt", { type: "text/plain" });
  const oversized = {
    name: "large.pdf",
    type: "application/pdf",
    size: 100 * 1024 * 1024 + 1,
  };

  assert.equal(validateAssistantPdf(invalid), "Only PDF files can be attached.");
  assert.equal(validateAssistantPdf(oversized), "PDF files must be 100 MB or smaller.");
});
