
const socket = io({
    autoConnect: false
});

// DOM ELEMENTS

const joinScreen = document.getElementById("join-screen");
const chatScreen = document.getElementById("chat-screen");

const joinForm = document.getElementById("join-form");
const usernameInput = document.getElementById("username-input");
const joinError = document.getElementById("join-error");

const currentUsername = document.getElementById("current-username");
const leaveBtn = document.getElementById("leave-btn");

const connectionStatus = document.getElementById("connection-status");

const messages = document.getElementById("messages");

const chatForm = document.getElementById("chat-form");
const messageInput = document.getElementById("message-input");
const messageError = document.getElementById("message-error");

const onlineUsers = document.getElementById("online-users");
const onlineCount = document.getElementById("online-count");

const typingIndicator = document.getElementById("typing-indicator");


// CURRENT USER STATE

let username = sessionStorage.getItem("username");

let hasJoined = false;

let typingTimeout = null;
let isTyping = false;

const typingUsers = new Map();

const MAX_MESSAGES = 100;


// SCREEN MANAGEMENT

function showJoinScreen() {
    joinScreen.classList.remove("hidden");
    chatScreen.classList.add("hidden");
}

function showChatScreen() {
    joinScreen.classList.add("hidden");
    chatScreen.classList.remove("hidden");
}


// CONNECTION STATUS

function updateConnectionStatus(status) {

    connectionStatus.textContent = status;

}


// JOIN CHAT

function joinChat(name) {

    const cleanName = name.trim().replace(/\s+/g, " ");

    if (!cleanName) return;

    if (cleanName.length > 20) {
        joinError.textContent = "Username must be 20 characters or less";
        return;
    }

    username = cleanName;

    sessionStorage.setItem("username", username);

    currentUsername.textContent = username;

    joinError.textContent = "";

    showChatScreen();

    if (socket.connected) {
        requestJoin();
    } else {
        updateConnectionStatus("Connecting...");
        socket.connect();
    }
}


// REQUEST JOIN FROM SERVER

function requestJoin() {

    if (!username) return;

    socket.emit("joinChat", username, (response) => {

        if (!response || !response.ok) {

            const error = response?.error || "Unable to join chat";

            sessionStorage.removeItem("username");

            username = null;
            hasJoined = false;

            showJoinScreen();

            joinError.textContent = error;

            socket.disconnect();

            return;
        }

        hasJoined = true;

        currentUsername.textContent = response.username;

        messageInput.focus();

    });

}


// AUTO JOIN FROM SESSION STORAGE

if (username) {

    usernameInput.value = username;

    joinChat(username);

}


// JOIN FORM

joinForm.addEventListener("submit", (event) => {

    event.preventDefault();

    joinChat(usernameInput.value);

});


// LEAVE CHAT

leaveBtn.addEventListener("click", () => {

    sessionStorage.removeItem("username");

    username = null;
    hasJoined = false;

    stopTyping();

    socket.disconnect();

    typingUsers.clear();

    typingIndicator.textContent = "";

    showJoinScreen();

    usernameInput.value = "";

    joinError.textContent = "";

    messageInput.value = "";

    updateConnectionStatus("Disconnected");

});


// SOCKET CONNECTION EVENTS

socket.on("connect", () => {

    updateConnectionStatus("Connected");

    // Join again after a reconnect
    if (username) {
        requestJoin();
    }

});


socket.on("disconnect", () => {

    hasJoined = false;

    typingUsers.clear();

    typingIndicator.textContent = "";

    if (username) {
        updateConnectionStatus("Connection lost. Reconnecting...");
    } else {
        updateConnectionStatus("Disconnected");
    }

});


socket.on("connect_error", () => {

    updateConnectionStatus("Connection error");

});


// ONLINE USERS

socket.on("onlineUsers", (users) => {

    onlineUsers.replaceChildren();

    onlineCount.textContent = users.length;

    users.forEach((user) => {

        const li = document.createElement("li");

        li.textContent = user;

        onlineUsers.appendChild(li);

    });

});


// SYSTEM MESSAGES

function appendSystemMessage(text, timestamp) {

    const element = document.createElement("p");

    element.className = "system-message";

    const time = new Date(timestamp).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });

    element.textContent = `${text} • ${time}`;

    messages.appendChild(element);

    limitMessages();

    scrollToBottom();

}


socket.on("systemMessage", ({ text, timestamp }) => {

    appendSystemMessage(text, timestamp);

});


// MESSAGE RENDERING

function limitMessages() {

    while (messages.children.length > MAX_MESSAGES) {
        messages.removeChild(messages.firstElementChild);
    }

}


function scrollToBottom() {

    messages.scrollTop = messages.scrollHeight;

}


function appendChatMessage(data) {

    const messageElement = document.createElement("div");

    messageElement.className = "message";

    if (data.senderId === socket.id) {
        messageElement.classList.add("own");
    }

    const header = document.createElement("div");

    header.className = "message-header";

    const userElement = document.createElement("span");

    userElement.className = "message-user";

    userElement.textContent = data.user + "  ";

    const timeElement = document.createElement("span");

    timeElement.className = "message-time";

    timeElement.textContent = new Date(data.timestamp).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });

    const textElement = document.createElement("p");

    textElement.className = "message-text";

    textElement.textContent = data.message;

    header.appendChild(userElement);
    header.appendChild(timeElement);


    messageElement.appendChild(header);

    messageElement.appendChild(textElement);

    messages.appendChild(messageElement);

    limitMessages();

    scrollToBottom();

}


// RECEIVE CHAT MESSAGE

socket.on("chatMessage", (data) => {

    appendChatMessage(data);

});


// SEND CHAT MESSAGE

chatForm.addEventListener("submit", (event) => {

    event.preventDefault();

    const message = messageInput.value.trim();

    if (!message) return;

    if (!socket.connected || !hasJoined) {

        messageError.textContent = "You are not connected to the chat";

        return;
    }

    socket.emit("chatMessage", message);

    messageInput.value = "";

    messageError.textContent = "";

    stopTyping();

    messageInput.focus();

});


// SERVER ERROR MESSAGES

socket.on("errorMessage", (error) => {

    messageError.textContent = error;

});


// TYPING INDICATOR

function renderTypingIndicator() {

    const names = Array.from(typingUsers.values());

    if (names.length === 0) {

        typingIndicator.textContent = "";

    } else if (names.length === 1) {

        typingIndicator.textContent = `${names[0]} is typing...`;

    } else {

        typingIndicator.textContent = `${names.length} people are typing...`;

    }

}


socket.on("typing", ({ socketId, username: typingUsername, isTyping: typing }) => {

    if (typing) {

        typingUsers.set(socketId, typingUsername);

    } else {

        typingUsers.delete(socketId);

    }

    renderTypingIndicator();

});


function stopTyping() {

    if (!isTyping) return;

    isTyping = false;

    clearTimeout(typingTimeout);

    if (socket.connected && hasJoined) {
        socket.emit("typing", false);
    }

}


messageInput.addEventListener("input", () => {

    if (!socket.connected || !hasJoined) return;

    if (!isTyping) {

        isTyping = true;

        socket.emit("typing", true);

    }

    clearTimeout(typingTimeout);

    typingTimeout = setTimeout(() => {

        stopTyping();

    }, 1000);

});


messageInput.addEventListener("blur", () => {

    stopTyping();

});
