// 全局变量
let socket = null;
let username = '';
let currentServer = '';

// DOM加载完成后执行
 document.addEventListener('DOMContentLoaded', function() {
    // 检查是否已登录
    const savedUsername = localStorage.getItem('username');
    const savedServer = localStorage.getItem('server');
    
    if (savedUsername && savedServer) {
        // 尝试自动重连
        username = savedUsername;
        currentServer = savedServer;
        showChatRoom();
        connectToServer();
    } else {
        // 显示登录页面
        showLoginPage();
        loadServerList();
    }
});

// 加载服务器列表
function loadServerList() {
    // 先清空并添加默认选项
    const serverSelect = document.getElementById('server');
    serverSelect.innerHTML = '';
    
    // 直接添加服务器选项，不依赖外部文件
    const defaultServers = [
        { name: '本地服务器', url: 'http://localhost:5000' },
        { name: '备用服务器1', url: 'http://127.0.0.1:5001' },
        { name: '备用服务器2', url: 'http://127.0.0.1:5002' }
    ];
    
    defaultServers.forEach(server => {
        const option = document.createElement('option');
        option.value = server.url;
        option.textContent = server.name;
        serverSelect.appendChild(option);
    });
    
    // 尝试从配置文件加载（可选）
    fetch('/config.json')
        .then(response => response.json())
        .then(data => {
            if (data.servers && data.servers.length > 0) {
                serverSelect.innerHTML = '';
                data.servers.forEach(server => {
                    const option = document.createElement('option');
                    option.value = server.url;
                    option.textContent = server.name;
                    serverSelect.appendChild(option);
                });
            }
        })
        .catch(error => console.log('使用默认服务器配置'));
}

// 显示登录页面
function showLoginPage() {
    document.getElementById('login-container').classList.remove('hidden');
    document.getElementById('chat-container').classList.add('hidden');
    document.getElementById('error-message').textContent = '';
}

// 显示聊天室
function showChatRoom() {
    document.getElementById('login-container').classList.add('hidden');
    document.getElementById('chat-container').classList.remove('hidden');
}

// 登录处理
function handleLogin() {
    const nameInput = document.getElementById('username');
    const serverSelect = document.getElementById('server');
    
    username = nameInput.value.trim();
    currentServer = serverSelect.value;
    
    if (!username) {
        showError('请输入昵称');
        return;
    }
    
    // 保存登录信息
    localStorage.setItem('username', username);
    localStorage.setItem('server', currentServer);
    
    // 显示聊天室并连接服务器
    showChatRoom();
    connectToServer();
}

// 显示错误消息
function showError(message) {
    const errorElement = document.getElementById('error-message');
    errorElement.textContent = message;
}

// 连接到服务器
function connectToServer() {
    // 初始化Socket.IO连接
    try {
        socket = io(window.location.origin);
        console.log('尝试连接到服务器:', window.location.origin);
    } catch (error) {
        console.error('Socket.IO初始化错误:', error);
        addSystemMessage('无法连接到服务器，请刷新页面重试');
        return false;
    }
    
    // 连接成功
    socket.on('connect', () => {
        console.log('已连接到服务器');
        // 发送登录信息
        socket.emit('login', { username: username });
    });
    
    // 登录失败
    socket.on('login_failed', (data) => {
        showError(data.message);
        showLoginPage();
        localStorage.removeItem('username');
        localStorage.removeItem('server');
    });
    
    // 接收消息
    socket.on('message', (data) => {
        addMessage(data);
    });
    
    // 更新用户列表
    socket.on('user_list', (users) => {
        updateUserList(users);
    });
    
    // 系统消息
    socket.on('system_message', (data) => {
        addSystemMessage(data.message);
    });
    
    // 处理@电影指令
    socket.on('movie_link', (data) => {
        addMoviePlayer(data.url);
    });
    
    // 处理@川小农AI回复
    socket.on('ai_response', (data) => {
        addAIResponse(data.response);
    });
    
    // 连接断开
    socket.on('disconnect', () => {
        console.log('与服务器断开连接');
        addSystemMessage('与服务器断开连接，正在尝试重连...');
    });
    
    // 重连失败
    socket.on('connect_error', () => {
        setTimeout(() => {
            socket.connect();
        }, 5000);
    });
}

// 发送消息
function sendMessage() {
    const messageInput = document.getElementById('message-input');
    const message = messageInput.value.trim();
    
    if (!message) return;
    
    // 清空输入框
    messageInput.value = '';
    
    // 检查是否为特殊指令
    if (message.startsWith('@电影 ')) {
        const url = message.substring(3).trim();
        if (url) {
            // 验证URL格式
            try {
                new URL(url);
                // 发送电影请求
                socket.emit('movie_request', { url: url });
                // 添加用户消息到本地显示
                addMessage({
                    username: username,
                    content: message,
                    timestamp: new Date().toLocaleTimeString()
                });
            } catch (e) {
                // 显示URL格式错误消息
                addSystemMessage('请输入有效的电影URL地址');
                // 重新添加消息到输入框
                messageInput.value = message;
            }
        } else {
            // 显示缺少URL的错误消息
            addSystemMessage('@电影 命令需要提供URL地址，格式: @电影 url');
            // 重新添加消息到输入框
            messageInput.value = message;
        }
    } else if (message.startsWith('@川小农')) {
        const query = message.substring(4).trim();
        socket.emit('ai_request', { query: query });
        // 添加用户消息
        addMessage({
            username: username,
            content: message,
            timestamp: new Date().toLocaleTimeString()
        });
    } else {
        // 发送普通消息
        socket.emit('message', { content: message });
        // 添加用户消息到本地显示
        addMessage({
            username: username,
            content: message,
            timestamp: new Date().toLocaleTimeString()
        });
    }
}

// 添加消息到聊天窗口
function addMessage(data) {
    const messagesContainer = document.getElementById('messages');
    const messageElement = document.createElement('div');
    
    // 检查是否是自己发送的消息
    const isOwnMessage = data.username === username;
    messageElement.className = `message ${isOwnMessage ? 'own' : 'other'}`;
    
    // 构建消息HTML，所有消息都显示用户名和头像
    let messageHTML = '';
    
    // 生成用户头像首字母
    const initial = data.username.charAt(0).toUpperCase();
    
    // 添加头像和用户名
    messageHTML += `
        <div class="message-header">
            <div class="message-avatar">${initial}</div>
            <div class="message-user">${data.username}</div>
        </div>
    `;
    
    // 解析@提及
    let content = data.content;
    content = parseMentions(content);
    content = parseEmojis(content);
    
    messageHTML += `<div class="message-content">${content}</div>`;
    messageHTML += `<div class="message-time">${data.timestamp}</div>`;
    
    messageElement.innerHTML = messageHTML;
    messagesContainer.appendChild(messageElement);
    
    // 滚动到底部
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// 添加系统消息
function addSystemMessage(message) {
    const messagesContainer = document.getElementById('messages');
    const systemMessage = document.createElement('div');
    systemMessage.className = 'message system';
    
    // 检查消息是否包含用户加入/离开信息
    let initial = '系';
    let showUserAvatar = false;
    let userName = '';
    
    // 匹配用户加入消息格式："xxx 加入了聊天室"
    const joinMatch = message.match(/^(.*?) 加入了聊天室$/);
    // 匹配用户离开消息格式："xxx 离开了聊天室"
    const leaveMatch = message.match(/^(.*?) 离开了聊天室$/);
    
    if (joinMatch || leaveMatch) {
        showUserAvatar = true;
        userName = joinMatch ? joinMatch[1] : leaveMatch[1];
        initial = userName.charAt(0).toUpperCase();
    }
    
    systemMessage.innerHTML = `
        <div class="message-header">
            <div class="message-avatar" style="background: ${showUserAvatar ? 
                'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' : 
                'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)'};">${initial}</div>
            <div class="message-user">${showUserAvatar ? userName : '系统'}</div>
        </div>
        <div class="message-content" style="font-style: italic; color: #718096;">${message}</div>
    `;
    
    messagesContainer.appendChild(systemMessage);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// 添加电影播放器
function addMoviePlayer(url) {
    const messagesContainer = document.getElementById('messages');
    const movieElement = document.createElement('div');
    movieElement.className = 'message other';
    
    // 生成系统头像首字母
    const initial = '系';
    
    // 使用解析地址对URL进行解析
    const parsedUrl = `https://jx.m3u8.tv/jiexi/?url=${encodeURIComponent(url)}`;
    
    movieElement.innerHTML = `
        <div class="message-header">
            <div class="message-avatar" style="background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%);">${initial}</div>
            <div class="message-user">系统</div>
        </div>
        <div class="message-content">电影播放:</div>
        <div class="movie-player">
            <iframe src="${parsedUrl}" width="400" height="400" allowfullscreen frameborder="0"></iframe>
        </div>
    `;
    
    messagesContainer.appendChild(movieElement);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// 添加AI回复
function addAIResponse(response) {
    const messagesContainer = document.getElementById('messages');
    const aiElement = document.createElement('div');
    aiElement.className = 'message ai-response';
    
    // 生成AI头像首字母
    const initial = '川';
    
    aiElement.innerHTML = `
        <div class="message-header">
            <div class="message-avatar" style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%);">${initial}</div>
            <div class="message-user">川小农</div>
        </div>
        <div class="message-content">${response}</div>
    `;
    
    messagesContainer.appendChild(aiElement);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// 更新用户列表
function updateUserList(users) {
    const userListContainer = document.getElementById('users');
    userListContainer.innerHTML = '';
    
    // 更新在线人数（实时显示）
    const onlineCount = document.getElementById('online-count');
    if (onlineCount) {
        onlineCount.textContent = `(${users.length})`;
    }
    
    users.forEach(user => {
        const userElement = document.createElement('div');
        userElement.className = 'user-item';
        
        // 生成用户头像首字母
        const initial = user.charAt(0).toUpperCase();
        
        // 设置不同的头像颜色（随机生成但固定）
        const colors = [
            'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
            'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
            'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
            'linear-gradient(135deg, #fa709a 0%, #fee140 100%)'
        ];
        
        // 使用用户名的哈希值选择颜色，确保同一用户始终使用相同颜色
        const colorIndex = user.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % colors.length;
        const avatarColor = user === username ? 
            'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 
            colors[colorIndex];
        
        userElement.innerHTML = `
            <div class="user-avatar" style="background: ${avatarColor};">${initial}</div>
            <div class="user-name">${user}${user === username ? ' (你)' : ''}</div>
        `;
        
        userListContainer.appendChild(userElement);
    });
}

// 解析@提及
function parseMentions(text) {
    return text.replace(/@(\S+)/g, '<span class="at-mention">@$1</span>');
}

// 解析表情符号（简单实现）
function parseEmojis(text) {
    const emojiMap = {
        ':smile:': '😊',
        ':laugh:': '😂',
        ':heart:': '❤️',
        ':thumbsup:': '👍',
        ':thumbsdown:': '👎',
        ':clap:': '👏',
        ':fire:': '🔥',
        ':rocket:': '🚀'
    };
    
    let result = text;
    Object.keys(emojiMap).forEach(emojiCode => {
        result = result.replace(new RegExp(emojiCode, 'g'), emojiMap[emojiCode]);
    });
    
    return result;
}

// 切换表情选择器
function toggleEmojiPicker() {
    const emojiPicker = document.getElementById('emoji-picker');
    emojiPicker.classList.toggle('active');
}

// 插入表情
function insertEmoji(emoji) {
    const messageInput = document.getElementById('message-input');
    messageInput.value += emoji;
    messageInput.focus();
    toggleEmojiPicker();
}

// 退出登录
function logout() {
    if (socket) {
        socket.disconnect();
    }
    localStorage.removeItem('username');
    localStorage.removeItem('server');
    showLoginPage();
}

// 添加键盘事件监听
document.addEventListener('keydown', function(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
        const messageInput = document.getElementById('message-input');
        if (messageInput === document.activeElement) {
            event.preventDefault();
            sendMessage();
        }
    }
});

// 初始化表情选择器
function initEmojiPicker() {
    const emojiPicker = document.getElementById('emoji-picker');
    const emojis = ['😊', '😂', '❤️', '👍', '👎', '👏', '🔥', '🚀', '😍', '😎', '😢', '😡', '🎉', '🤔', '🙏', '👋'];
    
    emojis.forEach(emoji => {
        const emojiItem = document.createElement('div');
        emojiItem.className = 'emoji-item';
        emojiItem.textContent = emoji;
        emojiItem.onclick = () => insertEmoji(emoji);
        emojiPicker.appendChild(emojiItem);
    });
}

// 页面加载时初始化表情选择器
 document.addEventListener('DOMContentLoaded', initEmojiPicker);