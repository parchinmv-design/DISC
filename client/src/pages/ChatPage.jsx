import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api';
import { useLanguage } from '../i18n/LanguageContext';

export default function ChatPage({ currentUser, socket, onOpenProfile }) {
  const { t, lang } = useLanguage();
  const [interlocutors, setInterlocutors] = useState([]);
  const [selectedChat, setSelectedChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const messagesEndRef = useRef(null);

  const loadInterlocutors = () => {
    api.getInterlocutors(currentUser.id).then(data => {
      if (Array.isArray(data)) setInterlocutors(data);
    }).catch(err => console.error('Failed to load interlocutors:', err));
  };

  useEffect(() => {
    loadInterlocutors();
    const interval = setInterval(loadInterlocutors, 10000);
    return () => clearInterval(interval);
  }, [currentUser.id]);

  useEffect(() => {
    if (!selectedChat) return;
    api.getMessages(selectedChat.id).then(data => {
      if (Array.isArray(data)) setMessages(data);
    });

    const handleNewMessage = (msg) => {
      if (msg.from_user_id === selectedChat.id || msg.to_user_id === selectedChat.id) {
        setMessages(prev => [...prev, msg]);
      }
    };

    socket.on('new_message', handleNewMessage);
    return () => socket.off('new_message', handleNewMessage);
  }, [selectedChat, socket]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedChat) return;
    try {
      await api.sendMessage(selectedChat.id, newMessage.trim());
      setNewMessage('');
    } catch (err) {
      console.error('Failed to send message:', err);
    }
  };

  return (
    <div className="chat-page">
      {/* Список собеседников */}
      <div className="chat-sidebar">
        <div className="chat-sidebar-header">
          <h3>{t('chat.title')}</h3>
        </div>
        {interlocutors.length === 0 ? (
          <p className="no-interlocutors">{t('chat.noInterlocutors')}</p>
        ) : (
          interlocutors.map(user => (
            <div
              key={user.id}
              className={`interlocutor-item ${selectedChat?.id === user.id ? 'active' : ''}`}
              onClick={() => setSelectedChat(user)}
            >
              <span className={`role-badge role-${user.role}`}>{t(`roles.${user.role}`)}</span>
              <span className="interlocutor-name">@{user.username}</span>
            </div>
          ))
        )}
      </div>

      {/* Область чата */}
      <div className="chat-main">
        {selectedChat ? (
          <>
            <div className="chat-main-header">
              <div
                className="chat-main-user"
                onClick={() => {
                  if (selectedChat && selectedChat.id) {
                    onOpenProfile(selectedChat.id);
                  }
                }}
              >
                <span className={`role-badge role-${selectedChat.role}`}>{t(`roles.${selectedChat.role}`)}</span>
                <span className="chat-main-username">@{selectedChat.username}</span>
              </div>
            </div>

            <div className="chat-messages">
              {messages.length === 0 ? (
                <p className="chat-empty">{t('chat.empty')}</p>
              ) : (
                messages.map(msg => (
                  <div
                    key={msg.id}
                    className={`chat-message ${msg.from_user_id === currentUser.id ? 'own' : 'other'}`}
                  >
                    <div className="chat-message-content">{msg.content}</div>
                    <div className="chat-message-time">
                      {new Date(msg.created_at).toLocaleTimeString(lang === 'ru' ? 'ru-RU' : 'en-US', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            <form className="chat-input-form" onSubmit={handleSend}>
              <input
                type="text"
                placeholder={t('chat.placeholder')}
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
              />
              <button type="submit">→</button>
            </form>
          </>
        ) : (
          <div className="chat-no-selection">
            <p>{t('chat.selectChat')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
