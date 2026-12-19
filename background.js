// background.js - MV3 Service Worker (v3.0.0)
// Persiste estado por pestaña en chrome.storage.session para sobrevivir suspensiones del SW.
'use strict';

function msg(key, fallback) {
    try {
        if (chrome.i18n && typeof chrome.i18n.getMessage === 'function') {
            const s = chrome.i18n.getMessage(key);
            if (s) return s;
        }
    } catch(e) {}
    return fallback;
}

function getBadgeStyle(state) {
    const map = {
        MIC:  { text: 'MIC',  color: '#00ff88', title: msg('badgeTitleMic', 'Raw Mic Enforcer — Micrófono puro activo') },
        WARN: { text: 'WARN', color: '#ff9f43', title: msg('badgeTitleWarn', 'Raw Mic Enforcer — Micrófono activo con filtro detectado') },
        ON:   { text: 'ON',   color: '#00c864', title: msg('badgeTitleOn', 'Raw Mic Enforcer — Activo') },
        PRO:  { text: 'PRO',  color: '#00b4d8', title: msg('badgeTitlePro', 'Raw Mic Enforcer — Perfil de sitio activo') },
        EX:   { text: 'EX',   color: '#64748b', title: msg('badgeTitleEx', 'Raw Mic Enforcer — Sitio excluido') },
        OFF:  { text: 'OFF',  color: '#ff4757', title: msg('badgeTitleOff', 'Raw Mic Enforcer — Desactivado') }
    };
    return map[state] || map.OFF;
}

const SESSION_KEY = 'rawMicTabStates';
let tabStates = Object.create(null);
let hydrated = false;
let hydratePromise = null;
let opQueue = Promise.resolve();

function hasSessionStorage() {
    return Boolean(chrome.storage && chrome.storage.session && typeof chrome.storage.session.get === 'function');
}

function ensureHydrated() {
    if (hydrated) return Promise.resolve();
    if (hydratePromise) return hydratePromise;
    if (!hasSessionStorage()) {
        hydrated = true;
        return Promise.resolve();
    }
    hydratePromise = new Promise((resolve) => {
        try {
            chrome.storage.session.get(SESSION_KEY, (data) => {
                if (!chrome.runtime || !chrome.runtime.lastError) {
                    const stored = data && data[SESSION_KEY];
                    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
                        tabStates = Object.assign(Object.create(null), stored);
                    }
                }
                hydrated = true;
                resolve();
            });
        } catch(e) {
            hydrated = true;
            resolve();
        }
    });
    return hydratePromise;
}

function persistStates() {
    if (!hasSessionStorage()) return;
    try {
        const plain = Object.assign({}, tabStates);
        chrome.storage.session.set({ [SESSION_KEY]: plain }, () => {
            void (chrome.runtime && chrome.runtime.lastError);
        });
    } catch(e) {}
}

function enqueue(fn) {
    opQueue = opQueue.then(() => ensureHydrated()).then(fn).catch(() => {});
    return opQueue;
}

function safeActionCall(fn, args) {
    try {
        const res = fn(args);
        if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch(e) {}
}

function renderTabBadge(tabId) {
    const key = String(tabId);
    const entry = tabStates[key];
    if (!entry) return;

    let state = entry.baseState || 'ON';
    let tooltip = '';

    let activeFrameStatus = null;
    const frames = entry.frames || {};
    const frameIds = Object.keys(frames);
    for (let i = 0; i < frameIds.length; i++) {
        const st = frames[frameIds[i]];
        if (st && Array.isArray(st.tracks) && st.tracks.length > 0) {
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
        if (t.echoCancellation !== undefined) parts.push(msg('pillEcho', 'Eco') + ' ' + (t.echoCancellation ? 'ON' : 'OFF'));
        if (t.noiseSuppression !== undefined) parts.push(msg('pillNoise', 'Ruido') + ' ' + (t.noiseSuppression ? 'ON' : 'OFF'));
        if (t.autoGainControl !== undefined) parts.push('AGC ' + (t.autoGainControl ? 'ON' : 'OFF'));
        tooltip = 'Raw Mic Enforcer — ' + (t.label || msg('defaultMicLabel', 'Micrófono')) + (parts.length ? ' (' + parts.join(' · ') + ')' : '');
    }

    const style = getBadgeStyle(state);
    safeActionCall(chrome.action.setBadgeText.bind(chrome.action), { tabId, text: style.text });
    safeActionCall(chrome.action.setBadgeBackgroundColor.bind(chrome.action), { tabId, color: style.color });
    if (chrome.action.setBadgeTextColor) {
        safeActionCall(chrome.action.setBadgeTextColor.bind(chrome.action), { tabId, color: '#0b0f19' });
    }
    safeActionCall(chrome.action.setTitle.bind(chrome.action), { tabId, title: tooltip || style.title });
}

if (chrome.runtime && chrome.runtime.onInstalled) {
    chrome.runtime.onInstalled.addListener((details) => {
        if (details && details.reason === 'update' && chrome.storage && chrome.storage.local) {
            const VALID_PROTOS = ['killEcho', 'killNoise', 'killGain', 'sdpMunge', 'compressorKill', 'mediaRecorder', 'displayMedia', 'forceStereoNode'];
            chrome.storage.local.get('protocols', (data) => {
                if (chrome.runtime.lastError || !data || !data.protocols || typeof data.protocols !== 'object') return;
                const clean = {};
                let changed = false;
                Object.keys(data.protocols).forEach(k => {
                    if (VALID_PROTOS.includes(k) && typeof data.protocols[k] === 'boolean') clean[k] = data.protocols[k];
                    else changed = true;
                });
                if (changed) chrome.storage.local.set({ protocols: clean });
            });
        }
    });
}

if (chrome.tabs && chrome.tabs.onRemoved) {
    chrome.tabs.onRemoved.addListener((tabId) => {
        enqueue(() => {
            delete tabStates[String(tabId)];
            persistStates();
        });
    });
}

if (chrome.tabs && chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
        if (changeInfo && typeof changeInfo.url === 'string' && !/^https?:/i.test(changeInfo.url)) {
            enqueue(() => {
                delete tabStates[String(tabId)];
                persistStates();
            });
        }
    });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message !== 'object') return;

    if (message.type === 'RAW_MIC_GET_TOP_HOST') {
        let hostname = '';
        try {
            if (sender && sender.tab && typeof sender.tab.url === 'string') {
                hostname = new URL(sender.tab.url).hostname.toLowerCase();
            }
        } catch(e) {}
        sendResponse({ hostname: hostname });
        return;
    }

    if (message.type === 'RAW_MIC_UPDATE_BADGE') {
        if (!sender || !sender.tab || sender.tab.id === undefined) return;
        const tabId = sender.tab.id;
        const frameId = String(sender.frameId || 0);

        enqueue(() => {
            const key = String(tabId);
            let entry = tabStates[key];
            if (!entry) {
                entry = { baseState: 'ON', frames: {} };
                tabStates[key] = entry;
            }
            if (!entry.frames || typeof entry.frames !== 'object') {
                entry.frames = {};
            }
            if (frameId === '0') {
                if (message.resetFrames) {
                    entry.frames = {};
                    entry.lastCapture = null;
                }
                if (message.baseState) {
                    entry.baseState = message.baseState;
                }
            }
            if (message.liveStatus) {
                if (Array.isArray(message.liveStatus.tracks) && message.liveStatus.tracks.length > 0) {
                    entry.frames[frameId] = message.liveStatus;
                } else {
                    delete entry.frames[frameId];
                    if (message.liveStatus.lastCapture) {
                        entry.lastCapture = {
                            isActive: message.liveStatus.isActive,
                            protocols: message.liveStatus.protocols,
                            recording: message.liveStatus.recording || null,
                            lastCapture: message.liveStatus.lastCapture,
                            tracks: []
                        };
                    }
                }
            }
            persistStates();
            renderTabBadge(tabId);
        });
        return;
    }

    if (message.type === 'RAW_MIC_QUERY_TAB_STATUS' && message.tabId !== undefined) {
        const key = String(message.tabId);
        enqueue(() => {
            const entry = tabStates[key];
            if (entry && entry.frames) {
                const fids = Object.keys(entry.frames);
                for (let i = 0; i < fids.length; i++) {
                    const st = entry.frames[fids[i]];
                    if (st && Array.isArray(st.tracks) && st.tracks.length > 0) {
                        sendResponse(st);
                        return;
                    }
                }
            }
            if (entry && entry.lastCapture) {
                sendResponse(entry.lastCapture);
                return;
            }
            sendResponse(null);
        });
        return true;
    }
});
