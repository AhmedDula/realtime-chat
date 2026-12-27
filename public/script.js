
const socket = io({
    autoConnect: false,
    path: "/api/socket-io/socket.io",
    transports: ["websocket"]
});

// DOM ELEMENTS

const joinScreen = document.getElementById("join-screen");
const chatScreen = document.getElementById("chat-screen");

const joinForm = document.getElementById("join-form");
const usernameInput = document.getElementById("username-input");
const joinError = document.getElementById("join-error");
const passwordWrap = document.getElementById("password-wrap");
const passwordInput = document.getElementById("password-input");
const passwordToggle = document.getElementById("password-toggle");
const eyeOpen = document.getElementById("eye-open");
const eyeClosed = document.getElementById("eye-closed");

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
const chatTitle = document.getElementById("chat-title");
const roomBanner = document.getElementById("room-banner");
const replyPreview = document.getElementById("reply-preview");
const replyUser = document.getElementById("reply-user");
const replyText = document.getElementById("reply-text");
const replyCancel = document.getElementById("reply-cancel");
const micButton = document.getElementById("mic-button");
const sendButton = document.getElementById("send-button");
const recordingBar = document.getElementById("recording-bar");
const recordCancel = document.getElementById("record-cancel");
const recordSend = document.getElementById("record-send");
const recordTimer = document.getElementById("record-timer");


// CURRENT USER STATE

let username = sessionStorage.getItem("username");

let hasJoined = false;

let typingTimeout = null;
let isTyping = false;

const typingUsers = new Map();

const MAX_MESSAGES = 100;

// Message currently being replied to, or null
let replyingTo = null;

// "private" for حمودة/ياسو, "public" for everyone else
let currentRoomType = "public";

const PRIVATE_HISTORY_KEY = "mini-chat-private-history";
const MAX_STORED_MESSAGES = 200;


// SCREEN MANAGEMENT

function showJoinScreen() {
    joinScreen.classList.remove("hidden");
    joinScreen.classList.add("flex");
    chatScreen.classList.add("hidden");
    chatScreen.classList.remove("flex");
}

function showChatScreen() {
    joinScreen.classList.add("hidden");
    joinScreen.classList.remove("flex");
    chatScreen.classList.remove("hidden");
    chatScreen.classList.add("flex");
}


// CONNECTION STATUS

function updateConnectionStatus(status) {

    connectionStatus.textContent = status;

    const base = "hidden rounded-full px-3 py-1 text-[11px] font-bold sm:inline-block ";

    connectionStatus.className = base + (status === "Connected"
        ? "bg-wa-green/25 text-wa-teal-dark"
        : "bg-black/5 text-wa-muted");

}


// JOIN CHAT

// Names that enter the private room and need the shared password
const PRIVATE_NAMES = ["حمودة", "حموده", "hamouda", "hamoda", "ياسو", "yasso"];

function isPrivateName(name) {

    return PRIVATE_NAMES.includes(name.trim().toLowerCase());

}

// Eye button shows or hides what was typed in the password field
passwordToggle.addEventListener("click", () => {

    const showing = passwordInput.type === "text";

    passwordInput.type = showing ? "password" : "text";

    eyeOpen.classList.toggle("hidden", !showing);
    eyeClosed.classList.toggle("hidden", showing);

    passwordToggle.setAttribute("aria-label", showing ? "Show password" : "Hide password");

    passwordInput.focus();

});

// Reveal the password field as soon as a private name is typed
usernameInput.addEventListener("input", () => {

    passwordWrap.classList.toggle("hidden", !isPrivateName(usernameInput.value));

});

let joinPassword = sessionStorage.getItem("privatePassword") || "";

function joinChat(name, password = "") {

    const cleanName = name.trim().replace(/\s+/g, " ");

    if (!cleanName) return;

    if (cleanName.length > 20) {
        joinError.textContent = "Username must be 20 characters or less";
        return;
    }

    username = cleanName;

    joinPassword = password;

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

    socket.emit("joinChat", { username, password: joinPassword }, (response) => {

        if (!response || !response.ok) {

            const error = response?.error || "Unable to join chat";

            sessionStorage.removeItem("username");
            sessionStorage.removeItem("privatePassword");

            username = null;
            hasJoined = false;

            showJoinScreen();

            joinError.textContent = error;

            socket.disconnect();

            return;
        }

        hasJoined = true;

        // Start from a clean slate so leaving and rejoining (or a reconnect)
        // never stacks the saved history and welcome card on top of themselves
        messages.innerHTML = "";

        // Remember the password for this tab session only
        if (response.roomType === "private" && joinPassword) {
            sessionStorage.setItem("privatePassword", joinPassword);
        }

        currentUsername.textContent = response.username;

        // Private room: title is the partner, banner shows if they are here
        currentRoomType = response.roomType;

        if (response.roomType === "private") {
            enableLoveTheme();
            applyPrivateBackground(response.background);
            restorePrivateHistory();

            if (["ياسو", "yasso"].includes(username.trim().toLowerCase())) {
                showLoveWelcome();
            }
            chatTitle.textContent = response.partnerName;
            roomBanner.textContent = `Waiting for ${response.partnerName} to join...`;
            roomBanner.classList.remove("hidden");
        } else {
            chatTitle.textContent = "Mini Chat";
            roomBanner.classList.add("hidden");
        }

        messageInput.focus();

    });

}


// AUTO JOIN FROM SESSION STORAGE

if (username) {

    usernameInput.value = username;

    passwordWrap.classList.toggle("hidden", !isPrivateName(username));

    joinChat(username, joinPassword);

}


// JOIN FORM

joinForm.addEventListener("submit", (event) => {

    event.preventDefault();

    joinChat(usernameInput.value, passwordInput.value);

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

    resizeMessageInput();
    updateSendButtonState();

    updateConnectionStatus("Disconnected");

    messages.innerHTML = "";
    clearPrivateBackground();

    currentRoomType = "public";
    disableLoveTheme();
    chatTitle.textContent = "Mini Chat";
    roomBanner.classList.add("hidden");
    cancelReply();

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


// PRIVATE ROOM STATUS

socket.on("privateStatus", ({ partnerName, partnerOnline }) => {

    roomBanner.textContent = partnerOnline
        ? `${partnerName} is online`
        : `Waiting for ${partnerName} to join...`;

    roomBanner.classList.remove("hidden");

});


// ONLINE USERS

socket.on("onlineUsers", (users) => {

    onlineUsers.replaceChildren();

    onlineCount.textContent = users.length;

    users.forEach((user) => {

        const li = document.createElement("li");

        li.className = "flex shrink-0 items-center gap-2.5 rounded-full bg-wa-panel py-1.5 pl-1.5 pr-3.5 transition hover:bg-black/5 md:shrink md:rounded-none md:bg-transparent md:px-4 md:py-2.5";

        const avatar = document.createElement("span");

        avatar.className = "relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-wa-teal/15 text-sm font-extrabold uppercase text-wa-teal md:h-11 md:w-11";

        avatar.textContent = user.charAt(0);

        const dot = document.createElement("span");

        dot.className = "absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-wa-green";

        avatar.appendChild(dot);

        const name = document.createElement("span");

        name.className = "whitespace-nowrap text-sm font-semibold text-wa-ink md:truncate";

        name.textContent = user;

        li.appendChild(avatar);
        li.appendChild(name);

        onlineUsers.appendChild(li);

    });

});


// SYSTEM MESSAGES

function appendSystemMessage(text, timestamp) {

    const element = document.createElement("p");

    element.className = "message-in mx-auto my-2 w-fit max-w-[85%] rounded-lg bg-[#fdf3c6] px-3 py-1.5 text-center text-[12px] font-medium text-wa-muted shadow-sm";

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


// REPLY TO A MESSAGE

function startReply(data) {

    replyingTo = {
        id: data.id,
        user: data.user,
        message: data.message
    };

    replyUser.textContent = data.user;
    replyText.textContent = data.message;

    replyPreview.classList.remove("hidden");
    replyPreview.classList.add("flex");

    messageInput.focus();

}

function cancelReply() {

    replyingTo = null;

    replyPreview.classList.add("hidden");
    replyPreview.classList.remove("flex");

}

replyCancel.addEventListener("click", cancelReply);

// Scroll to the original message and flash it
function scrollToMessage(messageId) {

    const target = document.getElementById(`msg-${messageId}`);

    if (!target) return;

    target.scrollIntoView({ behavior: "smooth", block: "center" });

    target.classList.add("ring-4", "ring-wa-teal/40");

    setTimeout(() => {
        target.classList.remove("ring-4", "ring-wa-teal/40");
    }, 1200);

}



// LOVE THEME (private chat only)

// Their photo as the private chat background, under a soft pink veil so
// messages stay readable. It arrives from the server only after the
// password join succeeds, so it is never in the repo or on a public link.
function applyPrivateBackground(background) {

    if (!background) return;

    messages.style.backgroundImage =
        `linear-gradient(rgba(255, 240, 245, 0.45), rgba(255, 228, 238, 0.55)), url("${background}")`;
    messages.style.backgroundSize = "cover";
    messages.style.backgroundPosition = "center";
    messages.style.backgroundAttachment = "local";

}

function clearPrivateBackground() {

    messages.style.backgroundImage = "";
    messages.style.backgroundSize = "";
    messages.style.backgroundPosition = "";
    messages.style.backgroundAttachment = "";

}

function enableLoveTheme() {

    document.body.classList.add("love-theme");

    if (!document.querySelector(".love-hearts")) {
        const hearts = document.createElement("div");

        hearts.className = "love-hearts";

        const symbols = ["❤️", "💗", "💖", "🩷", "💕"];

        for (let i = 0; i < 14; i++) {
            const heart = document.createElement("span");

            heart.textContent = symbols[i % symbols.length];
            heart.style.left = `${(i * 71) % 100}%`;
            heart.style.fontSize = `${14 + (i % 4) * 6}px`;
            heart.style.animationDuration = `${7 + (i % 5) * 2}s`;
            heart.style.animationDelay = `${(i % 7) * 1.3}s`;

            hearts.appendChild(heart);
        }

        chatScreen.style.position = "relative";
        chatScreen.appendChild(hearts);
    }

}

function disableLoveTheme() {

    document.body.classList.remove("love-theme");

    document.querySelector(".love-hearts")?.remove();

}


// Twenty love notes that rotate: a new, sweeter one every time ياسو enters
const LOVE_MESSAGES = [
    "المكان ده اتعمل مخصوص عشانك، عشان كلامنا يبقى بينا إحنا الاتنين بس، ومحدش تاني يشوفه. كل مرة تدخلي هنا افتكري إن في حد بيحبك، وبيفكر فيكي على طول، ومستنيكي دايمًا.",
    "أهلًا بنور عيني. يومي ما بيبدأش بجد غير لما أشوفك، وضحكتك هي الحاجة اللي بتظبط مزاجي مهما كان اليوم تقيل.",
    "عارفة؟ كل مرة بتكلميني بحس إن الدنيا بقت أهدى وأجمل. وجودك في حياتي مش صدفة، ده أحلى قدر حصل لي.",
    "يا ياسو، أنتِ مش بس حبيبتي، أنتِ راحتي وأماني والمكان اللي برجع له مهما تعبت من الدنيا كلها.",
    "لو الحب بيتقاس، حبي ليكي أكبر من أي مقياس. ولو بيتوصف، فأنتِ أجمل وصف ممكن يتقال عن الحب نفسه.",
    "كل يوم بيعدي بحبك أكتر من اللي قبله، وده مش كلام، ده إحساس بيكبر جوايا كل ما أشوفك أو حتى أفكر فيكي.",
    "أنتِ الحكاية اللي مش عايزها تخلص أبدًا، والصفحة اللي كل ما أقراها أكتشف فيها جمال جديد.",
    "في عز الزحمة والتعب، صوتك هو الهدوء، واسمك هو الطمأنينة. ربنا يخليكي ليا يا أغلى الناس.",
    "يا أجمل صدفة وأحلى اختيار، أنا اخترتك بقلبي قبل عقلي، وكل يوم بتأكد إن اختياري كان صح.",
    "لو أقدر أهديكي حاجة من الدنيا، ههديكي قلبي كله، لأنه من يوم ما عرفك وهو مش بتاعي لوحدي.",
    "أنتِ الشمس اللي بتنور أيامي، والقمر اللي بيونس لياليّ. من غيرك الدنيا ناقصها نورها كله.",
    "بحبك في كل حالاتك: ضحكتك، زعلك، سكوتك، وكلامك. بحبك كلك على بعضك، من غير شروط ومن غير حدود.",
    "يا ياسو، أنتِ الدعوة اللي كنت بدعيها من غير ما أعرف، ولما جيتي عرفت إن ربنا كان بيجهز لي أجمل هدية.",
    "كل الطرق بتوديني ليكي، وكل الأفكار بترجع لاسمك. أنتِ البداية والنهاية وكل اللي في النص.",
    "لو العمر كله يتعاد، هختارك أنتِ في كل مرة، وفي كل حياة، ومن غير ما أفكر ثانية واحدة.",
    "أنتِ مش نصي التاني، أنتِ الكل اللي كملني. معاكي حسيت إني أخيرًا وصلت للمكان الصح.",
    "في قلبي مكان محجوز باسمك محدش يقدر يقرب منه، ومفتاحه معاكي أنتِ بس يا حبيبتي.",
    "يا أغلى من روحي، حبي ليكي بيكبر كل ثانية، ولو فضلت أكتب عنه العمر كله مش هيكفي يوصفه.",
    "أنتِ الحلم اللي اتحقق، والأمنية اللي جت على هيئة إنسانة. شكرًا إنك في حياتي يا ياسو.",
    "وآخر رسالة وأهمهم: أنا بحبك النهارده، وبكره، وكل يوم جاي. بحبك حب ما بيخلصش، ومش هيخلص أبدًا."
];

function nextLoveMessage() {

    const key = "mini-chat-love-index";

    let index = Number(localStorage.getItem(key)) || 0;

    const message = LOVE_MESSAGES[index % LOVE_MESSAGES.length];

    localStorage.setItem(key, String(index + 1));

    return message;

}

// A love note from حمودة waiting for ياسو when she enters
function showLoveWelcome() {

    document.getElementById("love-welcome")?.remove();

    const card = document.createElement("div");

    card.id = "love-welcome";

    card.className = "message-in mx-auto my-3 w-fit max-w-[88%] rounded-2xl border border-pink-200 bg-white/90 px-5 py-4 text-center shadow-md shadow-pink-200/60 sm:max-w-[60%]";

    const title = document.createElement("p");

    title.className = "text-lg font-extrabold text-[#c9184a]";
    title.textContent = "❤️ أهلًا بيكي يا ياسو ❤️";

    const body = document.createElement("p");

    body.className = "mt-2 text-[15px] leading-relaxed text-wa-ink";
    body.textContent = nextLoveMessage();

    const signature = document.createElement("p");

    signature.className = "mt-3 text-sm font-bold text-[#ff4d6d]";
    signature.textContent = "— حمودة 💌";

    card.appendChild(title);
    card.appendChild(body);
    card.appendChild(signature);

    messages.appendChild(card);

    messages.scrollTop = messages.scrollHeight;

}

// PRIVATE CHAT HISTORY (browser storage)

// The private chat between حمودة and ياسو is kept in this browser's
// localStorage, so it is still there when they come back on the same device
function loadPrivateHistory() {

    try {
        return JSON.parse(localStorage.getItem(PRIVATE_HISTORY_KEY)) || [];
    } catch {
        return [];
    }

}

function savePrivateMessage(data) {

    if (currentRoomType !== "private") return;

    const history = loadPrivateHistory();

    if (history.some((item) => item.id === data.id)) return;

    history.push({
        id: data.id,
        user: data.user,
        message: data.message,
        audio: data.audio || null,
        duration: data.duration || 0,
        replyTo: data.replyTo || null,
        timestamp: data.timestamp
    });

    const trimmed = history.slice(-MAX_STORED_MESSAGES);

    try {
        localStorage.setItem(PRIVATE_HISTORY_KEY, JSON.stringify(trimmed));
    } catch {
        // Storage full (voice notes are big): drop the oldest half and retry
        try {
            localStorage.setItem(
                PRIVATE_HISTORY_KEY,
                JSON.stringify(trimmed.slice(-Math.floor(trimmed.length / 2)))
            );
        } catch {
            // Give up quietly, the live chat still works
        }
    }

}

function restorePrivateHistory() {

    loadPrivateHistory().forEach((item) => {

        appendChatMessage({
            ...item,
            // Own old messages keep the own-bubble style after reload
            senderId: item.user === username ? socket.id : "stored"
        });

    });

}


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

    const isOwn = data.senderId === socket.id;

    const messageElement = document.createElement("div");

    messageElement.id = `msg-${data.id}`;
    messageElement.dataset.own = isOwn ? "1" : "";

    messageElement.className = "message-in group relative w-fit max-w-[82%] px-3 pb-1.5 pt-2 shadow-sm transition sm:max-w-[65%] " + (isOwn
        ? "ml-auto rounded-lg rounded-tr-none bg-wa-bubble"
        : "mr-auto rounded-lg rounded-tl-none bg-white");

    const header = document.createElement("div");

    header.className = "flex items-baseline justify-between gap-6";

    const userElement = document.createElement("span");

    userElement.className = "text-[12.5px] font-extrabold " + (isOwn ? "text-wa-teal-dark" : "text-[#e91e63]");

    userElement.textContent = data.user;

    const textElement = document.createElement("p");

    textElement.dataset.role = "body";
    textElement.className = "whitespace-pre-wrap break-words text-[14.5px] leading-snug text-wa-ink";

    textElement.textContent = data.message;

    // Voice messages render a player instead of text
    if (data.audio) {
        textElement.replaceChildren(buildVoicePlayer(data));
    }

    const meta = document.createElement("div");

    meta.className = "mt-0.5 flex items-center justify-end gap-1";

    const timeElement = document.createElement("span");

    timeElement.className = "text-[11px] leading-none text-wa-muted";

    timeElement.textContent = new Date(data.timestamp).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });

    meta.appendChild(timeElement);

    if (isOwn) {
        const ticks = document.createElement("span");

        // Grey until the other side actually sees the message
        ticks.id = `ticks-${data.id}`;
        ticks.className = "text-[13px] font-bold leading-none text-wa-muted";

        ticks.textContent = "✓✓";

        meta.appendChild(ticks);
    }

    header.appendChild(userElement);

    // Reply button, appears on hover (always faintly visible on touch)
    const replyButton = document.createElement("button");

    replyButton.type = "button";
    replyButton.title = "Reply";
    replyButton.className = "text-[13px] leading-none text-wa-muted opacity-60 transition hover:text-wa-teal md:opacity-0 md:group-hover:opacity-100";
    replyButton.textContent = "↩";

    replyButton.dataset.role = "action";
    replyButton.addEventListener("click", () => startReply(data));

    header.appendChild(replyButton);

    // Delete button on own messages, removes it for everyone
    if (isOwn) {
        const deleteButton = document.createElement("button");

        deleteButton.type = "button";
        deleteButton.title = "Delete for everyone";
        deleteButton.dataset.role = "action";
        deleteButton.className = "text-[13px] leading-none text-wa-muted opacity-60 transition hover:text-red-500 md:opacity-0 md:group-hover:opacity-100";
        deleteButton.textContent = "🗑";

        deleteButton.addEventListener("click", () => {

            if (!confirm("حذف الرسالة عند الجميع؟")) return;

            socket.emit("deleteMessage", { messageId: data.id });

            // Apply right away; the server broadcast confirms it for the room
            applyMessageDeleted(data.id);

        });

        header.appendChild(deleteButton);
    }

    messageElement.appendChild(header);

    // Quoted original message when this is a reply
    if (data.replyTo) {
        const quote = document.createElement("button");

        quote.type = "button";
        quote.dataset.role = "quote";
        quote.className = "mb-1 block w-full rounded-md border-l-4 border-wa-teal bg-black/5 px-2.5 py-1.5 text-left";

        const quoteUser = document.createElement("span");

        quoteUser.className = "block truncate text-[12px] font-extrabold text-wa-teal";
        quoteUser.textContent = data.replyTo.user;

        const quoteText = document.createElement("span");

        quoteText.className = "block truncate text-[12.5px] text-wa-muted";
        quoteText.textContent = data.replyTo.message;

        quote.appendChild(quoteUser);
        quote.appendChild(quoteText);

        quote.addEventListener("click", () => scrollToMessage(data.replyTo.id));

        messageElement.appendChild(quote);
    }
    messageElement.appendChild(textElement);
    messageElement.appendChild(meta);

    if (isOwn) {
        const seenBy = document.createElement("p");

        seenBy.id = `seen-${data.id}`;
        seenBy.className = "mt-0.5 hidden text-right text-[11px] font-medium text-wa-teal";

        messageElement.appendChild(seenBy);
    }

    messages.appendChild(messageElement);

    limitMessages();

    scrollToBottom();

}


// SEEN RECEIPTS

const unseenMessages = [];

function markMessageSeen(data) {

    socket.emit("messageSeen", {
        messageId: data.id,
        senderId: data.senderId
    });

}

// Messages received while the tab is hidden count as seen when it opens
document.addEventListener("visibilitychange", () => {

    if (document.visibilityState !== "visible") return;

    while (unseenMessages.length > 0) {
        markMessageSeen(unseenMessages.shift());
    }

});

// Turn the ticks blue only when the other side saw the message,
// and show who saw it under the message
socket.on("messageSeen", ({ messageId, seenBy }) => {

    const ticks = document.getElementById(`ticks-${messageId}`);

    if (ticks) {
        ticks.classList.remove("text-wa-muted");
        ticks.classList.add("text-[#53bdeb]");
    }

    const seenLine = document.getElementById(`seen-${messageId}`);

    if (seenLine && seenBy) {
        const names = seenLine.dataset.names
            ? seenLine.dataset.names.split(",")
            : [];

        if (!names.includes(seenBy)) {
            names.push(seenBy);
        }

        seenLine.dataset.names = names.join(",");
        seenLine.textContent = `Seen by ${names.join(", ")}`;
        seenLine.classList.remove("hidden");
    }

});


// DELETE MESSAGE

// WhatsApp style: the bubble stays with a deleted note, and the message
// itself is removed from the saved private history
function applyMessageDeleted(messageId) {

    removePrivateMessage(messageId);

    const element = document.getElementById(`msg-${messageId}`);

    if (!element || element.dataset.deleted) return;

    element.dataset.deleted = "1";

    element.querySelectorAll('[data-role="quote"], [data-role="action"]').forEach((node) => node.remove());

    document.getElementById(`ticks-${messageId}`)?.remove();
    document.getElementById(`seen-${messageId}`)?.remove();

    const body = element.querySelector('[data-role="body"]');

    if (body) {
        body.className = "text-[14px] italic leading-snug text-wa-muted";
        body.textContent = element.dataset.own
            ? "🚫 حذفت هذه الرسالة"
            : "🚫 تم حذف هذه الرسالة";
    }

}

socket.on("messageDeleted", ({ messageId }) => applyMessageDeleted(messageId));

function removePrivateMessage(messageId) {

    try {
        const history = loadPrivateHistory().filter((item) => item.id !== messageId);

        localStorage.setItem(PRIVATE_HISTORY_KEY, JSON.stringify(history));
    } catch {
        // Storage unavailable, the live deletion still happened
    }

}


// VOICE MESSAGES

function formatDuration(seconds) {

    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);

    return `${mins}:${String(secs).padStart(2, "0")}`;

}

// Play button + progress bar + duration, like WhatsApp
function buildVoicePlayer(data) {

    const wrapper = document.createElement("span");

    wrapper.className = "flex w-56 max-w-full items-center gap-2.5 py-1";

    const audio = new Audio(data.audio);

    audio.preload = "metadata";

    const playButton = document.createElement("button");

    playButton.type = "button";
    playButton.className = "grid h-10 w-10 shrink-0 place-items-center rounded-full bg-wa-teal text-white shadow-sm transition active:scale-95";
    playButton.textContent = "▶";

    const progress = document.createElement("input");

    progress.type = "range";
    progress.min = "0";
    progress.max = "100";
    progress.value = "0";
    progress.className = "min-w-0 flex-1 accent-wa-teal";

    const timeLabel = document.createElement("span");

    timeLabel.className = "shrink-0 text-[12px] font-semibold tabular-nums text-wa-muted";
    timeLabel.textContent = formatDuration(data.duration || 0);

    playButton.addEventListener("click", () => {

        if (audio.paused) {
            audio.play();
            playButton.textContent = "❚❚";
        } else {
            audio.pause();
            playButton.textContent = "▶";
        }

    });

    audio.addEventListener("timeupdate", () => {

        if (audio.duration && isFinite(audio.duration)) {
            progress.value = String((audio.currentTime / audio.duration) * 100);
        }

        timeLabel.textContent = formatDuration(audio.currentTime);

    });

    audio.addEventListener("ended", () => {

        playButton.textContent = "▶";
        progress.value = "0";
        timeLabel.textContent = formatDuration(data.duration || 0);

    });

    progress.addEventListener("input", () => {

        if (audio.duration && isFinite(audio.duration)) {
            audio.currentTime = (Number(progress.value) / 100) * audio.duration;
        }

    });

    wrapper.appendChild(playButton);
    wrapper.appendChild(progress);
    wrapper.appendChild(timeLabel);

    return wrapper;

}

// Recording state
let mediaRecorder = null;
let recordedChunks = [];
let recordStream = null;
let recordStartedAt = 0;
let recordTimerId = null;
let sendRecording = false;

function stopRecordingUI() {

    clearInterval(recordTimerId);

    recordingBar.classList.add("hidden");
    recordingBar.classList.remove("flex");
    chatForm.classList.remove("hidden");

    if (recordStream) {
        recordStream.getTracks().forEach((track) => track.stop());
        recordStream = null;
    }

}

micButton.addEventListener("click", async () => {

    try {
        recordStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
        messageError.textContent = "Microphone access was denied. Allow it in your browser to send voice messages.";
        return;
    }

    recordedChunks = [];
    sendRecording = false;

    mediaRecorder = new MediaRecorder(recordStream);

    mediaRecorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) recordedChunks.push(event.data);
    });

    mediaRecorder.addEventListener("stop", () => {

        const duration = (Date.now() - recordStartedAt) / 1000;

        stopRecordingUI();

        if (!sendRecording || recordedChunks.length === 0) return;

        const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType });

        const reader = new FileReader();

        reader.addEventListener("load", () => {

            socket.emit("voiceMessage", {
                audio: reader.result,
                duration,
                replyTo: replyingTo
            });

            cancelReply();

        });

        reader.readAsDataURL(blob);

    });

    recordStartedAt = Date.now();
    recordTimer.textContent = "0:00";

    chatForm.classList.add("hidden");
    recordingBar.classList.remove("hidden");
    recordingBar.classList.add("flex");

    mediaRecorder.start();

    recordTimerId = setInterval(() => {

        const elapsed = (Date.now() - recordStartedAt) / 1000;

        recordTimer.textContent = formatDuration(elapsed);

        // Cap voice notes at two minutes
        if (elapsed >= 120 && mediaRecorder.state === "recording") {
            sendRecording = true;
            mediaRecorder.stop();
        }

    }, 250);

});

recordSend.addEventListener("click", () => {

    if (mediaRecorder && mediaRecorder.state === "recording") {
        sendRecording = true;
        mediaRecorder.stop();
    }

});

recordCancel.addEventListener("click", () => {

    if (mediaRecorder && mediaRecorder.state === "recording") {
        sendRecording = false;
        mediaRecorder.stop();
    }

});


// RECEIVE CHAT MESSAGE

function handleIncomingMessage(data) {

    appendChatMessage(data);

    savePrivateMessage(data);

    if (data.senderId !== socket.id) {
        if (document.visibilityState === "visible") {
            markMessageSeen(data);
        } else {
            unseenMessages.push(data);
        }
    }

}

socket.on("chatMessage", handleIncomingMessage);

socket.on("voiceMessage", (data) => {

    // Replying to a voice note quotes it as a voice message
    handleIncomingMessage({ ...data, message: "🎤 Voice message" });

});


// AUTO-GROW MESSAGE BOX

function resizeMessageInput() {

    messageInput.style.height = "auto";
    messageInput.style.height = `${messageInput.scrollHeight}px`;

}

messageInput.addEventListener("input", resizeMessageInput);

// Send button stays grey and disabled until there is text to send
function updateSendButtonState() {

    const hasText = messageInput.value.trim().length > 0;

    sendButton.disabled = !hasText;

    sendButton.classList.toggle("bg-wa-teal", hasText);
    sendButton.classList.toggle("shadow-wa-teal/30", hasText);
    sendButton.classList.toggle("hover:bg-wa-teal-dark", hasText);
    sendButton.classList.toggle("bg-gray-300", !hasText);
    sendButton.classList.toggle("cursor-not-allowed", !hasText);

}

messageInput.addEventListener("input", updateSendButtonState);

updateSendButtonState();

// Enter sends the message, Shift+Enter adds a new line
messageInput.addEventListener("keydown", (event) => {

    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        chatForm.requestSubmit();
    }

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

    socket.emit("chatMessage", {
        message,
        replyTo: replyingTo
    });

    cancelReply();

    messageInput.value = "";

    resizeMessageInput();
    updateSendButtonState();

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
        typingIndicator.classList.remove("typing-dots");

    } else if (names.length === 1) {

        typingIndicator.textContent = `${names[0]} is typing`;
        typingIndicator.classList.add("typing-dots");

    } else {

        typingIndicator.textContent = `${names.length} people are typing`;
        typingIndicator.classList.add("typing-dots");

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
