// background.js - MV3 Service Worker para badge, tooltip y estado en vivo por pestaña
const BADGE_STYLES = {
    MIC:  { text: 'MIC',  color: '#00ff88', title: 'Raw Mic Enforcer — Micrófono puro activo' },
    WARN: { text: 'WARN', color: '#ff9f43', title: 'Raw Mic Enforcer — Micrófono activo con filtro detectado' },
    ON:   { text: 'ON',   color: '#00c864', title: 'Raw Mic Enforcer — Activo' },
    PRO:  { text: 'PRO',  color: '#00b4d8', title: 'Raw Mic Enforcer — Perfil de sitio activo' },
    EX:   { text: 'EX',   color: '#64748b', title: 'Raw Mic Enforcer — Sitio excluido' },
    OFF:  { text: 'OFF',  color: '#ff4757', title: 'Raw Mic Enforcer — Desactivado' }
};

// Estado en memoria por pestaña (soporta mic tanto en top-frame como en iframes embebidos)
const tabStates = new Map();

function renderTabBadge(tabId) {
    const entry = tabStates.get(tabId);
    if (!entry) return;

    let state = entry.baseState || 'ON';
    let tooltip = '';

    // Buscar cualquier frame de la pestaña con tracks de mic activos
    let activeFrameStatus = null;
    for (const st of entry.frames.values()) {
        if (st && st.tracks && st.tracks.length > 0) {
            activeFrameStatus = st;
            break;
        }
    }

    if (activeFrameStatus && activeFrameStatus.isActive) {
        const t = activeFrameStatus.tracks[0];
        const p = activeFrameStatus.protocols || {};
        const anyWantedFilterOn =
            (p.killEcho !== false && t.echoCancellation === true) ||
            (p.killNoise !== false && t.noiseSuppression === true) ||
            (p.killGain !== false && t.autoGainControl === true);
        state = anyWantedFilterOn ? 'WARN' : 'MIC';
        const parts = [];
        if (t.sampleRate) parts.push(Math.round(t.sampleRate / 1000) + ' kHz');
        if (t.channelCount) parts.push(t.channelCount + ' ch');
        if (t.echoCancellation !== undefined) parts.push('Eco ' + (t.echoCancellation ? 'ON' : 'OFF'));
        if (t.noiseSuppression !== undefined) parts.push('Ruido ' + (t.noiseSuppression ? 'ON' : 'OFF'));
        if (t.autoGainControl !== undefined) parts.push('AGC ' + (t.autoGainControl ? 'ON' : 'OFF'));
        tooltip = 'Raw Mic Enforcer — ' + (t.label || 'Micrófono') + (parts.length ? ' (' + parts.join(' · ') + ')' : '');
    }

    const style = BADGE_STYLES[state] || BADGE_STYLES.OFF;
    chrome.action.setBadgeText({ tabId, text: style.text });
    chrome.action.setBadgeBackgroundColor({ tabId, color: style.color });
    if (chrome.action.setBadgeTextColor) {
        chrome.action.setBadgeTextColor({ tabId, color: '#0b0f19' });
    }
    chrome.action.setTitle({ tabId, title: tooltip || style.title });
}

chrome.tabs.onRemoved.addListener((tabId) => {
    tabStates.delete(tabId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg) return;

    if (msg.type === 'RAW_MIC_UPDATE_BADGE') {
        if (!sender || !sender.tab || sender.tab.id === undefined) return;
        const tabId = sender.tab.id;
        const frameId = sender.frameId || 0;
        let entry = tabStates.get(tabId);
        if (!entry) {
            entry = { baseState: 'ON', frames: new Map() };
            tabStates.set(tabId, entry);
        }
        if (frameId === 0) {
            if (msg.resetFrames) {
                entry.frames.clear();
            }
            if (msg.baseState) {
                entry.baseState = msg.baseState;
            }
        }
        if (msg.liveStatus) {
            if (msg.liveStatus.tracks && msg.liveStatus.tracks.length > 0) {
                entry.frames.set(frameId, msg.liveStatus);
            } else {
                entry.frames.delete(frameId);
            }
        }
        renderTabBadge(tabId);
        return;
    }

    if (msg.type === 'RAW_MIC_QUERY_TAB_STATUS' && msg.tabId !== undefined) {
        const entry = tabStates.get(msg.tabId);
        if (entry) {
            for (const st of entry.frames.values()) {
                if (st && st.tracks && st.tracks.length > 0) {
                    sendResponse(st);
                    return;
                }
            }
        }
        sendResponse(null);
    }
});
