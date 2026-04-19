const express = require("express");
const twilio = require("twilio");
const { getChatReply } = require("../services/replyService");

const router = express.Router();

/** Twilio/WhatsApp single-message limit is large; cap to avoid oversized payloads. */
const MAX_REPLY_LENGTH = 4000;

const GREETINGS = new Set(["hi", "hello", "hey", "hii", "namaste", "namaskar"]);

function quickGreetingReply(message) {
    const normalized = message.trim().toLowerCase();
    return normalized.length > 0 && GREETINGS.has(normalized);
}

router.post("/", async (req, res) => {
    const incomingMsg = (req.body.Body || "").trim();
    const twiml = new twilio.twiml.MessagingResponse();

    try {
        if (!incomingMsg) {
            twiml.message("Please send your question as a text message.");
        } else if (quickGreetingReply(incomingMsg)) {
            twiml.message(
                "Hello! Ask me anything — for example: “What is the groundwater recharge of Nagpur?”"
            );
        } else {
            const reply = await getChatReply(incomingMsg);
            twiml.message(reply.slice(0, MAX_REPLY_LENGTH));
        }
    } catch (err) {
        console.error("WhatsApp webhook error:", err);
        twiml.message(
            "Sorry, I could not process that right now. Please try again in a moment."
        );
    }

    res.type("text/xml").status(200).send(twiml.toString());
});

module.exports = router;
