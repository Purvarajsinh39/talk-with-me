<div align="center">

# Talk With Me

**Connect. Chat. Experience.**

[**🚀 Try it Live Here**](https://talk-with-pc1pjw9ni-purvarajsinh.vercel.app/)

A modern, fast, and completely serverless real-time chat application. Built with vanilla web technologies, it leverages MQTT over WebSockets to provide instant, ephemeral room-based messaging without needing a backend or database.

![Frontend](https://img.shields.io/badge/Frontend-HTML5_|_CSS_|_Vanilla_JS-E34F26?style=for-the-badge)
![Protocol](https://img.shields.io/badge/Protocol-MQTT_over_WebSockets-660066?style=for-the-badge)
![AI](https://img.shields.io/badge/AI-Pollinations.ai-FF00FF?style=for-the-badge)
![Deployment](https://img.shields.io/badge/Deployment-Vercel-000000?style=for-the-badge)

</div>

<hr>

## Table of Contents
- [Features](#features)
- [How to Use](#how-to-use)
- [How to Run Locally](#how-to-run-locally)
- [Privacy & Data Storage](#privacy--data-storage)

## Features

- **Serverless & Ephemeral**: No backend required. Messages are broadcasted directly to connected peers in the room.
- **Room-based Chat**: Join any custom room name to instantly connect with friends or colleagues.
- **Rich Text & Markdown**: Full support for markdown formatting including bold, italics, strikethrough, code blocks, blockquotes, and lists.
- **Image Sharing**: Paste images directly from your clipboard (Ctrl+V) or click the attachment button. Includes a beautiful full-screen Lightbox viewer.
- **AI Image Generation**: Type `/imagine [prompt]` to instantly generate stunning AI artwork directly into the chat, powered by Pollinations.ai.
- **Replies & Reactions**: Reply to specific messages to maintain context, and react to messages with thumbs up and thumbs down buttons.
- **Real-time Presence Tracking**: See exactly who is in the room. If a user switches to another tab, their status instantly changes to "Away". If they are looking at the chat, they are "Online".
- **Typing Indicators**: See who is typing in real-time.
- **Dark Mode**: Beautiful, modern UI with a toggleable Light and Dark aesthetic, prioritizing premium glassmorphism and slick micro-animations.

## How to Use

1. **Enter the Chat**: Type any username and a custom Room ID (e.g. "secret-lounge"). 
2. **Invite Friends**: Tell your friends to enter the exact same Room ID to instantly join you.
3. **Send Formatting**: Highlight text in the input box and click the formatting buttons, or just type markdown (like `**bold**` or `*italic*`).
4. **Generate AI Images**: Type `/imagine a futuristic cyberpunk city` and press Send. In a few seconds, beautiful AI art will appear in the chat!
5. **React to Messages**: Hover over any message and click the 👍 or 👎 buttons to drop a reaction.
6. **Reply to Messages**: Hover over any message and click the ↩️ button to reply specifically to that context.

## How to Run Locally

Because this project is built entirely with vanilla web technologies, running it is incredibly simple:

1. Clone or download this repository.
2. Open `index.html` in your browser.
*(Alternatively, you can use any local web server like Live Server in VSCode or `npx serve` for a better development experience).*

## Privacy & Data Storage

Since we don't have any database, we don't store any of your data! Once you refresh the page, all the chat will be gone forever. Enjoy the moment!
