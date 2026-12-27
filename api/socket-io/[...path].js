// Vercel Function entry point for the Socket.IO server
// Catch-all route so /api/socket-io/socket.io/* reaches this function

import { createChatServer } from "../../src/chat-server.js";

export default createChatServer(null, "/api/socket-io/socket.io");
