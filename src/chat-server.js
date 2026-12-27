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

    // Store connected users: socketId -> { username, room, privateKey }
    const users = new Map();

    // Who sent each message, so only the sender can delete it for everyone
    const messageOwners = new Map();

    // حمودة and ياسو (YASSO) get a private room only the two of them can see.
    // Everyone else joins the public group chat.
    const PRIVATE_PAIR = [
        { key: "hamouda", displayName: "حمودة", names: ["حمودة", "حموده", "hamouda", "hamoda"] },
        { key: "yasso", displayName: "ياسو", names: ["ياسو", "yasso"] }
    ];

    const PRIVATE_ROOM = "private:hamouda-yasso";
    const PUBLIC_ROOM = "public";

// Validate the quoted message when replying
function validateReplyTo(quote) {

    if (!quote || typeof quote !== "object") return null;

    if (
        typeof quote.id !== "string" ||
        typeof quote.user !== "string" ||
        typeof quote.message !== "string"
    ) {
        return null;
    }

    return {
        id: quote.id.slice(0, 100),
        user: quote.user.trim().slice(0, 20),
        message: quote.message.trim().slice(0, 200)
    };

}

    // Normalize a name so Arabic spelling variants still match
    function normalizeName(name) {
        return name
            .trim()
            .toLowerCase()
            .replace(/[\u064B-\u0652\u0640]/g, "");
    }

    // Return { self, partner } when the username belongs to the private pair
    function getPrivatePair(username) {
        const normalized = normalizeName(username);

        const self = PRIVATE_PAIR.find((person) =>
            person.names.some((name) => normalizeName(name) === normalized)
        );

        if (!self) return null;

        const partner = PRIVATE_PAIR.find((person) => person.key !== self.key);

        return { self, partner };
    }

    // Send the online users of one room to that room only
    function broadcastOnlineUsers(room) {
        const onlineUsers = Array.from(users.values())
            .filter((user) => user.room === room)
            .map((user) => user.username);

        io.to(room).emit("onlineUsers", onlineUsers);
    }

    // Broadcast a system message to one room only
    function sendSystemMessage(room, text) {
        io.to(room).emit("systemMessage", {
            id: randomUUID(),
            text,
            timestamp: Date.now()
        });
    }

    // Tell each person in the private room whether their partner is online
    function sendPrivateStatus() {
        const onlineKeys = new Set(
            Array.from(users.values())
                .filter((user) => user.room === PRIVATE_ROOM)
                .map((user) => user.privateKey)
        );

        for (const [socketId, user] of users.entries()) {
            if (user.room !== PRIVATE_ROOM) continue;

            const partner = PRIVATE_PAIR.find((person) => person.key !== user.privateKey);

            io.to(socketId).emit("privateStatus", {
                partnerName: partner.displayName,
                partnerOnline: onlineKeys.has(partner.key)
            });
        }
    }

    // Socket.IO connection
    io.on("connection", (socket) => {
        console.log("Connected:", socket.id);

        // JOIN CHAT
        socket.on("joinChat", (payload, callback) => {

            // Payload is a plain username, or { username, password }
            const rawUsername = typeof payload === "string"
                ? payload
                : payload?.username;

            const password = typeof payload === "object" && payload
                ? payload.password
                : null;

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

            // حمودة / ياسو go to the private room, everyone else to public
            const privatePair = getPrivatePair(username);
            const room = privatePair ? PRIVATE_ROOM : PUBLIC_ROOM;

            // The private room needs the shared password, kept in the
            // PRIVATE_CHAT_PASSWORD environment variable, never in code
            if (privatePair && process.env.PRIVATE_CHAT_PASSWORD) {
                if (password !== process.env.PRIVATE_CHAT_PASSWORD) {
                    callback?.({
                        ok: false,
                        error: "Wrong password for the private chat ❤️"
                    });
                    return;
                }
            }

            // Prevent duplicate usernames inside the same room
            const duplicateUser = Array.from(users.entries()).some(
                ([socketId, existingUser]) =>
                    socketId !== socket.id &&
                    existingUser.room === room &&
                    existingUser.username.toLowerCase() === username.toLowerCase()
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
                    username: socket.data.username,
                    roomType: socket.data.room === PRIVATE_ROOM ? "private" : "public",
                    partnerName: privatePair?.partner.displayName || null
                });
                return;
            }

            // Store identity on the server and join the right room
            socket.data.username = username;
            socket.data.room = room;
            socket.join(room);

            users.set(socket.id, {
                username,
                room,
                privateKey: privatePair?.self.key || null
            });

            console.log(`${username} joined (${room})`);

            callback?.({
                ok: true,
                username,
                roomType: privatePair ? "private" : "public",
                partnerName: privatePair?.partner.displayName || null,
                // Private background lives only in a secret env var and is
                // handed over solely after a successful private join
                background: privatePair ? (process.env.PRIVATE_CHAT_BG || null) : null
            });

            sendSystemMessage(room, `${username} joined the chat`);

            broadcastOnlineUsers(room);

            if (privatePair) sendPrivateStatus();
        });

        // RECEIVE CHAT MESSAGE
        socket.on("chatMessage", (payload) => {

            const username = socket.data.username;

            // User must join first
            if (!username) return;

            // Payload is either a plain string or { message, replyTo }
            const rawMessage = typeof payload === "string"
                ? payload
                : payload?.message;

            // Validate message type
            if (typeof rawMessage !== "string") return;

            const message = rawMessage.trim();

            const replyTo = validateReplyTo(payload?.replyTo);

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

            const messageId = randomUUID();

            messageOwners.set(messageId, { username, room: socket.data.room });

            // Server controls sender identity, message stays in the room
            io.to(socket.data.room).emit("chatMessage", {
                id: messageId,
                senderId: socket.id,
                user: username,
                message,
                replyTo,
                timestamp: now
            });
        });

        // VOICE MESSAGE
        socket.on("voiceMessage", (payload) => {

            const username = socket.data.username;

            if (!username) return;
            if (!payload || typeof payload !== "object") return;

            const { audio, duration } = payload;

            // Audio arrives as a base64 data URL, capped around 2 MB
            if (typeof audio !== "string") return;
            if (!audio.startsWith("data:audio/")) return;
            if (audio.length > 3_000_000) return;

            const safeDuration = typeof duration === "number" && duration > 0
                ? Math.min(Math.round(duration), 180)
                : 0;

            const now = Date.now();

            // Rate limiting: 5 messages per 5 seconds, same as text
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

            const messageId = randomUUID();

            messageOwners.set(messageId, { username, room: socket.data.room });

            io.to(socket.data.room).emit("voiceMessage", {
                id: messageId,
                senderId: socket.id,
                user: username,
                audio,
                duration: safeDuration,
                replyTo: validateReplyTo(payload.replyTo),
                timestamp: now
            });
        });

        // DELETE MESSAGE (for everyone, WhatsApp style)
        socket.on("deleteMessage", (data) => {

            const username = socket.data.username;

            if (!username) return;
            if (!data || typeof data.messageId !== "string") return;

            const owner = messageOwners.get(data.messageId);

            // Known messages: only their sender may delete them.
            // Unknown ids are restored history from before a server restart;
            // their ids are unguessable, so the room broadcast is still safe.
            if (owner && (owner.username !== username || owner.room !== socket.data.room)) return;

            messageOwners.delete(data.messageId);

            io.to(socket.data.room).emit("messageDeleted", {
                messageId: data.messageId
            });
        });

        // SEEN RECEIPTS
        socket.on("messageSeen", (data) => {

            if (!socket.data.username) return;
            if (!data || typeof data.messageId !== "string") return;
            if (typeof data.senderId !== "string") return;

            // Only relay receipts inside the same room
            const sender = users.get(data.senderId);

            if (!sender || sender.room !== socket.data.room) return;

            io.to(data.senderId).emit("messageSeen", {
                messageId: data.messageId,
                seenBy: socket.data.username
            });
        });

        // TYPING INDICATOR
        socket.on("typing", (isTyping) => {

            const username = socket.data.username;

            if (!username) return;

            socket.to(socket.data.room).emit("typing", {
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
                socket.to(socket.data.room).emit("typing", {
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

