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

let currentHostname = '';
let currentUrl = '';
let currentTabId = null;

document.addEventListener('DOMContentLoaded', () => {
    // 1. Obtener la pestaña activa
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs && tabs[0] && tabs[0].url) {
            currentTabId = tabs[0].id;
            try {
                const url = new URL(tabs[0].url);
                currentHostname = url.hostname.toLowerCase();
                currentUrl = tabs[0].url;
            } catch(e) {
                currentHostname = '';
                currentUrl = '';
            }
        }
        loadState();
        queryLiveMicStatus();
    });

    // 2. Event Listeners
    document.getElementById('masterToggle').addEventListener('change', (e) => {
        const enabled = e.target.checked;
        chrome.storage.local.set({ enabled: enabled }, () => {
            updateMasterUI(enabled);
            setTimeout(queryLiveMicStatus, 150);
        });
    });

    document.getElementById('channelModeSelect').addEventListener('change', (e) => {
        chrome.storage.local.set({ channelMode: e.target.value }, () => {
            setTimeout(queryLiveMicStatus, 150);
        });
    });

    document.getElementById('btnSiteToggle').addEventListener('click', () => {
        if (!currentHostname) return;
        chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
            let blacklist = items.blacklist || [];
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
                setTimeout(queryLiveMicStatus, 150);
            });
        });
    });

    // Acordeón
    const accordion = document.getElementById('expertAccordion');
    document.getElementById('accordionHeader').addEventListener('click', () => {
        accordion.classList.toggle('open');
    });

    // Protocolos individuales
    const protoKeys = ['killEcho', 'killNoise', 'killGain', 'sdpMunge', 'compressorKill', 'mediaRecorder', 'audioWorklet', 'displayMedia', 'encodedTransform', 'workletFetch'];
    protoKeys.forEach(key => {
        const id = 'proto' + key.charAt(0).toUpperCase() + key.slice(1);
        const input = document.getElementById(id);
        if (input) {
            input.addEventListener('change', () => {
                saveProtocols();
            });
        }
    });

    // Abrir Opciones
    document.getElementById('btnOpenOptions').addEventListener('click', () => {
        if (chrome.runtime.openOptionsPage) {
            chrome.runtime.openOptionsPage();
        } else {
            window.open(chrome.runtime.getURL('options.html'));
        }
    });
});

function loadState() {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        const enabled = items.enabled !== undefined ? items.enabled : true;
        const blacklist = items.blacklist || [];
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
        document.getElementById('protoAudioWorklet').checked = protocols.audioWorklet !== false;
        document.getElementById('protoDisplayMedia').checked = protocols.displayMedia !== false;
        document.getElementById('protoEncodedTransform').checked = !!protocols.encodedTransform;
        document.getElementById('protoWorkletFetch').checked = !!protocols.workletFetch;
    });
}

function updateMasterUI(enabled) {
    const card = document.getElementById('masterCard');
    const statusText = document.getElementById('statusText');
    if (enabled) {
        card.classList.add('active');
        statusText.textContent = 'Activo';
    } else {
        card.classList.remove('active');
        statusText.textContent = 'Desactivado';
    }
}

function updateSiteUI(blacklistArray, siteProfiles) {
    const domainEl = document.getElementById('siteDomain');
    const btn = document.getElementById('btnSiteToggle');
    const badge = document.getElementById('siteProfileBadge');
    
    if (!currentHostname || !currentUrl.startsWith('http')) {
        domainEl.textContent = 'Página del sistema';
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
        btn.textContent = 'Re-activar sitio';
        btn.classList.add('excluded');
    } else {
        btn.textContent = 'Excluir sitio';
        btn.classList.remove('excluded');
    }
}

function queryLiveMicStatus() {
    if (!currentTabId || !currentUrl.startsWith('http')) return;
    const fallbackFromWorker = () => {
        try {
            chrome.runtime.sendMessage({ type: 'RAW_MIC_QUERY_TAB_STATUS', tabId: currentTabId }, (cached) => {
                if (chrome.runtime.lastError || !cached) {
                    renderLiveMic(null);
                    return;
                }
                renderLiveMic(cached);
            });
        } catch(e) {
            renderLiveMic(null);
        }
    };
    try {
        chrome.tabs.sendMessage(currentTabId, { type: 'RAW_MIC_GET_STATUS' }, { frameId: 0 }, (resp) => {
            if (chrome.runtime.lastError || !resp || !resp.tracks || resp.tracks.length === 0) {
                fallbackFromWorker();
                return;
            }
            renderLiveMic(resp);
        });
    } catch(e) {
        fallbackFromWorker();
    }
}

function renderLiveMic(status) {
    const card = document.getElementById('liveMicCard');
    const stateEl = document.getElementById('liveMicState');
    const deviceEl = document.getElementById('liveMicDevice');
    const pillsEl = document.getElementById('liveMicPills');
    if (!card) return;

    pillsEl.innerHTML = '';
    if (!status || !status.tracks || status.tracks.length === 0) {
        card.classList.remove('live');
        stateEl.textContent = 'Inactivo';
        deviceEl.textContent = 'Sin micrófono activo en esta pestaña';
        return;
    }

    const t = status.tracks[0];
    card.classList.add('live');
    stateEl.textContent = status.tracks.length > 1 ? status.tracks.length + ' tracks' : 'En uso';
    deviceEl.textContent = t.label || 'Micrófono activo';

    const p = status.protocols || {};
    const pills = [];
    if (t.sampleRate) pills.push({ text: Math.round(t.sampleRate / 1000) + ' kHz', ok: true });
    if (t.channelCount) pills.push({ text: t.channelCount + ' ch', ok: true });
    if (t.echoCancellation !== undefined) pills.push({ text: 'Eco ' + (t.echoCancellation ? 'ON' : 'OFF'), ok: !t.echoCancellation || p.killEcho === false });
    if (t.noiseSuppression !== undefined) pills.push({ text: 'Ruido ' + (t.noiseSuppression ? 'ON' : 'OFF'), ok: !t.noiseSuppression || p.killNoise === false });
    if (t.autoGainControl !== undefined) pills.push({ text: 'AGC ' + (t.autoGainControl ? 'ON' : 'OFF'), ok: !t.autoGainControl || p.killGain === false });

    pills.forEach(p => {
        const span = document.createElement('span');
        span.className = 'mic-pill ' + (p.ok ? 'mic-pill--ok' : 'mic-pill--warn');
        span.textContent = p.text;
        pillsEl.appendChild(span);
    });
}

function saveProtocols() {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        const current = Object.assign({}, DEFAULT_CONFIG.protocols, items.protocols || {});
        const protocols = Object.assign(current, {
            killEcho: document.getElementById('protoKillEcho').checked,
            killNoise: document.getElementById('protoKillNoise').checked,
            killGain: document.getElementById('protoKillGain').checked,
            sdpMunge: document.getElementById('protoSdpMunge').checked,
            compressorKill: document.getElementById('protoCompressorKill').checked,
            mediaRecorder: document.getElementById('protoMediaRecorder').checked,
            audioWorklet: document.getElementById('protoAudioWorklet').checked,
            displayMedia: document.getElementById('protoDisplayMedia').checked,
            encodedTransform: document.getElementById('protoEncodedTransform').checked,
            workletFetch: document.getElementById('protoWorkletFetch').checked
        });
        chrome.storage.local.set({ protocols: protocols });
    });
}
