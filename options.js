// options.js - Options page controller (v3.0.0)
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

function tr(key, fallback) {
    return typeof t === 'function' ? t(key, fallback) : fallback;
}

document.addEventListener('DOMContentLoaded', () => {
    if (typeof applyI18n === 'function') applyI18n();
    loadOptions();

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
                tabMapping.forEach(tb => {
                    const b = document.getElementById(tb.btn);
                    const p = document.getElementById(tb.panel);
                    if (b && p) {
                        const isActive = (tb.btn === tab.btn);
                        b.classList.toggle('active', isActive);
                        p.classList.toggle('active', isActive);
                    }
                });
            });
        }
    });

    document.getElementById('masterToggle').addEventListener('change', (e) => {
        const enabled = e.target.checked;
        chrome.storage.local.set({ enabled: enabled }, () => {
            updateMasterUI(enabled);
        });
    });

    document.getElementById('btnAddDomain').addEventListener('click', addDomain);
    document.getElementById('inputDomain').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addDomain();
    });

    PROTO_KEYS.forEach(key => {
        const id = 'proto' + key.charAt(0).toUpperCase() + key.slice(1);
        const input = document.getElementById(id);
        if (input) {
            input.addEventListener('change', saveProtocols);
        }
    });

    const bitrateSelect = document.getElementById('bitrateSelect');
    if (bitrateSelect) {
        bitrateSelect.addEventListener('change', (e) => {
            const val = parseInt(e.target.value, 10);
            if (!isNaN(val)) {
                chrome.storage.local.set({ targetBitrate: val });
            }
        });
    }

    const channelModeSelect = document.getElementById('channelModeSelect');
    if (channelModeSelect) {
        channelModeSelect.addEventListener('change', (e) => {
            chrome.storage.local.set({ channelMode: e.target.value });
        });
    }

    document.getElementById('btnSaveProfile').addEventListener('click', saveSiteProfile);
    document.getElementById('profileDomain').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveSiteProfile();
    });
    document.getElementById('btnPresetMeet').addEventListener('click', () => {
        fillProfileForm('meet.google.com', {
            targetBitrate: '',
            channelMode: 'auto',
            protocols: { killEcho: true, killNoise: true, killGain: true, sdpMunge: false }
        });
        setProfileStatus(tr('profilePresetLoaded', 'Preset cargado — hacé clic en Guardar Perfil para aplicarlo.'));
    });
    document.getElementById('btnPresetDiscord').addEventListener('click', () => {
        fillProfileForm('discord.com', {
            targetBitrate: '320000',
            channelMode: '2',
            protocols: { killEcho: true, killNoise: true, killGain: true, sdpMunge: true }
        });
        setProfileStatus(tr('profilePresetLoaded', 'Preset cargado — hacé clic en Guardar Perfil para aplicarlo.'));
    });

    document.getElementById('btnExportConfig').addEventListener('click', exportConfig);
    document.getElementById('btnImportConfig').addEventListener('click', () => {
        document.getElementById('importFileInput').click();
    });
    document.getElementById('importFileInput').addEventListener('change', importConfig);
    document.getElementById('btnResetDefaults').addEventListener('click', resetDefaults);

    if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local') loadOptions();
        });
    }
});

function loadOptions() {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        if (chrome.runtime && chrome.runtime.lastError) return;
        const enabled = items.enabled !== undefined ? items.enabled : true;
        const blacklist = Array.isArray(items.blacklist) ? items.blacklist : [];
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

function renderBlacklist(blacklist) {
    const listEl = document.getElementById('domainList');
    listEl.innerHTML = '';

    if (blacklist.length === 0) {
        const empty = document.createElement('li');
        empty.style.cssText = 'font-size: 12px; color: var(--text-muted); padding: 8px;';
        empty.textContent = tr('blacklistEmpty', 'No hay sitios excluidos. La extensión se aplicará en todas las webs.');
        listEl.appendChild(empty);
        return;
    }

    blacklist.forEach(domain => {
        const li = document.createElement('li');
        li.className = 'domain-item';

        const span = document.createElement('span');
        span.textContent = domain;

        const btnRemove = document.createElement('button');
        btnRemove.type = 'button';
        btnRemove.className = 'btn-remove';
        btnRemove.textContent = tr('btnRemove', 'Eliminar');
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
        if (chrome.runtime && chrome.runtime.lastError) return;
        const blacklist = Array.isArray(items.blacklist) ? items.blacklist.slice() : [];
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
        if (chrome.runtime && chrome.runtime.lastError) return;
        const blacklist = (Array.isArray(items.blacklist) ? items.blacklist : []).filter(d => d !== domain);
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
        displayMedia: document.getElementById('protoDisplayMedia').checked,
        forceStereoNode: document.getElementById('protoForceStereoNode').checked
    };
    chrome.storage.local.set({ protocols: protocols });
}

function normalizeDomain(raw) {
    let domain = (raw || '').trim().toLowerCase();
    try {
        if (domain.includes('://')) domain = new URL(domain).hostname.toLowerCase();
    } catch(e) {}
    domain = domain
        .replace(/^\*\./, '')
        .replace(/[/?#].*$/, '')
        .replace(/:\d+$/, '')
        .replace(/^\.+|\.+$/g, '')
        .trim();
    if (!domain || domain.length > 253 || domain.includes('..') || !/^[a-z0-9.-]+$/.test(domain)) return '';
    if (domain === '__proto__' || domain === 'constructor' || domain === 'prototype') return '';
    return domain;
}

function setProfileStatus(msg) {
    const el = document.getElementById('profileStatus');
    if (!el) return;
    el.textContent = msg;
    el.style.color = 'var(--accent-green)';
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
        if (chrome.runtime && chrome.runtime.lastError) return;
        const siteProfiles = Object.assign({}, items.siteProfiles || {});
        siteProfiles[domain] = profile;
        chrome.storage.local.set({ siteProfiles: siteProfiles }, () => {
            renderProfiles(siteProfiles);
            document.getElementById('profileDomain').value = '';
            setProfileStatus(tr('profileSaved', 'Perfil de sitio guardado.'));
        });
    });
}

function removeSiteProfile(domain) {
    chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
        if (chrome.runtime && chrome.runtime.lastError) return;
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
        const empty = document.createElement('li');
        empty.style.cssText = 'font-size: 12px; color: var(--text-muted); padding: 8px;';
        empty.textContent = tr('profilesEmpty', 'No hay perfiles por sitio. Todas las webs usan la configuración global.');
        listEl.appendChild(empty);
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
        if (prof.channelMode) {
            parts.push(prof.channelMode === '1' ? tr('channelMono', 'Mono (1ch)') : prof.channelMode === '2' ? tr('channelStereo', 'Estéreo (2ch)') : tr('channelAuto', 'Auto'));
        }
        if (prof.protocols) {
            parts.push('SDP ' + (prof.protocols.sdpMunge !== false ? 'ON' : 'OFF'));
        }
        const sub = document.createElement('div');
        sub.style.fontSize = '11px';
        sub.style.color = 'var(--text-muted)';
        sub.textContent = parts.join(' · ') || tr('profileCustom', 'Personalizado');

        info.appendChild(title);
        info.appendChild(sub);

        const actions = document.createElement('div');
        actions.style.display = 'flex';
        actions.style.gap = '10px';

        const btnEdit = document.createElement('button');
        btnEdit.type = 'button';
        btnEdit.className = 'btn-link';
        btnEdit.textContent = tr('btnEdit', 'Editar');
        btnEdit.addEventListener('click', () => fillProfileForm(domain, prof));

        const btnRemove = document.createElement('button');
        btnRemove.type = 'button';
        btnRemove.className = 'btn-remove';
        btnRemove.textContent = tr('btnRemove', 'Eliminar');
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
        if (chrome.runtime && chrome.runtime.lastError) return;
        const data = {
            enabled: items.enabled !== undefined ? items.enabled : true,
            blacklist: Array.isArray(items.blacklist) ? items.blacklist : [],
            targetBitrate: items.targetBitrate || 320000,
            channelMode: items.channelMode || 'auto',
            siteProfiles: items.siteProfiles || {},
            protocols: sanitizeImportedProtocols(items.protocols)
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'raw-mic-enforcer-config.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setBackupStatus(tr('backupExportOk', 'Configuración exportada correctamente.'), false);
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
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid JSON');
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
                setBackupStatus(tr('backupImportOk', 'Configuración importada correctamente.'), false);
            });
        } catch(err) {
            setBackupStatus(tr('backupImportErr', 'Error al importar: archivo JSON inválido.'), true);
        }
        e.target.value = '';
    };
    reader.readAsText(file);
}

function resetDefaults() {
    chrome.storage.local.set(DEFAULT_CONFIG, () => {
        loadOptions();
        setBackupStatus(tr('backupResetOk', 'Valores por defecto restaurados.'), false);
    });
}
