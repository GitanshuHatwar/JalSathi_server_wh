const { lookupGwra, formatGwraResult, wantsNarrative, hitToDataPayload } = require("./gwraLookup");
const { answerUserQuery, answerWithGroundwaterContext } = require("./geminiService");

/**
 * GWRA in-memory lookup first. Narrative questions get Gemini with only matched facts.
 * Otherwise Gemini for off-dataset chat.
 * @param {string} userMessage
 * @returns {Promise<string>}
 */
async function getChatReply(userMessage) {
    const text = (userMessage || "").trim();
    if (!text) {
        return "Please send a question as a text message.";
    }

    const hit = lookupGwra(text);
    if (hit) {
        if (wantsNarrative(text)) {
            try {
                const payload = JSON.stringify(hitToDataPayload(hit), null, 0);
                return await answerWithGroundwaterContext(text, payload);
            } catch (err) {
                console.error("Gemini context reply failed, using template:", err.message);
                return formatGwraResult(hit);
            }
        }
        return formatGwraResult(hit);
    }

    return answerUserQuery(text);
}

module.exports = { getChatReply };
