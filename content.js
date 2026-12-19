// content.js - Isolated World Content Script (v3.0.0)
// Puente autenticado HMAC-SHA256 con inject.js + herencia de perfil/lista negra para iframes.
(function() {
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

    // SHA-256 + HMAC-SHA256 síncrono para autenticar el canal con MAIN world
    const SHA_K = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];

    function utf8Bytes(str) {
        const out = [];
        for (let i = 0; i < str.length; i++) {
            const c = str.charCodeAt(i);
            if (c < 0x80) {
                out.push(c);
            } else if (c < 0x800) {
                out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
            } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
                const c2 = str.charCodeAt(++i);
                const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
                out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
            } else {
                out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
            }
        }
        return out;
    }

    function sha256Bytes(bytes) {
        let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
        let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
        const bitLen = bytes.length * 8;
        const padded = bytes.slice();
        padded.push(0x80);
        while ((padded.length % 64) !== 56) padded.push(0);
        const hi = Math.floor(bitLen / 4294967296);
        const lo = bitLen >>> 0;
        padded.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
        padded.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);

        const w = new Array(64);
        for (let off = 0; off < padded.length; off += 64) {
            for (let i = 0; i < 16; i++) {
                const j = off + i * 4;
                w[i] = ((padded[j] << 24) | (padded[j + 1] << 16) | (padded[j + 2] << 8) | padded[j + 3]) >>> 0;
            }
            for (let i = 16; i < 64; i++) {
                const x0 = w[i - 15], x1 = w[i - 2];
                const s0 = ((x0 >>> 7) | (x0 << 25)) ^ ((x0 >>> 18) | (x0 << 14)) ^ (x0 >>> 3);
                const s1 = ((x1 >>> 17) | (x1 << 15)) ^ ((x1 >>> 19) | (x1 << 13)) ^ (x1 >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
            }
            let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
            for (let r = 0; r < 64; r++) {
                const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
                const ch = (e & f) ^ (~e & g);
                const t1 = (h + S1 + ch + SHA_K[r] + w[r]) >>> 0;
                const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const t2 = (S0 + maj) >>> 0;
                h = g; g = f; f = e; e = (d + t1) >>> 0;
                d = c; c = b; b = a; a = (t1 + t2) >>> 0;
            }
            h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
            h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
        }
        const words = [h0, h1, h2, h3, h4, h5, h6, h7];
        const out = [];
        for (let wi = 0; wi < 8; wi++) {
            out.push((words[wi] >>> 24) & 0xff, (words[wi] >>> 16) & 0xff, (words[wi] >>> 8) & 0xff, words[wi] & 0xff);
        }
        return out;
    }

    function hmacSha256Hex(keyStr, msgStr) {
        let key = utf8Bytes(keyStr);
        if (key.length > 64) key = sha256Bytes(key);
        while (key.length < 64) key.push(0);
        const ipad = new Array(64);
        const opad = new Array(64);
        for (let i = 0; i < 64; i++) {
            ipad[i] = key[i] ^ 0x36;
            opad[i] = key[i] ^ 0x5c;
        }
        const inner = sha256Bytes(ipad.concat(utf8Bytes(msgStr)));
        const outer = sha256Bytes(opad.concat(inner));
        let hex = '';
        for (let j = 0; j < outer.length; j++) {
            hex += (outer[j] < 16 ? '0' : '') + outer[j].toString(16);
        }
        return hex;
    }

    function randomHex32() {
        const buf = new Uint8Array(16);
        if (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function') {
            crypto.getRandomValues(buf);
        } else {
            for (let i = 0; i < 16; i++) buf[i] = Math.floor(Math.random() * 256);
        }
        let out = '';
        for (let j = 0; j < buf.length; j++) {
            out += (buf[j] < 16 ? '0' : '') + buf[j].toString(16);
        }
        return out;
    }

    // Handshake secreto atómico con inject.js
    const HANDSHAKE_ATTR = 'data-rme-hs';
    let channelSecret = null;
    let createdSecret = false;
    let outSeq = 0;
    let lastInSeq = 0;

    function clearHandshakeAttr() {
        try {
            const root = (typeof document !== 'undefined' && document) ? document.documentElement : null;
            if (!root || typeof root.getAttribute !== 'function' || !channelSecret) return;
            if (root.getAttribute(HANDSHAKE_ATTR) === channelSecret) {
                root.removeAttribute(HANDSHAKE_ATTR);
            }
        } catch(e) {}
    }

    function initSecret() {
        if (channelSecret) return;
        try {
            const root = (typeof document !== 'undefined' && document) ? document.documentElement : null;
            if (!root || typeof root.getAttribute !== 'function') return;
            const existing = root.getAttribute(HANDSHAKE_ATTR);
            if (existing && existing.length >= 16) {
                channelSecret = existing;
                createdSecret = false;
                root.removeAttribute(HANDSHAKE_ATTR);
            } else {
                channelSecret = randomHex32();
                createdSecret = true;
                root.setAttribute(HANDSHAKE_ATTR, channelSecret);
                if (typeof setTimeout === 'function') {
                    const created = channelSecret;
                    setTimeout(() => {
                        try {
                            if (root.getAttribute(HANDSHAKE_ATTR) === created) {
                                root.removeAttribute(HANDSHAKE_ATTR);
                            }
                        } catch(e) {}
                    }, 5000);
                }
            }
        } catch(e) {}
    }
    initSecret();

    function postToMainWorld(payloadObj) {
        try {
            if (!channelSecret) initSecret();
            const payload = JSON.stringify(payloadObj);
            const seq = ++outSeq;
            const mac = channelSecret ? hmacSha256Hex(channelSecret, 'c2m:' + seq + ':' + payload) : '';
            window.postMessage({ __rme: 'c2m', seq: seq, payload: payload, mac: mac }, '*');
        } catch(e) {}
    }

    // Resolución de dominios (soporta subdominios e iframes cross-origin)
    let topTabHostname = '';

    function getHostName() {
        try {
            return window.location.hostname.toLowerCase();
        } catch(e) {
            return '';
        }
    }

    function getFallbackReferrerHost() {
        try {
            if (typeof document !== 'undefined' && document && document.referrer) {
                return new URL(document.referrer).hostname.toLowerCase();
            }
        } catch(e) {}
        return '';
    }

    function matchDomain(hostname, domain) {
        const clean = (domain || '').trim().toLowerCase();
        return Boolean(clean && (hostname === clean || hostname.endsWith('.' + clean)));
    }

    function checkIsActive(config, ownHost, topHost) {
        if (!config.enabled) return false;
        const hosts = [ownHost, topHost].filter(Boolean);
        if (hosts.length === 0) return true;
        return !config.blacklist.some(domain => hosts.some(h => matchDomain(h, domain)));
    }

    function resolveSiteProfile(siteProfiles, ownHost, topHost) {
        if (!siteProfiles) return null;
        const candidates = [ownHost, topHost].filter(Boolean);
        for (let ci = 0; ci < candidates.length; ci++) {
            const hostname = candidates[ci];
            let bestKey = null;
            Object.keys(siteProfiles).forEach(key => {
                if (matchDomain(hostname, key)) {
                    if (!bestKey || key.length > bestKey.length) bestKey = key;
                }
            });
            if (bestKey) return { domain: bestKey, profile: siteProfiles[bestKey] };
        }
        return null;
    }

    let baseBadgeState = 'ON';
    let lastLiveStatus = null;
    let initialBadgeSent = false;
    const pendingStatus = new Map();

    function safeSendRuntime(msg, cb) {
        try {
            if (cb) {
                chrome.runtime.sendMessage(msg, (resp) => {
                    if (chrome.runtime.lastError) {
                        cb(null);
                        return;
                    }
                    cb(resp);
                });
            } else {
                const res = chrome.runtime.sendMessage(msg);
                if (res && typeof res.catch === 'function') res.catch(() => {});
            }
        } catch(e) {
            if (cb) cb(null);
        }
    }

    function pushBadgeUpdate(status) {
        const isTop = window === window.top;
        const resetFrames = isTop && !initialBadgeSent;
        if (isTop) initialBadgeSent = true;
        safeSendRuntime({
            type: 'RAW_MIC_UPDATE_BADGE',
            baseState: isTop ? baseBadgeState : undefined,
            resetFrames: resetFrames,
            liveStatus: status || null
        });
    }

    function sendConfigToMainWorld() {
        try {
            chrome.storage.local.get(DEFAULT_CONFIG, (items) => {
                if (chrome.runtime && chrome.runtime.lastError) return;
                const safeItems = items || DEFAULT_CONFIG;
                const ownHost = getHostName();
                const effectiveTopHost = (window === window.top) ? ownHost : (topTabHostname || getFallbackReferrerHost());
                const rawProtos = safeItems.protocols || {};
                const baseProtocols = Object.assign({}, DEFAULT_CONFIG.protocols);
                Object.keys(DEFAULT_CONFIG.protocols).forEach(k => {
                    if (typeof rawProtos[k] === 'boolean') baseProtocols[k] = rawProtos[k];
                });
                const matched = resolveSiteProfile(safeItems.siteProfiles, ownHost, effectiveTopHost);
                const prof = matched ? matched.profile : null;

                const config = {
                    enabled: safeItems.enabled !== undefined ? safeItems.enabled : true,
                    blacklist: Array.isArray(safeItems.blacklist) ? safeItems.blacklist : [],
                    targetBitrate: (prof && prof.targetBitrate) || safeItems.targetBitrate || 320000,
                    channelMode: (prof && prof.channelMode) || safeItems.channelMode || 'auto',
                    protocols: prof && prof.protocols
                        ? Object.assign({}, baseProtocols, prof.protocols)
                        : baseProtocols
                };

                const isActive = checkIsActive(config, ownHost, effectiveTopHost);
                baseBadgeState = !config.enabled ? 'OFF' : (!isActive ? 'EX' : (matched ? 'PRO' : 'ON'));
                pushBadgeUpdate(lastLiveStatus);

                // Nunca exponer blacklist ni profileDomain al MAIN world
                postToMainWorld({
                    type: 'CFG',
                    config: {
                        isActive: isActive,
                        targetBitrate: config.targetBitrate,
                        channelMode: config.channelMode,
                        protocols: config.protocols
                    }
                });
            });
        } catch(e) {}
    }

    // En subframes, consultar el hostname de la pestaña padre para heredar lista negra/perfiles
    if (window !== window.top) {
        safeSendRuntime({ type: 'RAW_MIC_GET_TOP_HOST' }, (resp) => {
            if (resp && typeof resp.hostname === 'string' && resp.hostname !== topTabHostname) {
                topTabHostname = resp.hostname.toLowerCase();
                sendConfigToMainWorld();
            }
        });
    }

    sendConfigToMainWorld();

    if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local') sendConfigToMainWorld();
        });
    }

    window.addEventListener('message', (event) => {
        if (!event || event.source !== window || !event.data) return;
        const data = event.data;
        if (data.__rme !== 'm2c') return;
        if (typeof data.seq !== 'number' || data.seq <= lastInSeq) return;
        if (typeof data.payload !== 'string') return;
        if (!channelSecret) initSecret();
        if (channelSecret) {
            const expected = hmacSha256Hex(channelSecret, 'm2c:' + data.seq + ':' + data.payload);
            if (data.mac !== expected) return;
            if (createdSecret) {
                createdSecret = false;
                clearHandshakeAttr();
            }
        }
        let msg;
        try { msg = JSON.parse(data.payload); } catch(e) { return; }
        if (!msg || typeof msg !== 'object') return;
        lastInSeq = data.seq;

        if (msg.type === 'REQ_CFG') {
            sendConfigToMainWorld();
        } else if (msg.type === 'LIVE' && msg.status) {
            lastLiveStatus = msg.status;
            pushBadgeUpdate(lastLiveStatus);
        } else if (msg.type === 'STATUS' && msg.reqId) {
            const resolver = pendingStatus.get(msg.reqId);
            if (resolver) {
                pendingStatus.delete(msg.reqId);
                resolver(msg.status);
            }
        }
    });

    if (chrome.runtime && chrome.runtime.onMessage) {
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
                postToMainWorld({ type: 'GET_STATUS', reqId: reqId });
                return true;
            }
        });
    }
})();
