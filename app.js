// Initialize Lucide Icons
lucide.createIcons();

// MQTT Broker config - Using EMQX public broker for WebSockets
// This is perfect for a serverless, DB-less app as it acts as a global pub/sub channel
const brokerUrl = 'wss://broker.emqx.io:8084/mqtt';
let client = null;
let username = '';
let roomName = '';
let topic = '';

// DOM Elements
const loginScreen = document.getElementById('login-screen');
const chatScreen = document.getElementById('chat-screen');
const loginForm = document.getElementById('login-form');
const messageForm = document.getElementById('message-form');
const messageInput = document.getElementById('message-input');
const imageInput = document.getElementById('image-input');
const btnAttach = document.getElementById('btn-attach');
const btnCode = document.getElementById('btn-code');
const btnEmoji = document.getElementById('btn-emoji');
const emojiPickerContainer = document.getElementById('emoji-picker-container');
const emojiPicker = document.querySelector('emoji-picker');
const imagePreviewContainer = document.getElementById('image-preview-container');
const imagePreview = document.getElementById('image-preview');
const btnRemoveImage = document.getElementById('btn-remove-image');
const messagesContainer = document.getElementById('messages');
const roomTitle = document.getElementById('room-title');
const leaveBtn = document.getElementById('leave-btn');
const themeToggle = document.getElementById('theme-toggle');
const typingIndicator = document.getElementById('typing-indicator');
const typingUsersSpan = document.getElementById('typing-users');

let typingTimeout = null;
const typingUsers = new Set();

// Presence State
let onlineUsers = {}; // { username: lastSeenTimestamp }
let heartbeatInterval = null;
let pruningInterval = null;

function broadcastPresence(type) {
    if (client && client.connected) {
        publishMessage({ 
            type: type, 
            sender: username,
            status: document.hidden ? 'away' : 'online'
        });
    }
}

function updateOnlineUI() {
    const btnOnlineStatus = document.getElementById('btn-online-status');
    const countText = document.getElementById('online-count-text');
    const usersList = document.getElementById('online-users-list');
    
    if (!btnOnlineStatus || !usersList) return;
    
    // Make sure we are included
    onlineUsers[username] = {
        lastSeen: Date.now(),
        status: document.hidden ? 'away' : 'online'
    };
    
    const activeUsers = Object.keys(onlineUsers);
    countText.textContent = `Online: ${activeUsers.length}`;
    
    usersList.innerHTML = '';
    activeUsers.sort().forEach(user => {
        const item = document.createElement('div');
        item.className = `online-user-item ${user === username ? 'is-me' : ''}`;
        
        const isAway = onlineUsers[user].status === 'away';
        const dotColor = isAway ? '#eab308' : '#22c55e'; // yellow for away, green for online
        const dotShadow = isAway ? 'rgba(234, 179, 8, 0.4)' : 'rgba(34, 197, 94, 0.4)';
        
        item.innerHTML = `<span class="online-dot" style="background-color: ${dotColor}; box-shadow: 0 0 8px ${dotShadow};"></span> ${user}${user === username ? ' (You)' : ''} ${isAway ? '<span style="font-size: 11px; opacity: 0.6; margin-left: auto;">Away</span>' : ''}`;
        usersList.appendChild(item);
    });
}

function handlePresence(data) {
    if (data.type === 'presence_leave') {
        delete onlineUsers[data.sender];
    } else {
        onlineUsers[data.sender] = {
            lastSeen: Date.now(),
            status: data.status || 'online'
        };
        // If someone just joined, reply with our heartbeat so they know we are here
        if (data.type === 'presence_join' && data.sender !== username) {
            broadcastPresence('presence_heartbeat');
        }
    }
    updateOnlineUI();
}

// Web Audio API for notification sound
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playNotificationSound() {
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(800, audioCtx.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(300, audioCtx.currentTime + 0.1);
    
    gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.3, audioCtx.currentTime + 0.02);
    gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
    
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    oscillator.start(audioCtx.currentTime);
    oscillator.stop(audioCtx.currentTime + 0.15);
}

// Theme Logic
const savedTheme = localStorage.getItem('theme');
if (savedTheme === 'dark') {
    document.body.classList.add('dark-theme');
    themeToggle.innerHTML = '<i data-lucide="sun"></i>';
    lucide.createIcons({ root: themeToggle });
}

themeToggle.addEventListener('click', () => {
    document.body.classList.toggle('dark-theme');
    const isDark = document.body.classList.contains('dark-theme');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    themeToggle.innerHTML = `<i data-lucide="${isDark ? 'sun' : 'moon'}"></i>`;
    lucide.createIcons();
});

// Handle Login
loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    username = document.getElementById('username').value.trim();
    roomName = document.getElementById('room').value.trim();
    
    if (username && roomName) {
        if ("Notification" in window && Notification.permission !== "denied") {
            Notification.requestPermission();
        }
        initChat();
    }
});

// Initialize MQTT and join room
function initChat() {
    // Switch screens
    loginScreen.classList.remove('active');
    loginScreen.classList.add('hidden');
    chatScreen.classList.remove('hidden');
    chatScreen.classList.add('active');
    
    // Wire up Online Modal
    const btnOnlineStatus = document.getElementById('btn-online-status');
    const onlineUsersModal = document.getElementById('online-users-modal');
    const btnCloseOnline = document.getElementById('btn-close-online');
    
    if (btnOnlineStatus && onlineUsersModal) {
        btnOnlineStatus.addEventListener('click', () => {
            onlineUsersModal.classList.toggle('hidden');
        });
        if (btnCloseOnline) {
            btnCloseOnline.addEventListener('click', () => {
                onlineUsersModal.classList.add('hidden');
            });
        }
    }
    
    roomTitle.textContent = roomName;
    topic = `orbit-chat-vanilla-demo/${roomName}`;

    // Clear previous messages
    messagesContainer.innerHTML = '';
    appendSystemMessage('Connecting to real-time network...');

    // Connect to MQTT Broker
    client = mqtt.connect(brokerUrl, {
        clientId: 'orbit_' + Math.random().toString(16).substr(2, 8)
    });

    client.on('connect', () => {
        appendSystemMessage('Connected successfully!');
        
        // Subscribe to the room's topic
        client.subscribe(topic, (err) => {
            if (!err) {
                // Announce arrival
                publishMessage({
                    type: 'system',
                    text: `${username} joined Talk With Me`
                });
                
                // Start Presence Tracking
                broadcastPresence('presence_join');
                
                function startHeartbeat() {
                    if (heartbeatInterval) clearInterval(heartbeatInterval);
                    heartbeatInterval = setInterval(() => broadcastPresence('presence_heartbeat'), 3000);
                }
                
                function stopHeartbeat() {
                    if (heartbeatInterval) clearInterval(heartbeatInterval);
                    heartbeatInterval = null;
                }
                
                startHeartbeat();
                
                // If user switches tabs, mark them away
                document.addEventListener('visibilitychange', () => {
                    broadcastPresence('presence_heartbeat');
                    updateOnlineUI();
                });
                
                window.addEventListener('beforeunload', () => {
                    broadcastPresence('presence_leave');
                });
                
                if (pruningInterval) clearInterval(pruningInterval);
                pruningInterval = setInterval(() => {
                    const now = Date.now();
                    let changed = false;
                    Object.keys(onlineUsers).forEach(user => {
                        // Keep ourselves online/away
                        if (user === username) return;
                        
                        if (now - onlineUsers[user].lastSeen > 10000) {
                            delete onlineUsers[user];
                            changed = true;
                        }
                    });
                    if (changed) updateOnlineUI();
                }, 5000);
                
                updateOnlineUI();
            }
        });
    });

    client.on('message', (receivedTopic, message) => {
        if (receivedTopic === topic) {
            try {
                const data = JSON.parse(message.toString());
                
                // If we receive ANY message from a sender (other than leave), mark them online
                if (data.sender && data.type !== 'presence_leave') {
                    if (!onlineUsers[data.sender]) {
                        onlineUsers[data.sender] = { status: 'online' };
                    }
                    onlineUsers[data.sender].lastSeen = Date.now();
                    // If it's a presence message, we might want to update their explicit status
                    if (data.status) {
                        onlineUsers[data.sender].status = data.status;
                    }
                    updateOnlineUI();
                }

                if (data.type.startsWith('presence_')) {
                    handlePresence(data);
                    return;
                }
                if (data.type === 'reaction') {
                    handleReaction(data);
                    return;
                }
                displayMessage(data);
            } catch (e) {
                console.error('Failed to parse message', e);
            }
        }
    });

    client.on('error', (err) => {
        appendSystemMessage('Connection error. Retrying...');
        console.error(err);
    });
}

// Handle typing indicator
messageInput.addEventListener('input', function() {
    // Auto-resize
    this.style.height = 'auto';
    this.style.height = (this.scrollHeight) + 'px';

    if (client && client.connected) {
        publishMessage({ type: 'typing', sender: username });
        
        clearTimeout(typingTimeout);
        typingTimeout = setTimeout(() => {
            publishMessage({ type: 'stopped_typing', sender: username });
        }, 2000);
    }
});

// Handle Enter to send (Shift+Enter for newline), and autocomplete command if menu is open
messageInput.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!commandMenu.classList.contains('hidden') && document.getElementById('cmd-imagine').classList.contains('active')) {
            // Auto complete command
            messageInput.value = '/imagine ';
            commandMenu.classList.add('hidden');
            return; // Don't submit
        }
        messageForm.dispatchEvent(new Event('submit'));
    }
});

// Slash Command Menu
const commandMenu = document.getElementById('command-menu');
const cmdImagine = document.getElementById('cmd-imagine');

messageInput.addEventListener('input', (e) => {
    if (messageInput.value === '/') {
        commandMenu.classList.remove('hidden');
    } else {
        commandMenu.classList.add('hidden');
    }
});

cmdImagine.addEventListener('click', () => {
    messageInput.value = '/imagine ';
    commandMenu.classList.add('hidden');
    messageInput.focus();
});

// Lightbox Esc Key listener
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const lightbox = document.getElementById('lightbox');
        if (lightbox && !lightbox.classList.contains('hidden')) {
            lightbox.classList.add('hidden');
            setTimeout(() => { document.getElementById('lightbox-image').src = ''; }, 200);
        }
    }
});

let selectedImageData = null;

function clearImagePreview() {
    selectedImageData = null;
    imageInput.value = '';
    imagePreviewContainer.classList.add('hidden');
    btnAttach.style.color = 'var(--colors-on-dark)';
    imagePreview.src = '';
}

btnRemoveImage.addEventListener('click', clearImagePreview);

btnAttach.addEventListener('click', () => {
    imageInput.click();
});

function handleImageFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const MAX_WIDTH = 800;
            let width = img.width;
            let height = img.height;
            
            if (width > MAX_WIDTH) {
                height = Math.round(height * (MAX_WIDTH / width));
                width = MAX_WIDTH;
            }
            
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            
            selectedImageData = canvas.toDataURL('image/jpeg', 0.7);
            btnAttach.style.color = 'var(--colors-primary)';
            
            imagePreview.src = selectedImageData;
            imagePreviewContainer.classList.remove('hidden');
        };
        img.src = event.target.result;
    };
    reader.readAsDataURL(file);
}

imageInput.addEventListener('change', (e) => {
    handleImageFile(e.target.files[0]);
    // Reset the input so the same file can be selected again if removed
    e.target.value = '';
});

// Handle Paste (Ctrl+V) for images
messageInput.addEventListener('paste', (e) => {
    const items = (e.clipboardData || e.originalEvent.clipboardData).items;
    for (let index in items) {
        const item = items[index];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
            const file = item.getAsFile();
            handleImageFile(file);
            e.preventDefault(); // Prevent pasting the image name as text if any
            break; // Only handle the first image
        }
    }
});

// Handle Emoji Picker
btnEmoji.addEventListener('click', () => {
    emojiPickerContainer.classList.toggle('hidden');
});

// Close emoji picker when clicking outside
document.addEventListener('click', (e) => {
    if (!emojiPickerContainer.classList.contains('hidden') && 
        !emojiPickerContainer.contains(e.target) && 
        e.target !== btnEmoji &&
        !btnEmoji.contains(e.target)) {
        emojiPickerContainer.classList.add('hidden');
    }
});

emojiPicker.addEventListener('emoji-click', event => {
    insertFormat(event.detail.unicode);
    emojiPickerContainer.classList.add('hidden');
});

function insertFormat(prefix, suffix = '') {
    const start = messageInput.selectionStart;
    const end = messageInput.selectionEnd;
    const text = messageInput.value;
    const selectedText = text.substring(start, end);
    
    let formattedText = '';
    let newStart = start;
    let newEnd = end;

    // Handle block prefixes (lists, quotes) specially to prefix every line
    if (suffix === '' && (prefix === '- ' || prefix === '> ')) {
        if (selectedText) {
            formattedText = selectedText.split('\n').map(line => prefix + line).join('\n');
            newStart = start;
            newEnd = start + formattedText.length;
        } else {
            formattedText = prefix;
            newStart = start + prefix.length;
            newEnd = newStart;
        }
    } else {
        formattedText = prefix + selectedText + suffix;
        newStart = start + prefix.length;
        newEnd = newStart + selectedText.length;
    }
    
    messageInput.value = text.substring(0, start) + formattedText + text.substring(end);
    
    messageInput.focus();
    messageInput.selectionStart = newStart;
    messageInput.selectionEnd = newEnd;
    
    messageInput.dispatchEvent(new Event('input'));
}

document.getElementById('btn-bold').addEventListener('click', () => insertFormat('**', '**'));
document.getElementById('btn-italic').addEventListener('click', () => insertFormat('*', '*'));
document.getElementById('btn-strike').addEventListener('click', () => insertFormat('~~', '~~'));
document.getElementById('btn-link').addEventListener('click', () => insertFormat('[', '](https://)'));
document.getElementById('btn-code').addEventListener('click', () => insertFormat('```\n', '\n```'));
document.getElementById('btn-quote').addEventListener('click', () => insertFormat('> ', ''));
document.getElementById('btn-list').addEventListener('click', () => insertFormat('- ', ''));

// Toggle formatting toolbar
document.getElementById('btn-toggle-format').addEventListener('click', () => {
    const toolbar = document.querySelector('.rich-toolbar');
    toolbar.classList.toggle('format-hidden');
});

let replyingTo = null;
const replyPreviewContainer = document.getElementById('reply-preview-container');
const replyPreviewSender = document.getElementById('reply-preview-sender');
const replyPreviewText = document.getElementById('reply-preview-text');
const btnCancelReply = document.getElementById('btn-cancel-reply');

function clearReply() {
    replyingTo = null;
    replyPreviewContainer.classList.add('hidden');
}

btnCancelReply.addEventListener('click', clearReply);

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

messageForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = messageInput.value.trim();
    
    if ((text || selectedImageData) && client && client.connected) {
        if (text.startsWith('/imagine ')) {
            const prompt = text.replace('/imagine ', '').trim();
            if (prompt) {
                messageInput.value = '';
                clearImagePreview();
                
                // Use Pollinations.ai for 100% free, no-key image generation!
                const seed = Math.floor(Math.random() * 100000);
                const encodedPrompt = encodeURIComponent(prompt);
                const imageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?nologo=true&seed=${seed}`;
                
                const imgPayload = {
                    messageId: generateId(),
                    type: 'chat',
                    sender: 'AI',
                    text: `🎨 \`/imagine ${prompt}\` requested by **${username}**`,
                    imageUrl: imageUrl,
                    timestamp: new Date().toISOString()
                };
                if (replyingTo) imgPayload.replyTo = replyingTo;
                
                publishMessage(imgPayload);
                clearReply();
            }
            return;
        }

        const payload = {
            messageId: generateId(),
            type: 'chat',
            sender: username,
            text: text,
            timestamp: new Date().toISOString()
        };
        
        if (selectedImageData) {
            payload.imageUrl = selectedImageData;
            clearImagePreview();
        }
        if (replyingTo) {
            payload.replyTo = replyingTo;
        }
        
        publishMessage(payload);
        messageInput.value = '';
        messageInput.style.height = 'auto';
        clearTimeout(typingTimeout);
        publishMessage({ type: 'stopped_typing', sender: username });
        clearReply();
    }
});

// Leave Room
leaveBtn.addEventListener('click', () => {
    if (client) {
        publishMessage({
            type: 'system',
            text: `${username} left Talk With Me`
        });
        client.end();
    }
    
    chatScreen.classList.remove('active');
    chatScreen.classList.add('hidden');
    loginScreen.classList.remove('hidden');
    loginScreen.classList.add('active');
});

// Publish a message to the MQTT topic
function publishMessage(payload) {
    if (client && client.connected) {
        client.publish(topic, JSON.stringify(payload));
    }
}

// Format message text for links and code blocks
function formatMessageText(text) {
    // Escape HTML to prevent XSS
    let html = text.replace(/&/g, "&amp;")
                   .replace(/</g, "&lt;")
                   .replace(/>/g, "&gt;")
                   .replace(/"/g, "&quot;")
                   .replace(/'/g, "&#039;");

    // Code blocks (```code```)
    html = html.replace(/```([\s\S]*?)```/g, '<div class="code-block-container"><button class="copy-code-btn" title="Copy Code"><i data-lucide="copy"></i></button><pre class="message-code"><code>$1</code></pre></div>');
    
    // Inline code (`code`)
    html = html.replace(/`([^`]+)`/g, '<code class="message-inline-code">$1</code>');
    
    // Markdown
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    html = html.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    html = html.replace(/^> (.*$)/gim, '<blockquote>$1</blockquote>');
    html = html.replace(/^- (.*$)/gim, '<li>$1</li>');
    
    // URLs (that aren't part of markdown links)
    const urlRegex = /(?<!\]\()(https?:\/\/[^\s<]+)/g;
    html = html.replace(urlRegex, function(url) {
        if (url === 'http://' || url === 'https://') return url;
        return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="message-link">${url}</a>`;
    });
    
    // Markdown Links [text](url)
    const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]*)\)/g;
    html = html.replace(mdLinkRegex, function(match, text, url) {
        if (url === 'http://' || url === 'https://') {
            url = url + text.trim();
        }
        return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="message-link">${text}</a>`;
    });

    return html;
}

// Display a message in the UI
function displayMessage(data) {
    if (data.type === 'system') {
        appendSystemMessage(data.text);
        return;
    }

    if (data.type === 'typing') {
        if (data.sender !== username) {
            typingUsers.add(data.sender);
            updateTypingDisplay();
        }
        return;
    }

    if (data.type === 'stopped_typing') {
        if (data.sender !== username) {
            typingUsers.delete(data.sender);
            updateTypingDisplay();
        }
        return;
    }

    if (data.type === 'chat') {
        typingUsers.delete(data.sender);
        updateTypingDisplay();
    }

    const isMine = data.sender === username;
    
    // Play sound if message is from someone else
    if (!isMine && data.type === 'chat') {
        playNotificationSound();
        
        // Show desktop notification only if user is on another tab
        if (document.hidden && "Notification" in window && Notification.permission === "granted") {
            const notificationBody = data.text ? data.text : "Sent an image 🖼️";
            new Notification(`Talk With Me: ${data.sender}`, {
                body: notificationBody
            });
        }
    }
    const messageEl = document.createElement('div');
    messageEl.className = `editorial-message ${isMine ? 'mine' : 'theirs'}`;
    
    // Create a robust fallback ID for messages sent by older clients that don't generate messageIds
    const msgId = data.messageId || (data.sender + '-' + data.timestamp).replace(/[^a-zA-Z0-9-]/g, '');
    messageEl.dataset.msgId = msgId;
    
    // Add Reply button
    const replyBtn = document.createElement('button');
    replyBtn.className = 'msg-reply-btn';
    replyBtn.title = 'Reply';
    replyBtn.innerHTML = '<i data-lucide="reply"></i>';
    replyBtn.addEventListener('click', () => {
        replyingTo = { sender: data.sender, text: data.text || 'Image' };
        replyPreviewSender.textContent = `Replying to ${data.sender}`;
        replyPreviewText.textContent = replyingTo.text;
        replyPreviewContainer.classList.remove('hidden');
        messageInput.focus();
    });
    messageEl.appendChild(replyBtn);
    
    // Add Reaction Bar
    const reactionBar = document.createElement('div');
    reactionBar.className = 'reaction-bar';
    
    const upBtn = document.createElement('button');
    upBtn.className = 'reaction-btn';
    upBtn.innerHTML = '👍';
    upBtn.addEventListener('click', () => publishReaction(msgId, '👍'));
    
    const downBtn = document.createElement('button');
    downBtn.className = 'reaction-btn';
    downBtn.innerHTML = '👎';
    downBtn.addEventListener('click', () => publishReaction(msgId, '👎'));
    
    reactionBar.appendChild(upBtn);
    reactionBar.appendChild(downBtn);
    messageEl.appendChild(reactionBar);
    
    const senderEl = document.createElement('div');
    senderEl.className = 'editorial-sender';
    senderEl.textContent = isMine ? 'You' : data.sender;
    
    const bodyEl = document.createElement('div');
    bodyEl.className = 'editorial-body';
    
    // Render Reply Reference
    if (data.replyTo) {
        const replyRefEl = document.createElement('div');
        replyRefEl.className = 'reply-reference';
        replyRefEl.innerHTML = `<span class="reply-reference-sender">${data.replyTo.sender}</span><span>${data.replyTo.text}</span>`;
        bodyEl.appendChild(replyRefEl);
    }
    
    if (data.text) {
        // If there's already content (like reply reference), append text node/html, otherwise set innerHTML
        const textContainer = document.createElement('div');
        textContainer.innerHTML = formatMessageText(data.text);
        bodyEl.appendChild(textContainer);
        lucide.createIcons({ root: textContainer });
    }
    
    // Create icons for replyBtn
    lucide.createIcons({ root: replyBtn });
    
    if (data.imageUrl) {
        const imgContainer = document.createElement('div');
        imgContainer.className = 'message-image-container image-loading';
        
        const imgEl = document.createElement('img');
        imgEl.src = data.imageUrl;
        imgEl.className = 'message-image';
        
        imgEl.addEventListener('click', () => {
            const lightbox = document.getElementById('lightbox');
            const lightboxImage = document.getElementById('lightbox-image');
            lightboxImage.src = data.imageUrl;
            lightbox.classList.remove('hidden');
        });
        
        // Remove loading state when image fully loads
        imgEl.onload = () => {
            imgContainer.classList.remove('image-loading');
            scrollToBottom();
        };
        // Also remove it on error so it doesn't spin forever
        imgEl.onerror = () => {
            imgContainer.classList.remove('image-loading');
            imgEl.alt = 'Failed to load image';
        };
        
        imgContainer.appendChild(imgEl);
        bodyEl.appendChild(imgContainer);
    }
    
    messageEl.appendChild(senderEl);
    messageEl.appendChild(bodyEl);
    
    // Reaction Badges Container
    const reactionBadges = document.createElement('div');
    reactionBadges.className = 'reaction-badges';
    messageEl.appendChild(reactionBadges);
    
    messagesContainer.appendChild(messageEl);
    scrollToBottom();
}

function publishReaction(messageId, reaction) {
    if (!messageId || !client || !client.connected) return;
    
    const messageEl = document.querySelector(`.editorial-message[data-msg-id="${messageId}"]`);
    if (messageEl && messageEl.dataset.reactedUsers) {
        const reactedUsers = JSON.parse(messageEl.dataset.reactedUsers);
        if (reactedUsers.includes(username)) {
            return; // Prevent sending if already reacted
        }
    }
    
    const payload = {
        type: 'reaction',
        sender: username,
        messageId: messageId,
        reaction: reaction,
        timestamp: new Date().toISOString()
    };
    publishMessage(payload);
}

function handleReaction(data) {
    const messageEl = document.querySelector(`.editorial-message[data-msg-id="${data.messageId}"]`);
    if (!messageEl) return;
    
    let reactedUsers = [];
    if (messageEl.dataset.reactedUsers) {
        reactedUsers = JSON.parse(messageEl.dataset.reactedUsers);
    }
    
    if (reactedUsers.includes(data.sender)) {
        return; // This user has already reacted to this message
    }
    
    reactedUsers.push(data.sender);
    messageEl.dataset.reactedUsers = JSON.stringify(reactedUsers);
    
    const badgesContainer = messageEl.querySelector('.reaction-badges');
    if (!badgesContainer) return;
    
    // Look for an existing badge for this reaction
    let existingBadge = null;
    const badges = badgesContainer.querySelectorAll('.reaction-badge');
    badges.forEach(badge => {
        if (badge.dataset.reaction === data.reaction) {
            existingBadge = badge;
        }
    });
    
    if (existingBadge) {
        // Increment count
        let count = parseInt(existingBadge.dataset.count || '1');
        count++;
        existingBadge.dataset.count = count;
        existingBadge.innerHTML = `${data.reaction} <span style="font-size: 10px; margin-left: 2px;">${count}</span>`;
    } else {
        // Create new badge
        const badge = document.createElement('div');
        badge.className = 'reaction-badge';
        badge.dataset.reaction = data.reaction;
        badge.dataset.count = '1';
        badge.innerHTML = `${data.reaction} <span style="font-size: 10px; margin-left: 2px;">1</span>`;
        // Allow clicking badge to increment too
        badge.addEventListener('click', () => publishReaction(data.messageId, data.reaction));
        badgesContainer.appendChild(badge);
    }
}

function appendSystemMessage(text) {
    const el = document.createElement('div');
    el.className = 'system-message';
    el.textContent = text;
    messagesContainer.appendChild(el);
    scrollToBottom();
}

function scrollToBottom() {
    messagesContainer.scrollTo({
        top: messagesContainer.scrollHeight,
        behavior: 'smooth'
    });
}

// Scroll Event for Jump to Bottom button
const btnJumpBottom = document.getElementById('btn-jump-bottom');
messagesContainer.addEventListener('scroll', () => {
    // Show button if scrolled up more than 100px from bottom
    const distanceFromBottom = messagesContainer.scrollHeight - messagesContainer.scrollTop - messagesContainer.clientHeight;
    if (distanceFromBottom > 100) {
        btnJumpBottom.classList.remove('hidden');
    } else {
        btnJumpBottom.classList.add('hidden');
    }
});

btnJumpBottom.addEventListener('click', () => {
    scrollToBottom();
});

function updateTypingDisplay() {
    if (typingUsers.size === 0) {
        typingIndicator.classList.add('hidden');
    } else {
        typingIndicator.classList.remove('hidden');
        const usersArray = Array.from(typingUsers);
        let text = '';
        if (usersArray.length === 1) {
            text = `${usersArray[0]} is`;
        } else if (usersArray.length === 2) {
            text = `${usersArray[0]} and ${usersArray[1]} are`;
        } else {
            text = 'Multiple people are';
        }
        typingUsersSpan.textContent = text;
        scrollToBottom();
    }
}

// Copy code functionality
messagesContainer.addEventListener('click', (e) => {
    const copyBtn = e.target.closest('.copy-code-btn');
    if (copyBtn) {
        const codeBlock = copyBtn.nextElementSibling.querySelector('code');
        if (codeBlock) {
            navigator.clipboard.writeText(codeBlock.textContent).then(() => {
                copyBtn.innerHTML = '<i data-lucide="check"></i>';
                lucide.createIcons({ root: copyBtn });
                setTimeout(() => {
                    copyBtn.innerHTML = '<i data-lucide="copy"></i>';
                    lucide.createIcons({ root: copyBtn });
                }, 2000);
            });
        }
    }
});

// Lightbox Close Logic
const lightbox = document.getElementById('lightbox');
const lightboxCloseBtn = document.getElementById('lightbox-close');
const lightboxImg = document.getElementById('lightbox-image');

lightboxCloseBtn.addEventListener('click', () => {
    lightbox.classList.add('hidden');
    setTimeout(() => { lightboxImg.src = ''; }, 200);
});

lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) {
        lightbox.classList.add('hidden');
        setTimeout(() => { lightboxImg.src = ''; }, 200);
    }
});
