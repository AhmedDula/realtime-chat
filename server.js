// Local entry point: serves the frontend and the chat server

const express = require("express");
const path = require("path");
const { createChatServer } = require("./src/chat-server");

// Initialize Express
const app = express();

// Serve frontend files
app.use(express.static(path.join(__dirname, "public")));

// Create HTTP Server with Socket.IO attached
const server = createChatServer(app);

// Start Server
const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
