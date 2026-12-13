const assert = require("node:assert/strict");
const fs = require("fs");
const { afterEach, describe, test } = require("node:test");

const chat = require("../api/chat");
const analyse = require("../api/analyse");
const prescription = require("../api/prescription");

const FIXED_MODEL = "deepseek-v4-1-flash-1017-uncensored";

const ORIGINAL_KEY = process.env.VENICE_API_KEY;
const ORIGINAL_FETCH = global.fetch;

function restoreEnv() {
  if (ORIGINAL_KEY === undefined) {
    delete process.env.VENICE_API_KEY;
  } else {
    process.env.VENICE_API_KEY = ORIGINAL_KEY;
  }

  global.fetch = ORIGINAL_FETCH;
}

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

function request(handler, body, method = "POST") {
  return handler(
    {
      method,
      body
    },
    mockRes()
  ).then((res) => res);
}

function mockVenice(reply, status = 200) {
  const calls = [];

  global.fetch = async (url, options) => {
    calls.push({
      url,
      options,
      body: JSON.parse(options.body)
    });

    return {
      ok: status >= 200 && status < 300,
      status,
      async json() {
        return {
          choices: [{ message: { content: reply } }]
        };
      }
    };
  };

  return calls;
}

afterEach(restoreEnv);

describe("venice box prompts", () => {
  test("the page leaves box 1 empty until retrieve and replaces each box with only its answer", () => {
    const html = fs.readFileSync(
      require.resolve("../index.html"),
      "utf8"
    );

    assert.equal(html.includes("save-consultation"), false);
    assert.match(html, /fetch\('\/api\/retrieve-consultation'/);
    assert.match(html, /'\/api\/analyse'/);
    assert.match(html, /'\/api\/prescription'/);
    assert.match(html, /const text = box1\.textContent;/);
    assert.match(html, /const text = box2\.textContent;/);
    assert.match(html, /box\.textContent = data\.reply;/);
    assert.equal(html.includes("retrieveConsultation();"), false);
    assert.match(html, /const FIRST_RETRIEVE_MS = 90 \* 1000;/);
    assert.match(html, /const REPEAT_RETRIEVE_MS = 90 \* 1000;/);
    assert.match(
      html,
      /window\.setTimeout\(\(\) => \{\s*retrieveButton\.click\(\);\s*window\.setInterval\(\(\) => \{\s*retrieveButton\.click\(\);\s*\}, REPEAT_RETRIEVE_MS\);\s*\}, FIRST_RETRIEVE_MS\);/
    );
    assert.equal(/<button[^>]*\sdisabled\b/.test(html), false);
    const indicatorAt = html.indexOf('id="retrieve-indicator"');
    const box1At = html.indexOf('id="box1"');
    assert.ok(indicatorAt > -1 && indicatorAt < box1At);
    assert.match(html, /<div id="box1" class="box"[^>]*><\/div>/);
    assert.match(html, /background:\s*#d00000/);
    assert.match(html, /\.retrieve-indicator\.is-fresh\s*\{\s*background:\s*#1f9d45;\s*\}/);
    assert.match(html, /const RETRIEVE_FRESH_MS = 50 \* 1000;/);
    assert.match(html, /The indicator stays green for 50 seconds/);
    assert.match(html, /retrieveConsultation\(\{\s*freshOnSuccess:\s*true\s*\}\)/);
    assert.match(html, /if \(options\.freshOnSuccess && text\.trim\(\)\) \{\s*markRetrieveFresh\(\);\s*\}/);
    assert.match(
      html,
      /else if \(options\.freshOnSuccess\) \{\s*window\.clearTimeout\(retrieveFreshTimer\);\s*retrieveFreshTimer = 0;\s*box1\.textContent = '';\s*setRetrieveIndicator\(false\);\s*\}/
    );
    assert.match(
      html,
      /retrieveFreshTimer = window\.setTimeout\(\(\) => \{\s*retrieveFreshTimer = 0;\s*box1\.textContent = '';\s*setRetrieveIndicator\(false\);\s*\}, RETRIEVE_FRESH_MS\);/
    );
  });

  test("box 2 and box 3 keep different master prompts", () => {
    assert.notEqual(analyse.MASTER_PROMPT, prescription.MASTER_PROMPT);
    assert.notEqual(analyse.MASTER_PROMPT, chat.MASTER_PROMPT);
    assert.match(analyse.MASTER_PROMPT, /analysis/i);
    assert.match(prescription.MASTER_PROMPT, /prescription/i);
  });

  test("each route fixes its own model", () => {
    assert.equal(analyse.MODEL, FIXED_MODEL);
    assert.equal(chat.MODEL, FIXED_MODEL);
    assert.equal(prescription.MODEL, FIXED_MODEL);
  });

  test("analysis sends box text with its own prompt and returns only the reply", async () => {
    process.env.VENICE_API_KEY = "test-key";
    const calls = mockVenice("only the analysis");

    const result = await request(analyse, {
      text: "consultation notes"
    });

    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.body, { reply: "only the analysis" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.venice.ai/api/v1/chat/completions");
    assert.equal(calls[0].options.headers.Authorization, "Bearer test-key");
    assert.equal(calls[0].body.model, analyse.MODEL);
    assert.equal(calls[0].body.stream, false);
    assert.deepEqual(calls[0].body.messages, [
      { role: "system", content: analyse.MASTER_PROMPT },
      { role: "user", content: "consultation notes" }
    ]);
  });

  test("prescription sends box text with its own prompt", async () => {
    process.env.VENICE_API_KEY = "test-key";
    const calls = mockVenice("only the prescription");

    const result = await request(prescription, {
      text: "the analysis"
    });

    assert.equal(result.statusCode, 200);
    assert.equal(result.body.reply, "only the prescription");
    assert.equal(calls[0].body.model, prescription.MODEL);
    assert.deepEqual(calls[0].body.messages, [
      { role: "system", content: prescription.MASTER_PROMPT },
      { role: "user", content: "the analysis" }
    ]);
  });

  test("chat still adds its own master prompt", async () => {
    process.env.VENICE_API_KEY = "test-key";
    const calls = mockVenice("hello back");

    const result = await request(chat, {
      messages: [{ role: "user", content: "hello" }]
    });

    assert.equal(result.statusCode, 200);
    assert.equal(result.body.reply, "hello back");
    assert.equal(calls[0].body.model, chat.MODEL);
    assert.equal(calls[0].body.messages[0].content, chat.MASTER_PROMPT);
    assert.deepEqual(calls[0].body.messages[1], {
      role: "user",
      content: "hello"
    });
  });

  test("rejects a missing key, a bad method, and empty text", async () => {
    delete process.env.VENICE_API_KEY;
    const missingKey = await request(analyse, { text: "notes" });
    assert.equal(missingKey.statusCode, 500);
    assert.match(missingKey.body.error, /VENICE_API_KEY/);

    process.env.VENICE_API_KEY = "test-key";
    const method = await request(prescription, { text: "notes" }, "GET");
    assert.equal(method.statusCode, 405);

    const empty = await request(analyse, { text: "   " });
    assert.equal(empty.statusCode, 400);
    assert.match(empty.body.error, /analyse/);

    const invalid = await request(prescription, "{");
    assert.equal(invalid.statusCode, 400);
    assert.match(invalid.body.error, /Invalid JSON/);
  });

  test("maps a rejected Venice key and a timeout", async () => {
    process.env.VENICE_API_KEY = "test-key";
    mockVenice("", 401);

    const rejected = await request(analyse, { text: "notes" });
    assert.equal(rejected.statusCode, 502);
    assert.match(rejected.body.error, /VENICE_API_KEY/);

    global.fetch = async () => {
      const error = new Error("timed out");
      error.name = "TimeoutError";
      throw error;
    };

    const timedOut = await request(prescription, { text: "notes" });
    assert.equal(timedOut.statusCode, 504);
    assert.match(timedOut.body.error, /too long/);
  });
});
