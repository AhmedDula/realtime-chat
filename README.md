# Realtime Chat

A real-time chat app built with Express and Socket.IO.

## Features

- Join the chat with a unique username
- Send and receive messages in real time
- See who is currently online
- Typing indicators
- System messages when users join or leave
- Server-side validation and message rate limiting
- Private room for حمودة and ياسو (YASSO); everyone else joins the public group chat

## Run Locally

```bash
npm install
npm start
```

Then open http://localhost:3000 in your browser.

For development with auto-restart:

```bash
npm run dev
```

## Tech Stack

- Node.js
- Express
- Socket.IO
- Tailwind CSS
- HTML and vanilla JavaScript

## Styling

The UI is built with Tailwind CSS v4. The source stylesheet is
`src/input.css` and the compiled output is `public/style.css`:

```bash
npm run build:css   # one-off build
npm run watch:css   # rebuild on change while developing
```
