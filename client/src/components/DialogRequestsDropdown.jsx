import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { useLanguage } from '../i18n/LanguageContext';

export default function DialogRequestsDropdown({ socket, onOpenProfile }) {
  const { t } = useLanguage();
  const [requests, setRequests] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadRequests = () => {
    api.getIncomingDialogRequests().then(data => {
      if (Array.isArray(data)) {
        setRequests(data);
        setUnreadCount(data.length);
      }
    }).catch(err => console.error('Failed to load dialog requests:', err));
  };

  useEffect(() => {
    loadRequests();
    const interval = setInterval(loadRequests, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (socket) {
      socket.on('new_dialog_request', () => {
        loadRequests();
      });
      return () => socket.off('new_dialog_request');
    }
  }, [socket]);

  const handleAccept = async (requestId) => {
    await api.acceptDialogRequest(requestId);
    loadRequests();
  };

  const handleReject = async (requestId) => {
    await api.rejectDialogRequest(requestId);
    loadRequests();
  };

  return (
    <div className="dialog-requests-dropdown">
      <button className="dialog-requests-toggle" onClick={() => { setIsOpen(!isOpen); setUnreadCount(0); }}>
        ✉
        {unreadCount > 0 && <span className="badge">{unreadCount}</span>}
      </button>

      {isOpen && (
        <div className="dialog-requests-panel">
          <div className="dialog-requests-header">
            <h4>{t('dialogRequests.title')}</h4>
          </div>
          {requests.length === 0 ? (
            <p className="no-requests">{t('dialogRequests.noRequests')}</p>
          ) : (
            requests.map(req => (
              <div key={req.id} className="dialog-request-item">
                <div className="dialog-request-user" onClick={() => { onOpenProfile(req.from_user_id); setIsOpen(false); }}>
                  <span className={`role-badge role-${req.from_role}`}>{t(`roles.${req.from_role}`)}</span>
                  <span className="dialog-request-username">@{req.from_username}</span>
                </div>
                <div className="dialog-request-actions">
                  <button className="accept-btn" onClick={() => handleAccept(req.id)} title={t('dialogRequests.accept')}>✓</button>
                  <button className="reject-btn" onClick={() => handleReject(req.id)} title={t('dialogRequests.reject')}>✕</button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
