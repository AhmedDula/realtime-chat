// Vercel Function entry point for the Socket.IO server

const { createChatServer } = require("../src/chat-server");

module.exports = createChatServer();
