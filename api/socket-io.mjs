// Vercel Function entry point for the Socket.IO server

import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { createChatServer } = require("../src/chat-server.js");

export default createChatServer();
