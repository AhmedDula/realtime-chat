// Local entry point: serves the frontend and the chat server

import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createChatServer } from "./src/chat-server.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Initialize Express
const app = express();

// Serve frontend files
app.use(express.static(path.join(__dirname, "public")));

// Create HTTP Server with Socket.IO attached
const server = createChatServer(app, "/api/socket-io/socket.io");

// Start Server
const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
