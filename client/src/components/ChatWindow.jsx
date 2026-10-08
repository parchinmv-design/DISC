import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api';

export default function ChatWindow({ interlocutor, currentUser, socket, onClose }) {
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (!interlocutor) return;
    api.getMessages(interlocutor.id).then(data => {
      if (Array.isArray(data)) setMessages(data);
    });

    const handleNewMessage = (msg) => {
      if (msg.from_user_id === interlocutor.id || msg.to_user_id === interlocutor.id) {
        setMessages(prev => [...prev, msg]);
      }
    };

    socket.on('new_message', handleNewMessage);
    return () => socket.off('new_message', handleNewMessage);
  }, [interlocutor, socket]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    await api.sendMessage(interlocutor.id, newMessage.trim());
    setNewMessage('');
  };

  if (!interlocutor) return null;

  return (
    <div className="chat-window">
      <div className="chat-header">
        <div className="chat-user-info">
          <span className={`role-badge role-${interlocutor.role}`}>{interlocutor.role}</span>
          <span className="chat-username">@{interlocutor.username}</span>
        </div>
        <button className="chat-close" onClick={onClose}>✕</button>
      </div>

      <div className="chat-messages">
        {messages.length === 0 ? (
          <p className="chat-empty">Начните диалог — напишите первое сообщение</p>
        ) : (
          messages.map(msg => (
            <div
              key={msg.id}
              className={`chat-message ${msg.from_user_id === currentUser.id ? 'own' : 'other'}`}
            >
              <div className="chat-message-content">{msg.content}</div>
              <div className="chat-message-time">
                {new Date(msg.created_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      <form className="chat-input-form" onSubmit={handleSend}>
        <input
          type="text"
          placeholder="Написать сообщение..."
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
        />
        <button type="submit">→</button>
      </form>
    </div>
  );
}
