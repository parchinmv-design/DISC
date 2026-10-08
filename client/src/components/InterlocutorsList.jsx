import React, { useState, useEffect } from 'react';
import { api } from '../api';
import ChatWindow from './ChatWindow';

export default function InterlocutorsList({ currentUser, socket }) {
  const [interlocutors, setInterlocutors] = useState([]);
  const [selectedChat, setSelectedChat] = useState(null);
  const [isOpen, setIsOpen] = useState(false);

  const loadInterlocutors = () => {
    api.getInterlocutors(currentUser.id).then(data => {
      if (Array.isArray(data)) setInterlocutors(data);
    });
  };

  useEffect(() => {
    loadInterlocutors();
    const interval = setInterval(loadInterlocutors, 10000);
    return () => clearInterval(interval);
  }, [currentUser.id]);

  return (
    <>
      <button className="interlocutors-toggle" onClick={() => setIsOpen(!isOpen)}>
        💬
        {interlocutors.length > 0 && <span className="badge">{interlocutors.length}</span>}
      </button>

      {isOpen && (
        <div className="interlocutors-panel">
          <div className="interlocutors-header">
            <h4>Собеседники</h4>
          </div>
          {interlocutors.length === 0 ? (
            <p className="no-interlocutors">Пока нет собеседников</p>
          ) : (
            interlocutors.map(user => (
              <div
                key={user.id}
                className="interlocutor-item"
                onClick={() => setSelectedChat(user)}
              >
                <span className={`role-badge role-${user.role}`}>{user.role}</span>
                <span className="interlocutor-name">@{user.username}</span>
              </div>
            ))
          )}
        </div>
      )}

      {selectedChat && (
        <ChatWindow
          interlocutor={selectedChat}
          currentUser={currentUser}
          socket={socket}
          onClose={() => setSelectedChat(null)}
        />
      )}
    </>
  );
}
