# GWRA WhatsApp Chatbot

A Node.js chatbot that answers groundwater-related queries via WhatsApp (Twilio) and a REST API. It performs fast in-memory lookups against a GWRA (Groundwater Resource Assessment) dataset, falling back to Google Gemini for general questions or narrative explanations.

---

## Features

- **WhatsApp integration** via Twilio Messaging API
- **REST API** endpoint for direct JSON-based testing
- **GWRA dataset lookup** — instant answers for district/state-level groundwater metrics (recharge, extraction, stage, status)
- **Multi-place comparison** — handles queries like "compare Nagpur and Pune"
- **Ambiguity resolution** — detects when the same district name exists in multiple states
- **Gemini fallback** — routes narrative/reasoning questions (`why`, `explain`, `trend`, etc.) to Gemini with only the matched facts as context
- **General chat** — non-groundwater queries answered by Gemini directly

---

## Project Structure

```
.
├── server.js                  # Express app entry point
├── routes/
│   ├── whatsapp.js            # Twilio webhook handler
│   └── chatApi.js             # JSON REST endpoint
├── services/
│   ├── replyService.js        # Orchestrates lookup + Gemini routing
│   ├── gwraLookup.js          # GWRA dataset parsing and query matching
│   └── geminiService.js       # Google Gemini API client
└── GWRA_MapData.json          # Groundwater dataset (not included in repo)
```

---

## Prerequisites

- Node.js 18+
- A [Twilio](https://www.twilio.com/) account with a WhatsApp sandbox or number
- A [Google Gemini](https://aistudio.google.com/) API key
- The `GWRA_MapData.json` data file (must have top-level `states` and `districts` keys)

---

## Setup

1. **Clone the repository**

   ```bash
   git clone <repo-url>
   cd <repo-folder>
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Configure environment variables**

   Create a `.env` file in the project root:

   ```env
   GEMINI_API_KEY=your_gemini_api_key
   GEMINI_MODEL=gemini-2.5-flash          # optional, this is the default
   GWRA_DATA_PATH=/path/to/GWRA_MapData.json  # optional, defaults to ../../GWRA_MapData.json
   ```

4. **Add the GWRA dataset**

   Place `GWRA_MapData.json` at the path specified by `GWRA_DATA_PATH` (or the default location). The file must follow this structure:

   ```json
   {
     "states": {
       "Maharashtra": { "recharge": 123, "extraction": 100, "stage": 81, "status": "Semi-Critical", ... }
     },
     "districts": {
       "nagpur_mh": { "name": "Nagpur", "state": "Maharashtra", "recharge": 45, "extraction": 38, "stage": 84, ... }
     }
   }
   ```

5. **Start the server**

   ```bash
   node server.js
   ```

   The server starts on port `3000`.

---

## API Usage

### REST endpoint (for testing)

```
POST /api/chat
Content-Type: application/json

{ "query": "What is the groundwater stage of Nagpur?" }
```

**Response:**

```json
{ "answer": "Nagpur, Maharashtra\nR 45 | Ext 38 | Stage 84%\nStatus: Semi-Critical\nUnits in map: 12" }
```

### WhatsApp webhook

Configure your Twilio WhatsApp number to send incoming messages to:

```
POST https://your-domain.com/whatsapp
```

Twilio will send `Body` as the user's message; the bot replies with TwiML.

---

## Query Examples

| Query | Behaviour |
|---|---|
| `hi` / `hello` | Greeting reply with usage hint |
| `groundwater recharge of Nagpur` | District lookup |
| `compare Nagpur and Pune extraction` | Side-by-side comparison |
| `why is Maharashtra over-exploited?` | Gemini with matched state facts |
| `What is photosynthesis?` | General Gemini answer |

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | Yes | — | Google Gemini API key |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model name |
| `GWRA_DATA_PATH` | No | `../../GWRA_MapData.json` | Absolute or relative path to the dataset |

---

## License

MIT
