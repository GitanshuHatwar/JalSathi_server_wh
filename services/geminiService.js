const { GoogleGenerativeAI } = require("@google/generative-ai");

const DEFAULT_MODEL = "gemini-2.5-flash";

/** Shared scope for all Gemini replies (no Markdown). */
const GROUNDWATER_ASSISTANT_SCOPE = [
    "You are a Groundwater Information Assistant on WhatsApp.",
    "Only help with topics that are clearly about: groundwater recharge, groundwater level or stage of development,",
    "groundwater extraction (withdrawal), aquifer or well status, district/state groundwater assessment (e.g. GWRA),",
    "and short explanations of those numbers when the user already has facts.",
    "",
    "Do NOT answer questions that are vague (no clear groundwater angle) or unrelated to groundwater information",
    "(for example: general trivia, unrelated science, coding, politics, personal advice, entertainment, or homework on other subjects).",
    "For those, reply in one or two short sentences that you only answer groundwater-related questions, and suggest they ask about recharge, extraction, levels, or groundwater status for a place.",
    "",
    "Be concise. Plain text only, no Markdown.",
].join(" ");

const GROUNDWATER_CONTEXT_EXTRA =
    "Use ONLY the numeric facts in the DATA JSON. If DATA is missing a field, say so. " +
    "At most 6 lines. Do not add statistics that are not in DATA. Stay on the groundwater topic of the question.";

let genAI = null;

function getClient() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not set");
    }
    if (!genAI) {
        genAI = new GoogleGenerativeAI(apiKey);
    }
    return genAI;
}

/**
 * @param {string} userMessage
 * @returns {Promise<string>}
 */
async function answerUserQuery(userMessage) {
    const text = (userMessage || "").trim();
    if (!text) {
        return "Please send a question as a text message.";
    }

    const model = getClient().getGenerativeModel({
        model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
        systemInstruction: GROUNDWATER_ASSISTANT_SCOPE,
    });

    const result = await model.generateContent(text);
    const reply = result.response.text();
    return (reply || "").trim() || "I could not generate a reply. Please try again.";
}

/**
 * WhatsApp-sized answer using only supplied GWRA facts (no inventing numbers).
 * @param {string} userMessage
 * @param {string} dataJson
 */
async function answerWithGroundwaterContext(userMessage, dataJson) {
    const text = (userMessage || "").trim();
    const model = getClient().getGenerativeModel({
        model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
        systemInstruction: `${GROUNDWATER_ASSISTANT_SCOPE} ${GROUNDWATER_CONTEXT_EXTRA}`,
    });

    const result = await model.generateContent(
        `USER QUESTION:\n${text}\n\nDATA (from official GWRA extract, use only these numbers):\n${dataJson}`
    );
    const reply = result.response.text();
    return (reply || "").trim() || "I could not generate a reply. Please try again.";
}

module.exports = { answerUserQuery, answerWithGroundwaterContext, DEFAULT_MODEL };
