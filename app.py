from flask import Flask, render_template, send_from_directory, request
from flask_socketio import SocketIO, emit, join_room, leave_room
import json
import os
from datetime import datetime

# 确保使用threading服务器，不自动使用eventlet
os.environ['EVENTLET_HUB'] = 'none'

# 创建Flask应用
app = Flask(__name__)
app.config['SECRET_KEY'] = 'your-secret-key'

# 初始化SocketIO - 使用更简单的配置
socketio = SocketIO(app)

# 全局变量
active_users = []  # 修改为列表存储
room_name = 'main_room'

# 加载配置
def load_config():
    try:
        with open('config.json', 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception as e:
        print(f"加载配置失败: {e}")
        return {"servers": [{"name": "本地服务器", "url": "http://localhost:5000"}]}

# 首页路由
@app.route('/')
def index():
    return render_template('index.html')

# 配置文件路由
@app.route('/config.json')
def get_config():
    return send_from_directory('.', 'config.json')

# 静态文件路由
@app.route('/static/<path:path>')
def serve_static(path):
    return send_from_directory('static', path)

# WebSocket事件处理
@socketio.on('connect')
def handle_connect():
    print(f"客户端连接: {request.sid}")

@socketio.on('disconnect')
def handle_disconnect():
    # 查找断开连接的用户
    user_to_remove = None
    for i, user in enumerate(active_users):
        if user['sid'] == request.sid:
            user_to_remove = user
            del active_users[i]  # 从列表中移除
            break
    
    if user_to_remove:
        leave_room(room_name, request.sid)
        # 广播用户离开消息
        emit('system_message', {
            'message': f"{user_to_remove['username']} 离开了聊天室"
        }, room=room_name)
        # 更新用户列表
        update_user_list()
        print(f"用户离开: {user_to_remove['username']}")

@socketio.on('login')
def handle_login(data):
    username = data.get('username', '').strip()
    
    # 验证用户名
    if not username:
        emit('login_failed', {'message': '昵称不能为空'})
        return
    
    # 检查用户名是否已存在
    for user in active_users:
        if user['username'] == username and user['sid'] != request.sid:
            emit('login_failed', {'message': '该昵称已被使用，请选择其他昵称'})
            return
    
    # 添加用户到活跃列表
    user_data = {
        'username': username,
        'sid': request.sid,
        'joined_at': datetime.now().strftime('%H:%M:%S')
    }
    
    # 移除可能存在的同名用户（可能是重连）
    for i, user in enumerate(active_users):
        if user['sid'] == request.sid:
            del active_users[i]
            break
    
    active_users.append(user_data)
    join_room(room_name, request.sid)
    
    # 发送欢迎消息给新用户
    emit('system_message', {
        'message': f"欢迎 {username} 加入聊天室！"
    }, room=request.sid)
    
    # 广播用户加入消息
    emit('system_message', {
        'message': f"{username} 加入了聊天室"
    }, room=room_name, skip_sid=request.sid)
    
    # 更新用户列表
    update_user_list()
    
    print(f"用户登录: {username}")

@socketio.on('message')
def handle_message(data):
    # 查找发送消息的用户
    sender = None
    for user in active_users:
        if user['sid'] == request.sid:
            sender = user
            break
    
    if not sender:
        return
    
    message_data = {
        'username': sender['username'],
        'content': data.get('content', ''),
        'timestamp': datetime.now().strftime('%H:%M:%S')
    }
    
    # 广播消息给所有用户
    emit('message', message_data, room=room_name)
    
    print(f"消息: {sender['username']} - {message_data['content']}")

@socketio.on('movie_request')
def handle_movie_request(data):
    # 查找发送请求的用户
    sender = None
    for user in active_users:
        if user['sid'] == request.sid:
            sender = user
            break
    
    if not sender:
        return
    
    url = data.get('url', '')
    
    # 验证URL
    if not url:
        emit('system_message', {
            'message': '请提供有效的电影链接'
        }, room=request.sid)
        return
    
    # 广播电影链接
    emit('movie_link', {'url': url}, room=room_name)
    
    # 记录操作
    print(f"电影请求: {sender['username']} - {url}")

@socketio.on('ai_request')
def handle_ai_request(data):
    # 查找发送请求的用户
    sender = None
    for user in active_users:
        if user['sid'] == request.sid:
            sender = user
            break
    
    if not sender:
        return
    
    query = data.get('query', '')
    
    # 模拟AI响应（实际项目中这里会调用真实的AI API）
    ai_responses = [
        "你好！我是川小农，很高兴为你提供帮助。",
        "这是一个很好的问题！让我思考一下...",
        "目前我正在学习中，这个问题有点难倒我了。",
        "谢谢你的提问，我会尽力为你解答。",
        "根据我的理解，你可以尝试以下方法：...",
        "这个问题很有意思，我来分享一些见解。",
        "抱歉，我现在还无法回答这个问题，请稍后再试。"
    ]
    
    # 简单的响应选择逻辑
    response_index = len(query) % len(ai_responses)
    response = ai_responses[response_index]
    
    # 发送AI响应
    emit('ai_response', {'response': response}, room=room_name)
    
    # 记录操作
    print(f"AI请求: {sender['username']} - {query}")

# 更新用户列表
def update_user_list():
    # 提取用户名列表
    usernames = [user['username'] for user in active_users]
    # 广播用户列表
    emit('user_list', usernames, room=room_name)

# 错误处理
@app.errorhandler(404)
def not_found(error):
    return render_template('index.html'), 404

# 启动服务器
if __name__ == '__main__':
    print("带派智能聊天室启动中...")
    print("访问 http://localhost:5007 开始聊天")
    # 使用最简单的配置，避免参数冲突
    socketio.run(app, host='0.0.0.0', port=5007, debug=False)