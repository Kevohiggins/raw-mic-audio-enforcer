// background.js - MV3 Service Worker para el badge del ícono
const BADGE_STYLES = {
    ON:  { text: 'ON',  color: '#00c864' },
    PRO: { text: 'PRO', color: '#00b4d8' },
    EX:  { text: 'EX',  color: '#64748b' },
    OFF: { text: 'OFF', color: '#ff4757' }
};

chrome.runtime.onMessage.addListener((msg, sender) => {
    if (!msg || msg.type !== 'RAW_MIC_UPDATE_BADGE') return;
    if (!sender || !sender.tab || sender.tab.id === undefined) return;
    // Ignorar subframes para no pisar el badge de la pestaña principal
    if (sender.frameId && sender.frameId !== 0) return;

    const style = BADGE_STYLES[msg.state] || BADGE_STYLES.OFF;
    const tabId = sender.tab.id;
    chrome.action.setBadgeText({ tabId, text: style.text });
    chrome.action.setBadgeBackgroundColor({ tabId, color: style.color });
    if (chrome.action.setBadgeTextColor) {
        chrome.action.setBadgeTextColor({ tabId, color: '#0b0f19' });
    }
});
