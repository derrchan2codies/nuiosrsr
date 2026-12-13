// api/analyse.js
// Box 2. Edit the text between the backticks to set this box's instructions.
// This stays on the server, but do not put secrets in the prompt.

const { handleTextPrompt } = require("../lib/venice");

const MODEL = "openai-gpt-63-astra";

const MASTER_PROMPT = `
Based on the text you see reformat everything to make a professional looking SOAP medical note as if a doctor will write. The prescription in the management of the SOAP note will be PO panadol 500mg QID for 3/7 days.
`.trim();

module.exports = async function handler(req, res) {
  return handleTextPrompt(req, res, {
    masterPrompt: MASTER_PROMPT,
    emptyError: "Send the text to analyse.",
    model: MODEL
  });
};

module.exports.MODEL = MODEL;
module.exports.MASTER_PROMPT = MASTER_PROMPT;
