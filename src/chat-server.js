// Shared Socket.IO chat server, used locally and on Vercel

import http from "http";
import { Server } from "socket.io";
import { randomUUID } from "crypto";

// Create the HTTP server with all chat events attached
export function createChatServer(requestHandler, socketPath) {

    const server = http.createServer(requestHandler);

    // Initialize Socket.IO (WebSocket only, so it also runs on Vercel)
    const io = new Server(server, {
        // On Vercel the /api/socket-io prefix is stripped before the
        // function runs, so the default /socket.io path applies there.
        ...(socketPath ? { path: socketPath } : {}),
        transports: ["websocket"]
    });

    // Store connected users
    const users = new Map();

    // Send current online users to everyone
    function broadcastOnlineUsers() {
        const onlineUsers = Array.from(users.values());

        io.emit("onlineUsers", onlineUsers);
    }

    // Broadcast a system message
    function sendSystemMessage(text) {
        io.emit("systemMessage", {
            id: randomUUID(),
            text,
            timestamp: Date.now()
        });
    }

    // Socket.IO connection
    io.on("connection", (socket) => {
        console.log("Connected:", socket.id);

        // JOIN CHAT
        socket.on("joinChat", (rawUsername, callback) => {

            if (typeof rawUsername !== "string") {
                callback?.({
                    ok: false,
                    error: "Invalid username"
                });
                return;
            }

            const username = rawUsername
                .trim()
                .replace(/\s+/g, " ")
                .slice(0, 20);

            if (!username) {
                callback?.({
                    ok: false,
                    error: "Username cannot be empty"
                });
                return;
            }

            // Prevent duplicate usernames
            const duplicateUser = Array.from(users.entries()).some(
                ([socketId, existingUsername]) =>
                    socketId !== socket.id &&
                    existingUsername.toLowerCase() === username.toLowerCase()
            );

            if (duplicateUser) {
                callback?.({
                    ok: false,
                    error: "This username is already in use"
                });
                return;
            }

            // Avoid duplicate join events on the same connection
            if (socket.data.username) {
                callback?.({
                    ok: true,
                    username: socket.data.username
                });
                return;
            }

            // Store identity on the server
            socket.data.username = username;
            users.set(socket.id, username);

            console.log(`${username} joined`);

            callback?.({
                ok: true,
                username
            });

            sendSystemMessage(`${username} joined the chat`);

            broadcastOnlineUsers();
        });

        // RECEIVE CHAT MESSAGE
        socket.on("chatMessage", (rawMessage) => {

            const username = socket.data.username;

            // User must join first
            if (!username) return;

            // Validate message type
            if (typeof rawMessage !== "string") return;

            const message = rawMessage.trim();

            // Reject empty messages
            if (!message) return;

            // Maximum message length
            if (message.length > 500) {
                socket.emit("errorMessage", "Message is too long");
                return;
            }

            // Rate limiting: 5 messages per 5 seconds
            const now = Date.now();

            const timestamps = socket.data.messageTimestamps || [];

            const recentMessages = timestamps.filter(
                (timestamp) => now - timestamp < 5000
            );

            if (recentMessages.length >= 5) {
                socket.data.messageTimestamps = recentMessages;

                socket.emit(
                    "errorMessage",
                    "You are sending messages too quickly. Please wait."
                );

                return;
            }

            recentMessages.push(now);

            socket.data.messageTimestamps = recentMessages;

            // Server controls sender identity
            io.emit("chatMessage", {
                id: randomUUID(),
                senderId: socket.id,
                user: username,
                message,
                timestamp: now
            });
        });

        // TYPING INDICATOR
        socket.on("typing", (isTyping) => {

            const username = socket.data.username;

            if (!username) return;

            socket.broadcast.emit("typing", {
                socketId: socket.id,
                username,
                isTyping: Boolean(isTyping)
            });
        });

        // DISCONNECT
        socket.on("disconnect", () => {

            const username = socket.data.username;

            if (username) {
                users.delete(socket.id);

                // Stop typing indicator for this user
                socket.broadcast.emit("typing", {
                    socketId: socket.id,
                    username,
                    isTyping: false
                });

                console.log(`${username} left`);

                sendSystemMessage(`${username} left the chat`);

                broadcastOnlineUsers();
            }

            console.log("Disconnected:", socket.id);
        });
    });

    return server;
}

