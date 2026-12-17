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

document.addEventListener('DOMContentLoaded', () => {
    loadOptions();

    // Navegación de Pestañas
    const tabMapping = [
        { btn: 'tabBtnGeneral', panel: 'panelGeneral' },
        { btn: 'tabBtnProfiles', panel: 'panelProfiles' },
        { btn: 'tabBtnBlacklist', panel: 'panelBlacklist' },
        { btn: 'tabBtnProtocolos', panel: 'panelProtocolos' },
        { btn: 'tabBtnAbout', panel: 'panelAbout' }
    ];

    tabMapping.forEach(tab => {
        const btnEl = document.getElementById(tab.btn);
        if (btnEl) {
            btnEl.addEventListener('click', () => {
                tabMapping.forEach(t => {
                    const b = document.getElementById(t.btn);
                    const p = document.getElementById(t.panel);
                    if (b && p) {
                        const isActive = (t.btn === tab.btn);
                        b.classList.toggle('active', isActive);
                        p.classList.toggle('active', isActive);
                    }
                });
            });
        }
    });

    // Switch Maestro
    document.getElementById('masterToggle').addEventListener('change', (e) => {
        const enabled = e.target.checked;
        chrome.storage.local.set({ enabled: enabled }, () => {
            updateMasterUI(enabled);
        });
    });

    // Agregar Dominio
    document.getElementById('btnAddDomain').addEventListener('click', addDomain);
    document.getElementById('inputDomain').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') addDomain();
    });

    // Switchees de Protocolos
    const protoKeys = ['killEcho', 'killNoise', 'killGain', 'sdpMunge', 'compressorKill', 'mediaRecorder', 'audioWorklet', 'displayMedia', 'encodedTransform', 'workletFetch', 'forceStereoNode'];
    protoKeys.forEach(key => {
        const id = 'proto' + key.charAt(0).toUpperCase() + key.slice(1);
        const input = document.getElementById(id);
        if (input) {
            input.addEventListener('change', saveProtocols);
        }
    });

    // Selector de Bitrate
    const bitrateSelect = document.getElementById('bitrateSelect');
    if (bitrateSelect) {
        bitrateSelect.addEventListener('change', (e) => {
            const val = parseInt(e.target.value, 10);
            if (!isNaN(val)) {
                chrome.storage.local.set({ targetBitrate: val });
            }
        });
    }

    // Selector de Canales del Micrófono
    const channelModeSelect = document.getElementById('channelModeSelect');
    if (channelModeSelect) {
        channelModeSelect.addEventListener('change', (e) => {
            chrome.storage.local.set({ channelMode: e.target.value });
        });
    }

    // Perfiles por Sitio
    document.getElementById('btnSaveProfile').addEventListener('click', saveSiteProfile);
    document.getElementById('profileDomain').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') saveSiteProfile();
    });
    document.getElementById('btnPresetMeet').addEventListener('click', () => {
        fillProfileForm('meet.google.com', {
            targetBitrate: '',
            channelMode: 'auto',
            protocols: { killEcho: true, killNoise: true, killGain: true, sdpMunge: false }
        });
    });
    document.getElementById('btnPresetDiscord').addEventListener('click', () => {
        fillProfileForm('discord.com', {
            targetBitrate: '320000',
            channelMode: '2',
            protocols: { killEcho: true, killNoise: true, killGain: true, sdpMunge: true }
        });
    });

    // Respaldo y Restauración
    document.getElementById('btnExportConfig').addEventListener('click', exportConfig);
    document.getElementById('btnImportConfig').addEventListener('click', () => {
        document.getElementById('importFileInput').click();
    });
    document.getElementById('importFileInput').addEventListener('change', importConfig);
    document.getElementById('btnResetDefaults').addEventListener('click', resetDefaults);

    // Sincronizar si se cambia algo desde el popup mientras Opciones está abierta
    if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local') loadOptions();
        });
    }
});

function loadOptions() {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        const enabled = items.enabled !== undefined ? items.enabled : true;
        const blacklist = items.blacklist || [];
        const targetBitrate = items.targetBitrate || 320000;
        const channelMode = items.channelMode || 'auto';
        const siteProfiles = items.siteProfiles || {};
        const protocols = Object.assign({}, DEFAULT_CONFIG.protocols, items.protocols || {});

        document.getElementById('masterToggle').checked = enabled;
        updateMasterUI(enabled);
        renderBlacklist(blacklist);
        renderProfiles(siteProfiles);
        
        const bitrateSelect = document.getElementById('bitrateSelect');
        if (bitrateSelect) bitrateSelect.value = targetBitrate.toString();

        const channelModeSelect = document.getElementById('channelModeSelect');
        if (channelModeSelect) channelModeSelect.value = channelMode;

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
        document.getElementById('protoForceStereoNode').checked = !!protocols.forceStereoNode;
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

function renderBlacklist(blacklist) {
    const listEl = document.getElementById('domainList');
    listEl.innerHTML = '';

    if (blacklist.length === 0) {
        listEl.innerHTML = '<li style="font-size: 12px; color: var(--text-muted); padding: 8px;">No hay sitios excluidos. La extensión se aplicará en todas las webs.</li>';
        return;
    }

    blacklist.forEach(domain => {
        const li = document.createElement('li');
        li.className = 'domain-item';
        
        const span = document.createElement('span');
        span.textContent = domain;

        const btnRemove = document.createElement('button');
        btnRemove.className = 'btn-remove';
        btnRemove.textContent = 'Eliminar';
        btnRemove.title = 'Eliminar de lista negra';
        btnRemove.addEventListener('click', () => removeDomain(domain));

        li.appendChild(span);
        li.appendChild(btnRemove);
        listEl.appendChild(li);
    });
}

function addDomain() {
    const input = document.getElementById('inputDomain');
    const domain = normalizeDomain(input.value);
    if (!domain) return;

    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        let blacklist = items.blacklist || [];
        if (!blacklist.includes(domain)) {
            blacklist.push(domain);
            chrome.storage.local.set({ blacklist: blacklist }, () => {
                renderBlacklist(blacklist);
                input.value = '';
            });
        }
    });
}

function removeDomain(domain) {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        let blacklist = items.blacklist || [];
        blacklist = blacklist.filter(d => d !== domain);
        chrome.storage.local.set({ blacklist: blacklist }, () => {
            renderBlacklist(blacklist);
        });
    });
}

function saveProtocols() {
    const protocols = {
        killEcho: document.getElementById('protoKillEcho').checked,
        killNoise: document.getElementById('protoKillNoise').checked,
        killGain: document.getElementById('protoKillGain').checked,
        sdpMunge: document.getElementById('protoSdpMunge').checked,
        compressorKill: document.getElementById('protoCompressorKill').checked,
        mediaRecorder: document.getElementById('protoMediaRecorder').checked,
        audioWorklet: document.getElementById('protoAudioWorklet').checked,
        displayMedia: document.getElementById('protoDisplayMedia').checked,
        encodedTransform: document.getElementById('protoEncodedTransform').checked,
        workletFetch: document.getElementById('protoWorkletFetch').checked,
        forceStereoNode: document.getElementById('protoForceStereoNode').checked
    };
    chrome.storage.local.set({ protocols: protocols });
}

function normalizeDomain(raw) {
    let domain = (raw || '').trim().toLowerCase();
    try {
        if (domain.includes('://')) domain = new URL(domain).hostname.toLowerCase();
    } catch(e) {}
    domain = domain.replace(/\/.*$/, '').replace(/:\d+$/, '').trim();
    if (!domain || domain === '__proto__' || domain === 'constructor' || domain === 'prototype') return '';
    return domain;
}

function fillProfileForm(domain, prof) {
    document.getElementById('profileDomain').value = domain || '';
    document.getElementById('profileBitrate').value = prof.targetBitrate ? String(prof.targetBitrate) : '';
    document.getElementById('profileChannelMode').value = prof.channelMode || '';
    const p = prof.protocols || {};
    document.getElementById('profileKillEcho').checked = p.killEcho !== false;
    document.getElementById('profileKillNoise').checked = p.killNoise !== false;
    document.getElementById('profileKillGain').checked = p.killGain !== false;
    document.getElementById('profileSdpMunge').checked = p.sdpMunge !== false;
}

function saveSiteProfile() {
    const domain = normalizeDomain(document.getElementById('profileDomain').value);
    if (!domain) return;

    const brVal = document.getElementById('profileBitrate').value;
    const chVal = document.getElementById('profileChannelMode').value;
    const profile = {
        protocols: {
            killEcho: document.getElementById('profileKillEcho').checked,
            killNoise: document.getElementById('profileKillNoise').checked,
            killGain: document.getElementById('profileKillGain').checked,
            sdpMunge: document.getElementById('profileSdpMunge').checked
        }
    };
    if (brVal) profile.targetBitrate = parseInt(brVal, 10);
    if (chVal) profile.channelMode = chVal;

    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        const siteProfiles = Object.assign({}, items.siteProfiles || {});
        siteProfiles[domain] = profile;
        chrome.storage.local.set({ siteProfiles: siteProfiles }, () => {
            renderProfiles(siteProfiles);
            document.getElementById('profileDomain').value = '';
        });
    });
}

function removeSiteProfile(domain) {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        const siteProfiles = Object.assign({}, items.siteProfiles || {});
        delete siteProfiles[domain];
        chrome.storage.local.set({ siteProfiles: siteProfiles }, () => {
            renderProfiles(siteProfiles);
        });
    });
}

function renderProfiles(siteProfiles) {
    const listEl = document.getElementById('profileList');
    if (!listEl) return;
    listEl.innerHTML = '';

    const domains = Object.keys(siteProfiles || {});
    if (domains.length === 0) {
        listEl.innerHTML = '<li style="font-size: 12px; color: var(--text-muted); padding: 8px;">No hay perfiles por sitio. Todas las webs usan la configuración global.</li>';
        return;
    }

    domains.sort().forEach(domain => {
        const prof = siteProfiles[domain];
        const li = document.createElement('li');
        li.className = 'domain-item';

        const info = document.createElement('div');
        const title = document.createElement('div');
        title.textContent = domain;
        title.style.fontWeight = '600';

        const parts = [];
        if (prof.targetBitrate) parts.push((prof.targetBitrate / 1000) + ' kbps');
        if (prof.channelMode) parts.push(prof.channelMode === '1' ? 'Mono' : prof.channelMode === '2' ? 'Estéreo' : 'Auto');
        if (prof.protocols) {
            parts.push('SDP ' + (prof.protocols.sdpMunge !== false ? 'ON' : 'OFF'));
        }
        const sub = document.createElement('div');
        sub.style.fontSize = '11px';
        sub.style.color = 'var(--text-muted)';
        sub.textContent = parts.join(' · ') || 'Personalizado';

        info.appendChild(title);
        info.appendChild(sub);

        const actions = document.createElement('div');
        actions.style.display = 'flex';
        actions.style.gap = '10px';

        const btnEdit = document.createElement('button');
        btnEdit.className = 'btn-link';
        btnEdit.textContent = 'Editar';
        btnEdit.addEventListener('click', () => fillProfileForm(domain, prof));

        const btnRemove = document.createElement('button');
        btnRemove.className = 'btn-remove';
        btnRemove.textContent = 'Eliminar';
        btnRemove.addEventListener('click', () => removeSiteProfile(domain));

        actions.appendChild(btnEdit);
        actions.appendChild(btnRemove);
        li.appendChild(info);
        li.appendChild(actions);
        listEl.appendChild(li);
    });
}

function setBackupStatus(msg, isError) {
    const el = document.getElementById('backupStatus');
    if (!el) return;
    el.textContent = msg;
    el.style.color = isError ? 'var(--accent-red)' : 'var(--accent-green)';
}

function exportConfig() {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        const data = {
            enabled: items.enabled !== undefined ? items.enabled : true,
            blacklist: items.blacklist || [],
            targetBitrate: items.targetBitrate || 320000,
            channelMode: items.channelMode || 'auto',
            siteProfiles: items.siteProfiles || {},
            protocols: Object.assign({}, DEFAULT_CONFIG.protocols, items.protocols || {})
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'raw-mic-enforcer-config.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setBackupStatus('Configuración exportada correctamente.', false);
    });
}

function sanitizeImportedProtocols(raw) {
    const out = Object.assign({}, DEFAULT_CONFIG.protocols);
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(DEFAULT_CONFIG.protocols).forEach(k => {
        if (typeof raw[k] === 'boolean') out[k] = raw[k];
    });
    return out;
}

function sanitizeImportedProfiles(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const validBitrates = [64000, 128000, 192000, 320000];
    const validChannels = ['auto', '1', '2'];
    Object.keys(raw).forEach(key => {
        const domain = normalizeDomain(key);
        const prof = raw[key];
        if (!domain || !prof || typeof prof !== 'object' || Array.isArray(prof)) return;
        const cleanProf = { protocols: {} };
        if (validBitrates.includes(prof.targetBitrate)) cleanProf.targetBitrate = prof.targetBitrate;
        if (validChannels.includes(prof.channelMode)) cleanProf.channelMode = prof.channelMode;
        if (prof.protocols && typeof prof.protocols === 'object') {
            ['killEcho', 'killNoise', 'killGain', 'sdpMunge'].forEach(k => {
                if (typeof prof.protocols[k] === 'boolean') cleanProf.protocols[k] = prof.protocols[k];
            });
        }
        out[domain] = cleanProf;
    });
    return out;
}

function importConfig(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const parsed = JSON.parse(reader.result);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('JSON inválido');
            const sanitized = {
                enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
                blacklist: Array.isArray(parsed.blacklist)
                    ? Array.from(new Set(parsed.blacklist.map(normalizeDomain).filter(Boolean)))
                    : [],
                targetBitrate: [64000, 128000, 192000, 320000].includes(parsed.targetBitrate) ? parsed.targetBitrate : 320000,
                channelMode: ['auto', '1', '2'].includes(parsed.channelMode) ? parsed.channelMode : 'auto',
                siteProfiles: sanitizeImportedProfiles(parsed.siteProfiles),
                protocols: sanitizeImportedProtocols(parsed.protocols)
            };
            chrome.storage.local.set(sanitized, () => {
                loadOptions();
                setBackupStatus('Configuración importada correctamente.', false);
            });
        } catch(err) {
            setBackupStatus('Error al importar: archivo JSON inválido.', true);
        }
        e.target.value = '';
    };
    reader.readAsText(file);
}

function resetDefaults() {
    chrome.storage.local.set(DEFAULT_CONFIG, () => {
        loadOptions();
        setBackupStatus('Valores por defecto restaurados.', false);
    });
}
