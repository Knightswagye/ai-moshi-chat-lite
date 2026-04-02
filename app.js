// API配置
const API_BASE = 'https://api.ai-moshi.com';

// 全局状态
let currentUser = null;
let currentChatId = null;
let chats = [];

// 获取当前用户的存储key
function getStorageKey() {
    return `chats_${currentUser?.username || 'guest'}`;
}

// 加载对话
function loadChats() {
    const key = getStorageKey();
    const stored = localStorage.getItem(key);
    chats = stored ? JSON.parse(stored) : [];
}

// 保存对话
function saveChats() {
    const key = getStorageKey();
    localStorage.setItem(key, JSON.stringify(chats));
}

// 页面加载
window.onload = function() {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('user');
    
    if (token && userData) {
        currentUser = JSON.parse(userData);
        loadChats();
        showChatPage();
        loadBalance();
    } else {
        showLoginPage();
    }
};

// 显示登录页
function showLoginPage() {
    document.getElementById('login-page').classList.remove('hidden');
    document.getElementById('chat-page').classList.add('hidden');
    closePreview();
}

// 显示聊天页
function showChatPage() {
    document.getElementById('login-page').classList.add('hidden');
    document.getElementById('chat-page').classList.remove('hidden');
    document.getElementById('user-name').textContent = currentUser?.username || '用户';
    renderChatList();
    if (!currentChatId && chats.length > 0) {
        loadChat(chats[0].id);
    } else if (!currentChatId) {
        newChat();
    }
}

// 登录
async function login() {
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const errorEl = document.getElementById('login-error');
    
    if (!username || !password) {
        errorEl.textContent = '请输入用户名和密码';
        return;
    }
    
    errorEl.textContent = '登录中...';
    
    try {
        const response = await fetch(`${API_BASE}/api/user/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        
        const data = await response.json();
        
        if (data.success) {
            localStorage.setItem('token', data.data);
            currentUser = { username };
            localStorage.setItem('user', JSON.stringify(currentUser));
            loadChats();
            showChatPage();
            loadBalance();
        } else {
            errorEl.textContent = data.message || '登录失败';
        }
    } catch (error) {
        errorEl.textContent = '网络错误，请检查网络连接';
    }
}

// 获取余额
async function loadBalance() {
    const token = localStorage.getItem('token');
    if (!token) return;
    
    try {
        const response = await fetch(`${API_BASE}/api/user/self`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        const data = await response.json();
        
        if (data.success) {
            const quota = data.data.quota || 0;
            const used = data.data.used_quota || 0;
            const balance = ((quota - used) / 1000000).toFixed(2);
            document.getElementById('user-balance').textContent = `余额: $${balance}`;
        }
    } catch (error) {
        console.error('获取余额失败:', error);
    }
}

// 退出
function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    currentUser = null;
    currentChatId = null;
    chats = [];
    closePreview();
    showLoginPage();
}

// 新对话
function newChat() {
    closePreview();
    const chatId = Date.now().toString();
    const chat = { id: chatId, title: '新对话', messages: [] };
    chats.unshift(chat);
    saveChats();
    renderChatList();
    loadChat(chatId);
}

// 删除对话
function deleteChat(chatId, event) {
    event.stopPropagation();
    if (!confirm('确定删除这个对话？')) return;
    
    chats = chats.filter(c => c.id !== chatId);
    saveChats();
    
    if (currentChatId === chatId) {
        closePreview();
        if (chats.length > 0) {
            loadChat(chats[0].id);
        } else {
            newChat();
        }
    } else {
        renderChatList();
    }
}

// 加载对话
function loadChat(chatId) {
    closePreview();
    currentChatId = chatId;
    renderChatList();
    renderMessages();
}

// 渲染对话列表
function renderChatList() {
    const listEl = document.getElementById('chat-list');
    if (chats.length === 0) {
        listEl.innerHTML = '<div class="empty-hint">暂无对话</div>';
        return;
    }
    listEl.innerHTML = chats.map(chat => `
        <div class="chat-item ${chat.id === currentChatId ? 'active' : ''}" onclick="loadChat('${chat.id}')">
            <span class="chat-title">${escapeHtml(chat.title)}</span>
            <button class="delete-btn" onclick="deleteChat('${chat.id}', event)">🗑️</button>
        </div>
    `).join('');
}

// 渲染消息
function renderMessages() {
    const chat = chats.find(c => c.id === currentChatId);
    if (!chat) return;
    
    const messagesEl = document.getElementById('messages');
    messagesEl.innerHTML = chat.messages.map((msg, idx) => `
        <div class="message ${msg.role}">
            <div class="message-content">${formatMessage(msg.content)}</div>
            ${msg.role === 'assistant' ? `<button class="preview-btn msg-preview-btn" onclick="showPreview(${idx})">📄 预览文档</button>` : ''}
        </div>
    `).join('');
    messagesEl.scrollTop = messagesEl.scrollHeight;
}

// 格式化消息内容
function formatMessage(text) {
    return escapeHtml(text).replace(/\n/g, '<br>');
}

// 发送消息
async function sendMessage() {
    const input = document.getElementById('message-input');
    const content = input.value.trim();
    
    if (!content || !currentChatId) return;
    
    const chat = chats.find(c => c.id === currentChatId);
    if (!chat) return;
    
    // 添加用户消息
    chat.messages.push({ role: 'user', content: content, time: new Date() });
    if (chat.title === '新对话') {
        chat.title = content.slice(0, 20) + (content.length > 20 ? '...' : '');
    }
    saveChats();
    renderChatList();
    renderMessages();
    input.value = '';
    
    // 调用API
    const token = localStorage.getItem('token');
    const model = document.getElementById('model-select').value;
    
    try {
        const response = await fetch(`${API_BASE}/v1/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                model: model,
                messages: [{ role: 'user', content: content }],
                stream: false
            })
        });
        
        const data = await response.json();
        
        if (data.choices && data.choices[0]) {
            const assistantContent = data.choices[0].message.content;
            chat.messages.push({ role: 'assistant', content: assistantContent, time: new Date() });
            saveChats();
            renderMessages();
        } else if (data.error) {
            chat.messages.push({ role: 'assistant', content: `错误: ${data.error.message}`, time: new Date() });
            saveChats();
            renderMessages();
        }
    } catch (error) {
        chat.messages.push({ role: 'assistant', content: '网络错误，请检查连接后重试。', time: new Date() });
        saveChats();
        renderMessages();
    }
    
    // 刷新余额
    loadBalance();
}

// ========== 文档预览功能 ==========

let currentPreviewContent = '';
let currentTables = [];

function showPreview(msgIndex) {
    const chat = chats.find(c => c.id === currentChatId);
    if (!chat) return;
    
    const msg = chat.messages[msgIndex];
    if (!msg || msg.role !== 'assistant') return;
    
    currentPreviewContent = msg.content;
    currentTables = extractTables(msg.content);
    
    const previewPanel = document.getElementById('preview-panel');
    const previewContent = document.getElementById('preview-content');
    
    // 渲染Markdown
    previewContent.innerHTML = marked.parse(msg.content);
    
    // 显示面板
    previewPanel.classList.remove('hidden');
    document.getElementById('chat-page').classList.add('has-preview');
}

function closePreview() {
    document.getElementById('preview-panel').classList.add('hidden');
    document.getElementById('chat-page').classList.remove('has-preview');
    currentPreviewContent = '';
    currentTables = [];
}

function extractTables(text) {
    const tables = [];
    // 匹配Markdown表格格式
    const tableRegex = /\|.+\|[\r\n]+}\|[-| :]+\|[\r\n]+((?:\|.+\|[\r\n]*)+)/g;
    let match;
    
    while ((match = tableRegex.exec(text)) !== null) {
        const rows = match[0].split('\n').filter(row => row.trim() && !row.match(/^[\|\- :]+$/));
        const tableData = rows.map(row => 
            row.split('|').filter(cell => cell.trim()).map(cell => cell.trim())
        );
        if (tableData.length >= 2) {
            tables.push(tableData);
        }
    }
    return tables;
}

async function downloadDocx() {
    if (!currentPreviewContent) return;
    
    try {
        const { Document, Packer, Paragraph, TextRun, HeadingLevel } = docx;
        
        const sections = currentPreviewContent.split('\n\n');
        const docChildren = [];
        
        for (const section of sections) {
            const trimmed = section.trim();
            if (!trimmed) continue;
            
            // 处理标题
            if (trimmed.startsWith('# ')) {
                docChildren.push(new Paragraph({
                    text: trimmed.slice(2),
                    heading: HeadingLevel.HEADING_1,
                }));
            } else if (trimmed.startsWith('## ')) {
                docChildren.push(new Paragraph({
                    text: trimmed.slice(3),
                    heading: HeadingLevel.HEADING_2,
                }));
            } else if (trimmed.startsWith('### ')) {
                docChildren.push(new Paragraph({
                    text: trimmed.slice(4),
                    heading: HeadingLevel.HEADING_3,
                }));
            } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                // 无序列表
                const items = trimmed.split('\n').filter(line => line.trim());
                for (const item of items) {
                    docChildren.push(new Paragraph({
                        children: [new TextRun({ text: item.replace(/^[-*]\s*/, '• '), size: 24 })],
                    }));
                }
            } else if (/^\d+\.\s/.test(trimmed)) {
                // 有序列表
                const items = trimmed.split('\n').filter(line => line.trim());
                for (const item of items) {
                    docChildren.push(new Paragraph({
                        children: [new TextRun({ text: item.replace(/^\d+\.\s*/, ''), size: 24 })],
                    }));
                }
            } else if (trimmed.includes('|')) {
                // 跳过表格（Word导出复杂）
                continue;
            } else {
                // 普通段落
                docChildren.push(new Paragraph({
                    children: [new TextRun({ text: trimmed.replace(/\n/g, ' '), size: 24 })],
                }));
            }
        }
        
        const doc = new Document({
            sections: [{
                properties: {},
                children: docChildren,
            }],
        });
        
        const blob = await Packer.toBlob(doc);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `文档_${Date.now()}.docx`;
        a.click();
        URL.revokeObjectURL(url);
    } catch (err) {
        alert('导出Word失败: ' + err.message);
    }
}

function downloadExcel() {
    if (currentTables.length === 0) {
        alert('当前文档没有检测到表格数据');
        return;
    }
    
    try {
        const wb = XLSX.utils.book_new();
        
        currentTables.forEach((table, idx) => {
            const ws = XLSX.utils.aoa_to_sheet(table);
            XLSX.utils.book_append_sheet(wb, ws, `表格${idx + 1}`);
        });
        
        const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([wbout], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `表格数据_${Date.now()}.xlsx`;
        a.click();
        URL.revokeObjectURL(url);
    } catch (err) {
        alert('导出Excel失败: ' + err.message);
    }
}

// HTML转义
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// 回车发送
document.addEventListener('DOMContentLoaded', function() {
    const input = document.getElementById('message-input');
    if (input) {
        input.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
            }
        });
    }
    
    // 回车登录
    const passwordInput = document.getElementById('password');
    if (passwordInput) {
        passwordInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                login();
            }
        });
    }
});