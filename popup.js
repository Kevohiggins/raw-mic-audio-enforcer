// popup.js - Popup UI controller (v3.0.0)
'use strict';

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
        displayMedia: true,
        forceStereoNode: false
    }
};

const PROTO_KEYS = [
    'killEcho', 'killNoise', 'killGain', 'sdpMunge',
    'compressorKill', 'mediaRecorder', 'displayMedia', 'forceStereoNode'
];

let currentHostname = '';
let currentUrl = '';
let currentTabId = null;

function tr(key, fallback) {
    return typeof t === 'function' ? t(key, fallback) : fallback;
}

document.addEventListener('DOMContentLoaded', () => {
    if (typeof applyI18n === 'function') applyI18n();

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (!chrome.runtime.lastError && tabs && tabs[0]) {
            currentTabId = tabs[0].id;
            if (tabs[0].url) {
                try {
                    const url = new URL(tabs[0].url);
                    currentHostname = url.hostname.toLowerCase();
                    currentUrl = tabs[0].url;
                } catch(e) {
                    currentHostname = '';
                    currentUrl = '';
                }
            }
        }
        loadState();
        queryLiveMicStatus();
    });

    document.getElementById('masterToggle').addEventListener('change', (e) => {
        const enabled = e.target.checked;
        chrome.storage.local.set({ enabled: enabled }, () => {
            updateMasterUI(enabled);
            setTimeout(queryLiveMicStatus, 180);
        });
    });

    document.getElementById('channelModeSelect').addEventListener('change', (e) => {
        chrome.storage.local.set({ channelMode: e.target.value }, () => {
            setTimeout(queryLiveMicStatus, 180);
        });
    });

    document.getElementById('btnSiteToggle').addEventListener('click', () => {
        if (!currentHostname) return;
        chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
            if (chrome.runtime.lastError) return;
            let blacklist = Array.isArray(items.blacklist) ? items.blacklist : [];
            const siteProfiles = items.siteProfiles || {};
            const isMatching = (d) => {
                const clean = (d || '').trim().toLowerCase();
                return Boolean(clean && (currentHostname === clean || currentHostname.endsWith('.' + clean)));
            };
            if (blacklist.some(isMatching)) {
                blacklist = blacklist.filter(d => !isMatching(d));
            } else {
                blacklist.push(currentHostname);
            }
            chrome.storage.local.set({ blacklist: blacklist }, () => {
                updateSiteUI(blacklist, siteProfiles);
                setTimeout(queryLiveMicStatus, 180);
            });
        });
    });

    const accordion = document.getElementById('expertAccordion');
    const accordionHeader = document.getElementById('accordionHeader');
    accordionHeader.addEventListener('click', () => {
        const isOpen = accordion.classList.toggle('open');
        accordionHeader.setAttribute('aria-expanded', String(isOpen));
    });

    PROTO_KEYS.forEach(key => {
        const id = 'proto' + key.charAt(0).toUpperCase() + key.slice(1);
        const input = document.getElementById(id);
        if (input) {
            input.addEventListener('change', () => {
                saveProtocols();
                setTimeout(queryLiveMicStatus, 180);
            });
        }
    });

    document.getElementById('btnOpenOptions').addEventListener('click', () => {
        if (chrome.runtime.openOptionsPage) {
            chrome.runtime.openOptionsPage();
        } else {
            window.open(chrome.runtime.getURL('options.html'));
        }
    });

    if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local') loadState();
        });
    }
});

function loadState() {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        if (chrome.runtime.lastError) return;
        const enabled = items.enabled !== undefined ? items.enabled : true;
        const blacklist = Array.isArray(items.blacklist) ? items.blacklist : [];
        const protocols = Object.assign({}, DEFAULT_CONFIG.protocols, items.protocols || {});
        const channelMode = items.channelMode || 'auto';
        const siteProfiles = items.siteProfiles || {};

        document.getElementById('masterToggle').checked = enabled;
        document.getElementById('channelModeSelect').value = channelMode;
        updateMasterUI(enabled);
        updateSiteUI(blacklist, siteProfiles);

        document.getElementById('protoKillEcho').checked = protocols.killEcho !== false;
        document.getElementById('protoKillNoise').checked = protocols.killNoise !== false;
        document.getElementById('protoKillGain').checked = protocols.killGain !== false;
        document.getElementById('protoSdpMunge').checked = !!protocols.sdpMunge;
        document.getElementById('protoCompressorKill').checked = !!protocols.compressorKill;
        document.getElementById('protoMediaRecorder').checked = !!protocols.mediaRecorder;
        document.getElementById('protoDisplayMedia').checked = protocols.displayMedia !== false;
        document.getElementById('protoForceStereoNode').checked = !!protocols.forceStereoNode;
    });
}

function updateMasterUI(enabled) {
    const card = document.getElementById('masterCard');
    const statusText = document.getElementById('statusText');
    if (enabled) {
        card.classList.add('active');
        statusText.textContent = tr('statusActive', 'Activo');
    } else {
        card.classList.remove('active');
        statusText.textContent = tr('statusInactive', 'Desactivado');
    }
}

function updateSiteUI(blacklistArray, siteProfiles) {
    const domainEl = document.getElementById('siteDomain');
    const btn = document.getElementById('btnSiteToggle');
    const badge = document.getElementById('siteProfileBadge');

    if (!currentHostname || !currentUrl.startsWith('http')) {
        domainEl.textContent = tr('systemPage', 'Página del sistema');
        btn.style.display = 'none';
        if (badge) badge.hidden = true;
        return;
    }

    btn.style.display = 'block';
    domainEl.textContent = currentHostname;

    const checkList = blacklistArray || [];
    const isExcluded = checkList.some(d => {
        const clean = (d || '').trim().toLowerCase();
        return clean && (currentHostname === clean || currentHostname.endsWith('.' + clean));
    });

    const profiles = siteProfiles || {};
    const hasProfile = Object.keys(profiles).some(d => {
        const clean = d.trim().toLowerCase();
        return clean && (currentHostname === clean || currentHostname.endsWith('.' + clean));
    });
    if (badge) badge.hidden = !hasProfile;

    if (isExcluded) {
        btn.textContent = tr('btnReenableSite', 'Re-activar sitio');
        btn.classList.add('excluded');
    } else {
        btn.textContent = tr('btnExcludeSite', 'Excluir sitio');
        btn.classList.remove('excluded');
    }
}

function queryLiveMicStatus() {
    if (!currentTabId || !currentUrl.startsWith('http')) return;
    const fallbackFromWorker = (tabDisconnected) => {
        try {
            chrome.runtime.sendMessage({ type: 'RAW_MIC_QUERY_TAB_STATUS', tabId: currentTabId }, (cached) => {
                if (!chrome.runtime.lastError && cached && ((cached.tracks && cached.tracks.length > 0) || cached.lastCapture)) {
                    renderLiveMic(cached);
                    return;
                }
                renderLiveMic(tabDisconnected ? { needsReload: true } : null);
            });
        } catch(e) {
            renderLiveMic(tabDisconnected ? { needsReload: true } : null);
        }
    };
    try {
        chrome.tabs.sendMessage(currentTabId, { type: 'RAW_MIC_GET_STATUS' }, { frameId: 0 }, (resp) => {
            if (chrome.runtime.lastError) {
                fallbackFromWorker(true);
                return;
            }
            if (!resp || ((!resp.tracks || resp.tracks.length === 0) && !resp.lastCapture)) {
                fallbackFromWorker(false);
                return;
            }
            renderLiveMic(resp);
        });
    } catch(e) {
        fallbackFromWorker(true);
    }
}

function buildTrackPills(info, status) {
    const p = (status && status.protocols) || {};
    const enforceOn = !status || status.isActive !== false;
    const pills = [];
    if (info.sampleRate) pills.push({ text: Math.round(info.sampleRate / 1000) + ' kHz', kind: 'ok' });
    if (info.channelCount) pills.push({ text: info.channelCount + ' ch', kind: 'ok' });
    if (info.echoCancellation !== undefined) {
        pills.push({ text: tr('pillEcho', 'Eco') + ' ' + (info.echoCancellation ? 'ON' : 'OFF'), kind: !enforceOn ? 'muted' : ((!info.echoCancellation || p.killEcho === false) ? 'ok' : 'warn') });
    }
    if (info.noiseSuppression !== undefined) {
        pills.push({ text: tr('pillNoise', 'Ruido') + ' ' + (info.noiseSuppression ? 'ON' : 'OFF'), kind: !enforceOn ? 'muted' : ((!info.noiseSuppression || p.killNoise === false) ? 'ok' : 'warn') });
    }
    if (info.autoGainControl !== undefined) {
        pills.push({ text: 'AGC ' + (info.autoGainControl ? 'ON' : 'OFF'), kind: !enforceOn ? 'muted' : ((!info.autoGainControl || p.killGain === false) ? 'ok' : 'warn') });
    }
    const rec = info.recording || (status && status.recording);
    if (rec && rec.bitrate) {
        pills.push({
            text: 'REC ' + Math.round(rec.bitrate / 1000) + 'k',
            kind: enforceOn ? 'ok' : 'muted',
            title: tr('pillRecTitle', 'Grabación interceptada en alta calidad') + (rec.api ? ' (' + rec.api + (rec.mimeType ? ' · ' + rec.mimeType : '') + ')' : '')
        });
    }
    if (info.hasAppWorklet || (status && status.hasAppWorklet)) {
        pills.push({
            text: tr('pillAppDsp', 'DSP web'),
            kind: 'info',
            title: tr('pillAppDspTitle', 'Esta web cargó un procesador AudioWorklet propio sobre el mic. Desactivá también los filtros internos de la app.')
        });
    }
    return pills;
}

function renderLiveMic(status) {
    const card = document.getElementById('liveMicCard');
    const stateEl = document.getElementById('liveMicState');
    const deviceEl = document.getElementById('liveMicDevice');
    const pillsEl = document.getElementById('liveMicPills');
    if (!card) return;

    pillsEl.innerHTML = '';
    card.classList.remove('live', 'recent', 'needs-reload');

    if (status && status.needsReload) {
        card.classList.add('needs-reload');
        stateEl.textContent = tr('liveMicReloadState', 'Recargar');
        deviceEl.textContent = tr('liveMicReloadHint', 'Recargá esta pestaña (F5) para activar la extensión');
        return;
    }

    const hasLive = Boolean(status && status.tracks && status.tracks.length > 0);
    const recent = !hasLive && status && status.lastCapture ? status.lastCapture : null;

    if (!hasLive && !recent) {
        stateEl.textContent = tr('liveMicInactive', 'Inactivo');
        deviceEl.textContent = tr('liveMicEmpty', 'Sin micrófono activo en esta pestaña');
        return;
    }

    let info;
    if (hasLive) {
        info = status.tracks[0];
        card.classList.add('live');
        if (status.recording && status.recording.active) {
            stateEl.textContent = tr('liveMicRecording', 'Grabando');
        } else {
            stateEl.textContent = status.tracks.length > 1
                ? status.tracks.length + ' ' + tr('liveMicTracksSuffix', 'tracks')
                : tr('liveMicInUse', 'En uso');
        }
    } else {
        info = recent;
        card.classList.add('recent');
        stateEl.textContent = tr('liveMicRecent', 'Última captura');
    }
    deviceEl.textContent = info.label || tr('defaultMicLabel', 'Micrófono activo');

    const pills = buildTrackPills(info, status);
    pills.forEach(item => {
        const span = document.createElement('span');
        span.className = 'mic-pill mic-pill--' + item.kind;
        span.textContent = item.text;
        if (item.title) span.title = item.title;
        pillsEl.appendChild(span);
    });
}

function saveProtocols() {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        if (chrome.runtime.lastError) return;
        const current = Object.assign({}, DEFAULT_CONFIG.protocols, items.protocols || {});
        const protocols = Object.assign(current, {
            killEcho: document.getElementById('protoKillEcho').checked,
            killNoise: document.getElementById('protoKillNoise').checked,
            killGain: document.getElementById('protoKillGain').checked,
            sdpMunge: document.getElementById('protoSdpMunge').checked,
            compressorKill: document.getElementById('protoCompressorKill').checked,
            mediaRecorder: document.getElementById('protoMediaRecorder').checked,
            displayMedia: document.getElementById('protoDisplayMedia').checked,
            forceStereoNode: document.getElementById('protoForceStereoNode').checked
        });
        chrome.storage.local.set({ protocols: protocols });
    });
}
