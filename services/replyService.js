const {
    lookupGwra,
    formatGwraResult,
    wantsNarrative,
    hitToDataPayload,
    isGwraDatasetAvailable,
} = require("./gwraLookup");
const { answerUserQuery, answerWithGroundwaterContext } = require("./geminiService");

/** User expects GWRA-style facts; avoid Gemini guessing when the dataset is missing on the host. */
function looksLikeGroundwaterFactQuery(text) {
    return /\b(ground\s*water|groundwater|gwra|recharge|extraction|water\s*level|aquifer|bore\s*well|stage\s+of\s+gw)\b/i.test(
        text
    );
}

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

    if (!isGwraDatasetAvailable() && looksLikeGroundwaterFactQuery(text)) {
        return (
            "Groundwater figures are not available on this server because GWRA_MapData.json was not found at deploy time. " +
            "Commit that file in the repo (project root or Server/data/) or set the GWRA_DATA_PATH environment variable on Render to its absolute path, then redeploy."
        );
    }

    return answerUserQuery(text);
}

module.exports = { getChatReply };
