// content.js - Isolated World Content Script
const DEFAULT_CONFIG = {
    enabled: true,
    blacklist: [],
    targetBitrate: 320000,
    channelMode: 'auto',
    siteProfiles: {},
    protocols: {
        killEcho: true,
        killNoise: true,
        killGain: true,
        sdpMunge: true,
        compressorKill: true,
        mediaRecorder: true,
        audioWorklet: true,
        displayMedia: true,
        encodedTransform: false,
        workletFetch: false,
        forceStereoNode: false
    }
};

function getHostName() {
    try {
        return window.location.hostname.toLowerCase();
    } catch(e) {
        return '';
    }
}

function matchDomain(hostname, domain) {
    const clean = (domain || '').trim().toLowerCase();
    return Boolean(clean && (hostname === clean || hostname.endsWith('.' + clean)));
}

function checkIsActive(config) {
    if (!config.enabled) return false;
    const hostname = getHostName();
    if (!hostname) return true;
    return !config.blacklist.some(domain => matchDomain(hostname, domain));
}

function resolveSiteProfile(siteProfiles, hostname) {
    if (!siteProfiles || !hostname) return null;
    // Prefer exact match, then longest matching parent domain
    let bestKey = null;
    Object.keys(siteProfiles).forEach(key => {
        if (matchDomain(hostname, key)) {
            if (!bestKey || key.length > bestKey.length) bestKey = key;
        }
    });
    return bestKey ? { domain: bestKey, profile: siteProfiles[bestKey] } : null;
}

function sendConfigToMainWorld() {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        const hostname = getHostName();
        const baseProtocols = Object.assign({}, DEFAULT_CONFIG.protocols, items.protocols || {});
        const matched = resolveSiteProfile(items.siteProfiles, hostname);
        const prof = matched ? matched.profile : null;

        const config = {
            enabled: items.enabled !== undefined ? items.enabled : true,
            blacklist: items.blacklist || [],
            targetBitrate: (prof && prof.targetBitrate) || items.targetBitrate || 320000,
            channelMode: (prof && prof.channelMode) || items.channelMode || 'auto',
            protocols: prof && prof.protocols
                ? Object.assign({}, baseProtocols, prof.protocols)
                : baseProtocols
        };

        const isActive = checkIsActive(config);

        // Guardar estado base del badge para combinarlo con la telemetría del mic
        baseBadgeState = !config.enabled ? 'OFF' : (!isActive ? 'EX' : (matched ? 'PRO' : 'ON'));
        pushBadgeUpdate(lastLiveStatus);

        window.postMessage({
            type: 'RAW_MIC_CONFIG_UPDATE',
            config: {
                isActive: isActive,
                targetBitrate: config.targetBitrate,
                channelMode: config.channelMode,
                profileDomain: matched ? matched.domain : null,
                protocols: config.protocols
            }
        }, '*');
    });
}

// Enviar estado inicial nada más iniciar
sendConfigToMainWorld();

// Enviar estado cada vez que se modifique en las opciones o popup
chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') {
        sendConfigToMainWorld();
    }
});

// Estado del badge y puente para consultar estado en vivo del micrófono
let baseBadgeState = 'ON';
let lastLiveStatus = null;
const pendingStatus = new Map();

function pushBadgeUpdate(status) {
    if (window !== window.top) return;
    let state = baseBadgeState;
    let tooltip = '';

    if (status && status.isActive && Array.isArray(status.tracks) && status.tracks.length > 0) {
        const t = status.tracks[0];
        const anyFilterOn = t.echoCancellation === true || t.noiseSuppression === true || t.autoGainControl === true;
        state = anyFilterOn ? 'WARN' : 'MIC';
        const parts = [];
        if (t.sampleRate) parts.push(Math.round(t.sampleRate / 1000) + ' kHz');
        if (t.channelCount) parts.push(t.channelCount + ' ch');
        if (t.echoCancellation !== undefined) parts.push('Eco ' + (t.echoCancellation ? 'ON' : 'OFF'));
        if (t.noiseSuppression !== undefined) parts.push('Ruido ' + (t.noiseSuppression ? 'ON' : 'OFF'));
        if (t.autoGainControl !== undefined) parts.push('AGC ' + (t.autoGainControl ? 'ON' : 'OFF'));
        tooltip = 'Raw Mic Enforcer — ' + (t.label || 'Micrófono') + (parts.length ? ' (' + parts.join(' · ') + ')' : '');
    }

    try {
        chrome.runtime.sendMessage({ type: 'RAW_MIC_UPDATE_BADGE', state: state, tooltip: tooltip });
    } catch(e) {}
}

window.addEventListener('message', (event) => {
    if (!event || !event.data) return;
    if (event.data.type === 'RAW_MIC_REQUEST_CONFIG') {
        sendConfigToMainWorld();
    } else if (event.data.type === 'RAW_MIC_LIVE_UPDATE' && event.data.status) {
        lastLiveStatus = event.data.status;
        pushBadgeUpdate(lastLiveStatus);
    } else if (event.data.type === 'RAW_MIC_STATUS_RESPONSE' && event.data.reqId) {
        const resolver = pendingStatus.get(event.data.reqId);
        if (resolver) {
            pendingStatus.delete(event.data.reqId);
            resolver(event.data.status);
        }
    }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'RAW_MIC_GET_STATUS') {
        if (window !== window.top) return;
        const reqId = 'st_' + Date.now() + '_' + Math.random().toString(36).slice(2);
        const timer = setTimeout(() => {
            if (pendingStatus.has(reqId)) {
                pendingStatus.delete(reqId);
                sendResponse({ tracks: [], isActive: false });
            }
        }, 300);
        pendingStatus.set(reqId, (status) => {
            clearTimeout(timer);
            sendResponse(status || { tracks: [], isActive: false });
        });
        window.postMessage({ type: 'RAW_MIC_GET_STATUS', reqId: reqId }, '*');
        return true;
    }
});
