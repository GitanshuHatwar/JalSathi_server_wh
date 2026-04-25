const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

require("./services/gwraLookup").preloadGwra();
require("./services/twilioService").logTwilioMode();

const express = require("express");
const bodyParser = require("body-parser");

const whatsappRoutes = require("./routes/whatsapp");
const chatApiRoutes = require("./routes/chatApi");

const app = express();

app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.json());

app.use("/whatsapp", whatsappRoutes);
app.use("/api/chat", chatApiRoutes);

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
    console.log(`Server running on port ${port}`);
});
