const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const bodyParser = require("body-parser");

const whatsappRoutes = require("./routes/whatsapp");
const chatApiRoutes = require("./routes/chatApi");

const app = express();

app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.json());

app.use("/whatsapp", whatsappRoutes);
app.use("/api/chat", chatApiRoutes);

app.listen(3000, () => {
    console.log("Server running on port 3000");
});
