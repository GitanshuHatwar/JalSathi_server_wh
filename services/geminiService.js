const { GoogleGenerativeAI } = require("@google/generative-ai");

const DEFAULT_MODEL = "gemini-2.5-flash";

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
        systemInstruction:
            "You are a helpful assistant for a WhatsApp chatbot. Answer clearly and concisely. " +
            "Use plain text only (no Markdown). If you are unsure, say so briefly.",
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
        systemInstruction:
            "You answer for a WhatsApp chatbot. Use ONLY the numeric facts in the DATA JSON. " +
            "If DATA is missing a field, say so. Short reply: at most 6 lines, plain text, no Markdown, no bullet markdown. " +
            "Do not add statistics that are not in DATA.",
    });

    const result = await model.generateContent(
        `USER QUESTION:\n${text}\n\nDATA (from official GWRA extract, use only these numbers):\n${dataJson}`
    );
    const reply = result.response.text();
    return (reply || "").trim() || "I could not generate a reply. Please try again.";
}

module.exports = { answerUserQuery, answerWithGroundwaterContext, DEFAULT_MODEL };
