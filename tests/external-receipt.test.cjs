const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const { jsPDF } = require("jspdf");

function load(file, imports = {}) {
  const exports = {};
  const { outputText } = ts.transpileModule(readFileSync(require.resolve("../app/" + file + ".ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  new Function("exports", "require", outputText)(exports, name => imports[name]);
  return exports;
}

load("lib/pdfFonts", { jspdf: { default: jsPDF } }).registerAmiriFont();
const root = "[locale]/transfers/";
const transfer = {
  id: 1, referenceNo: "REF/42", bankReferenceNo: "BANK-123", status: "completed",
  fromAccount: "00001", toAccount: "00002", fromAccountName: "Sender A", toAccountName: "Recipient B",
  toInstitutionName: "Example Bank", amount: 125.5, currency: "LYD", description: "Invoice 42",
  createdByName: "Maker A", approvedByName: "Checker B", createdAt: "2026-12-29T09:00:00Z",
  executedAt: "2026-12-29T09:04:00Z", completedAt: "2026-12-29T09:05:00Z",
};

for (const [provider, label] of [["lypay", "LY Pay"], ["onepay", "OnePay"]]) {
  test(label + " downloads a branded receipt only for completed transfers", async () => {
    const saved = [], lines = [];
    function Document(options) {
      const doc = new jsPDF(options);
      const text = doc.text.bind(doc);
      doc.text = (value, ...args) => { lines.push(...[value].flat()); return text(value, ...args); };
      doc.save = name => saved.push({ name, data: doc.output() });
      return doc;
    }
    const { saveReceiptPdf } = load(root + "external/receiptPdf", {
      jspdf: { jsPDF: Document },
      "@/app/lib/generateTransferPdf": { loadTransferPdfBranding: async () => ({ logo: null, footer: null }) },
      "@/app/lib/numberToArabicWords": load("lib/numberToArabicWords"),
      "../lypay/formatters": load(root + "lypay/formatters"),
      "../onepay/formatters": load(root + "onepay/formatters"),
    });
    for (const status of ["pendingApproval", "pendingProviderResponse", "failed", "unknown"]) {
      await assert.rejects(saveReceiptPdf(provider, { ...transfer, status }), /Only completed/);
    }
    await saveReceiptPdf(provider, transfer);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].name, provider + "_receipt_REF-42.pdf");
    assert.ok(saved[0].data.startsWith("%PDF-"));
    for (const value of [label + " Transfer Receipt", "REF/42", "BANK-123", "00001", "00002",
      "Sender A", "Recipient B", "Example Bank", "125.500 LYD", "Invoice 42", "Maker A", "Checker B"]) {
      assert.ok(lines.includes(value), value);
    }
  });
}
