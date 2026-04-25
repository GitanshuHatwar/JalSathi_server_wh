const twilio = require("twilio");

/**
 * Inbound WhatsApp (user → your webhook → you return TwiML): Twilio does NOT require
 * Account SID / Auth Token in your app — your HTTP response carries the reply.
 *
 * Outbound WhatsApp (your server → Twilio REST API → user): set:
 *   TWILIO_ACCOUNT_SID
 *   TWILIO_AUTH_TOKEN
 *   TWILIO_WHATSAPP_FROM=whatsapp:+14155238886   (sandbox or approved sender)
 *
 * @returns {import("twilio").Twilio | null}
 */
function getTwilioClient() {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !token) {
        return null;
    }
    return twilio(sid, token);
}

/**
 * Send a WhatsApp message via Twilio REST API (proactive / outbound only).
 * @param {{ to: string, body: string }} opts — `to` like `whatsapp:+9198xxxx` or E.164 with whatsapp: prefix per Twilio docs
 * @returns {Promise<import("twilio/lib/rest/api/v2010/account/message").MessageInstance | null>}
 */
async function sendWhatsAppMessage(opts) {
    const client = getTwilioClient();
    const from = process.env.TWILIO_WHATSAPP_FROM;
    if (!client || !from) {
        console.warn(
            "[Twilio] Outbound send skipped: set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM"
        );
        return null;
    }
    const to = opts.to.startsWith("whatsapp:") ? opts.to : `whatsapp:${opts.to}`;
    return client.messages.create({
        from,
        to,
        body: opts.body,
    });
}

function logTwilioMode() {
    if (getTwilioClient() && process.env.TWILIO_WHATSAPP_FROM) {
        console.log("[Twilio] REST client ready (outbound WhatsApp enabled).");
    } else {
        console.log(
            "[Twilio] Webhook replies use TwiML only — no API credentials required for inbound. " +
                "Set TWILIO_* env vars only if you need outbound sends."
        );
    }
}

module.exports = {
    getTwilioClient,
    sendWhatsAppMessage,
    logTwilioMode,
};
