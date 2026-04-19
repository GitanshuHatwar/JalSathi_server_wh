const express = require("express");
const { getChatReply } = require("../services/replyService");

const router = express.Router();

/** JSON body testing route (same logic as WhatsApp, without Twilio). */
router.post("/", async (req, res) => {
    const query = String(req.body.query ?? req.body.message ?? "").trim();

    if (!query) {
        return res.status(400).json({ error: "Send JSON: { \"query\": \"your question\" }" });
    }

    try {
        const answer = await getChatReply(query);
        res.json({ answer });
    } catch (err) {
        console.error("Chat API error:", err);
        res.status(500).json({ error: "Failed to get an answer from the model." });
    }
});

module.exports = router;
