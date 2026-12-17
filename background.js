// background.js - MV3 Service Worker para el badge y tooltip en vivo
const BADGE_STYLES = {
    MIC:  { text: 'MIC',  color: '#00ff88', title: 'Raw Mic Enforcer — Micrófono puro activo' },
    WARN: { text: 'WARN', color: '#ff9f43', title: 'Raw Mic Enforcer — Micrófono activo con filtro detectado' },
    ON:   { text: 'ON',   color: '#00c864', title: 'Raw Mic Enforcer — Activo' },
    PRO:  { text: 'PRO',  color: '#00b4d8', title: 'Raw Mic Enforcer — Perfil de sitio activo' },
    EX:   { text: 'EX',   color: '#64748b', title: 'Raw Mic Enforcer — Sitio excluido' },
    OFF:  { text: 'OFF',  color: '#ff4757', title: 'Raw Mic Enforcer — Desactivado' }
};

chrome.runtime.onMessage.addListener((msg, sender) => {
    if (!msg || msg.type !== 'RAW_MIC_UPDATE_BADGE') return;
    if (!sender || !sender.tab || sender.tab.id === undefined) return;
    if (sender.frameId && sender.frameId !== 0) return;

    const style = BADGE_STYLES[msg.state] || BADGE_STYLES.OFF;
    const tabId = sender.tab.id;
    chrome.action.setBadgeText({ tabId, text: style.text });
    chrome.action.setBadgeBackgroundColor({ tabId, color: style.color });
    if (chrome.action.setBadgeTextColor) {
        chrome.action.setBadgeTextColor({ tabId, color: '#0b0f19' });
    }
    chrome.action.setTitle({ tabId, title: msg.tooltip || style.title });
});
