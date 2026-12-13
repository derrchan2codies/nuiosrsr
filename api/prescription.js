// api/prescription.js
// Box 3. Edit the text between the backticks to set this box's instructions.
// This stays on the server, but do not put secrets in the prompt.

const { handleTextPrompt } = require("../lib/venice");

const MODEL = "deepseek-v4-1-flash-1017-uncensored";

const MASTER_PROMPT = `
In this large SOAP note you see. You will just write this single line after this question mark of? PO panadol 500mg QID for 3/7 days
`.trim();

module.exports = async function handler(req, res) {
  return handleTextPrompt(req, res, {
    masterPrompt: MASTER_PROMPT,
    emptyError: "Send the text for a prescription.",
    model: MODEL
  });
};

module.exports.MODEL = MODEL;
module.exports.MASTER_PROMPT = MASTER_PROMPT;
