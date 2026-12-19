(function() {
    'use strict';
    // ============================================================
    // RAW MIC AUDIO ENFORCER v3.0.0
    // Intercepción endurecida de micrófono WebRTC / Web Audio (MAIN world).
    // Sin código remoto, sin propiedades visibles en objetos de la página,
    // canal autenticado HMAC-SHA256 con content.js y fallbacks automáticos.
    // ============================================================

    // Capturar primitivos nativos en document_start antes de cualquier script de la página
    var _Object = Object;
    var _Array = Array;
    var _Map = Map;
    var _WeakMap = WeakMap;
    var _WeakSet = WeakSet;
    var _Promise = Promise;
    var _Reflect = Reflect;
    var _JSON = JSON;
    var _Math = Math;
    var _Date = Date;
    var _Uint8Array = Uint8Array;
    var _RegExp = RegExp;
    var _FunctionCall = Function.prototype.call;
    var _FunctionApply = Function.prototype.apply;
    var _defineProperty = _Object.defineProperty;
    var _getOwnPropertyDescriptor = _Object.getOwnPropertyDescriptor;
    var _assign = _Object.assign;
    var _create = _Object.create;
    var _keys = _Object.keys;
    var _setPrototypeOf = _Object.setPrototypeOf;
    var _isArray = _Array.isArray;
    var _slice = _Array.prototype.slice;
    var _arrayMap = _Array.prototype.map;
    var _reflectConstruct = _Reflect.construct;
    var _jsonParse = _JSON.parse;
    var _jsonStringify = _JSON.stringify;
    var _postMessage = window.postMessage ? window.postMessage.bind(window) : function() {};
    var _addWindowListener = window.addEventListener ? window.addEventListener.bind(window) : function() {};
    var _getAttribute = (typeof Element !== 'undefined' && Element.prototype && Element.prototype.getAttribute)
        ? Element.prototype.getAttribute : null;
    var _setAttribute = (typeof Element !== 'undefined' && Element.prototype && Element.prototype.setAttribute)
        ? Element.prototype.setAttribute : null;
    var _removeAttribute = (typeof Element !== 'undefined' && Element.prototype && Element.prototype.removeAttribute)
        ? Element.prototype.removeAttribute : null;
    var _getRandomValues = (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function')
        ? crypto.getRandomValues.bind(crypto) : null;
    var _setTimeout = typeof setTimeout === 'function' ? setTimeout : null;

    var _wsHas = _WeakSet.prototype.has;
    var _wsAdd = _WeakSet.prototype.add;
    var _wsDelete = _WeakSet.prototype.delete;
    var _wmHas = _WeakMap.prototype.has;
    var _wmGet = _WeakMap.prototype.get;
    var _wmSet = _WeakMap.prototype.set;
    var _mapGet = _Map.prototype.get;
    var _mapSet = _Map.prototype.set;
    var _mapDelete = _Map.prototype.delete;

    function wsHas(ws, v) { return _FunctionCall.call(_wsHas, ws, v); }
    function wsAdd(ws, v) { return _FunctionCall.call(_wsAdd, ws, v); }
    function wsDel(ws, v) { return _FunctionCall.call(_wsDelete, ws, v); }
    function wmGet(wm, k) { return _FunctionCall.call(_wmGet, wm, k); }
    function wmSet(wm, k, v) { return _FunctionCall.call(_wmSet, wm, k, v); }
    function wmHas(wm, k) { return _FunctionCall.call(_wmHas, wm, k); }
    function mapGet(m, k) { return _FunctionCall.call(_mapGet, m, k); }
    function mapSet(m, k, v) { return _FunctionCall.call(_mapSet, m, k, v); }
    function mapDel(m, k) { return _FunctionCall.call(_mapDelete, m, k); }

    // ============================================================
    // SHA-256 + HMAC-SHA256 síncrono (FIPS 180-4 / RFC 2104)
    // Canal unspoofable con content.js incluso en HTTP o contextos sin crypto.subtle.
    // ============================================================
    var SHA_K = [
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
        var out = [];
        for (var i = 0; i < str.length; i++) {
            var c = str.charCodeAt(i);
            if (c < 0x80) {
                out.push(c);
            } else if (c < 0x800) {
                out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
            } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
                var c2 = str.charCodeAt(++i);
                var cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
                out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
            } else {
                out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
            }
        }
        return out;
    }

    function sha256Bytes(bytes) {
        var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
        var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
        var bitLen = bytes.length * 8;
        var padded = bytes.slice();
        padded.push(0x80);
        while ((padded.length % 64) !== 56) padded.push(0);
        var hi = _Math.floor(bitLen / 4294967296);
        var lo = bitLen >>> 0;
        padded.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
        padded.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);

        var w = new _Array(64);
        for (var off = 0; off < padded.length; off += 64) {
            for (var i = 0; i < 16; i++) {
                var j = off + i * 4;
                w[i] = ((padded[j] << 24) | (padded[j + 1] << 16) | (padded[j + 2] << 8) | padded[j + 3]) >>> 0;
            }
            for (var i2 = 16; i2 < 64; i2++) {
                var x0 = w[i2 - 15], x1 = w[i2 - 2];
                var s0 = ((x0 >>> 7) | (x0 << 25)) ^ ((x0 >>> 18) | (x0 << 14)) ^ (x0 >>> 3);
                var s1 = ((x1 >>> 17) | (x1 << 15)) ^ ((x1 >>> 19) | (x1 << 13)) ^ (x1 >>> 10);
                w[i2] = (w[i2 - 16] + s0 + w[i2 - 7] + s1) >>> 0;
            }
            var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
            for (var r = 0; r < 64; r++) {
                var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
                var ch = (e & f) ^ (~e & g);
                var t1 = (h + S1 + ch + SHA_K[r] + w[r]) >>> 0;
                var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
                var maj = (a & b) ^ (a & c) ^ (b & c);
                var t2 = (S0 + maj) >>> 0;
                h = g; g = f; f = e; e = (d + t1) >>> 0;
                d = c; c = b; b = a; a = (t1 + t2) >>> 0;
            }
            h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
            h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
        }
        var words = [h0, h1, h2, h3, h4, h5, h6, h7];
        var out = [];
        for (var wi = 0; wi < 8; wi++) {
            out.push((words[wi] >>> 24) & 0xff, (words[wi] >>> 16) & 0xff, (words[wi] >>> 8) & 0xff, words[wi] & 0xff);
        }
        return out;
    }

    function hmacSha256Hex(keyStr, msgStr) {
        var key = utf8Bytes(keyStr);
        if (key.length > 64) key = sha256Bytes(key);
        while (key.length < 64) key.push(0);
        var ipad = new _Array(64);
        var opad = new _Array(64);
        for (var i = 0; i < 64; i++) {
            ipad[i] = key[i] ^ 0x36;
            opad[i] = key[i] ^ 0x5c;
        }
        var inner = sha256Bytes(ipad.concat(utf8Bytes(msgStr)));
        var outer = sha256Bytes(opad.concat(inner));
        var hex = '';
        for (var j = 0; j < outer.length; j++) {
            hex += (outer[j] < 16 ? '0' : '') + outer[j].toString(16);
        }
        return hex;
    }

    function randomHex32() {
        var buf = new _Uint8Array(16);
        if (_getRandomValues) {
            _getRandomValues(buf);
        } else {
            for (var i = 0; i < 16; i++) buf[i] = _Math.floor(_Math.random() * 256);
        }
        var out = '';
        for (var j = 0; j < buf.length; j++) {
            out += (buf[j] < 16 ? '0' : '') + buf[j].toString(16);
        }
        return out;
    }

    // ============================================================
    // Handshake secreto atómico en document_start (antes de scripts de página)
    // ============================================================
    var HANDSHAKE_ATTR = 'data-rme-hs';
    var channelSecret = null;
    var createdSecret = false;
    var outSeq = 0;
    var lastInSeq = 0;

    function clearHandshakeAttr() {
        try {
            var root = (typeof document !== 'undefined' && document) ? document.documentElement : null;
            if (!root || !_getAttribute || !_removeAttribute || !channelSecret) return;
            if (_FunctionCall.call(_getAttribute, root, HANDSHAKE_ATTR) === channelSecret) {
                _FunctionCall.call(_removeAttribute, root, HANDSHAKE_ATTR);
            }
        } catch(e) {}
    }

    function initSecret() {
        if (channelSecret) return;
        try {
            var root = (typeof document !== 'undefined' && document) ? document.documentElement : null;
            if (!root || !_getAttribute || !_setAttribute || !_removeAttribute) return;
            var existing = _FunctionCall.call(_getAttribute, root, HANDSHAKE_ATTR);
            if (existing && existing.length >= 16) {
                channelSecret = existing;
                createdSecret = false;
                _FunctionCall.call(_removeAttribute, root, HANDSHAKE_ATTR);
            } else {
                channelSecret = randomHex32();
                createdSecret = true;
                _FunctionCall.call(_setAttribute, root, HANDSHAKE_ATTR, channelSecret);
                if (_setTimeout) {
                    var created = channelSecret;
                    _setTimeout(function() {
                        try {
                            if (_FunctionCall.call(_getAttribute, root, HANDSHAKE_ATTR) === created) {
                                _FunctionCall.call(_removeAttribute, root, HANDSHAKE_ATTR);
                            }
                        } catch(e) {}
                    }, 5000);
                }
            }
        } catch(e) {}
    }
    initSecret();

    function sendToContent(payloadObj) {
        try {
            if (!channelSecret) initSecret();
            var payload = _jsonStringify(payloadObj);
            var seq = ++outSeq;
            var mac = channelSecret ? hmacSha256Hex(channelSecret, 'm2c:' + seq + ':' + payload) : '';
            _postMessage({ __rme: 'm2c', seq: seq, payload: payload, mac: mac }, '*');
        } catch(e) {}
    }

    // ============================================================
    // Estado interno privado (100% inaccesible a la página)
    // ============================================================
    var currentConfig = {
        isActive: true,
        targetBitrate: 320000,
        channelMode: 'auto',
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

    function getTargetBitrate() {
        return currentConfig.targetBitrate || 320000;
    }

    var patchedWindows = new _WeakSet();
    var patchedProtos = new _WeakSet();
    var localMicTracks = new _WeakSet();
    var displayAudioTracks = new _WeakSet();
    var hookedEndedTracks = new _WeakSet();
    var trackOrigConstraints = new _WeakMap();
    var activeMicTracks = [];
    var activeDisplayTracks = [];

    var micContexts = new _WeakSet();
    var activeMicContexts = [];
    var ctxCompressors = new _WeakMap();
    var ctxDestStreams = new _WeakMap();
    var lockedCompressors = new _WeakSet();
    var compressorControls = new _WeakMap();
    var lockedAudioParams = new _WeakMap();
    var nativeAudioParamInfo = new _WeakMap();
    var loadedWorklets = new _WeakSet();
    var hasAnyLoadedWorklet = false;
    var recorderMeta = new _WeakMap();
    var encoderMeta = new _WeakMap();
    var activeRecording = null;
    var lastRecording = null;
    var lastCapture = null;

    // Mapa acotado (máx. 32) de SDP modificado → SDP original para rollback real en setLocalDescription
    var mungedSdpToOriginal = new _Map();
    function rememberMungedSdp(munged, orig) {
        if (!munged || !orig || munged === orig) return;
        mapSet(mungedSdpToOriginal, munged, orig);
        if (mungedSdpToOriginal.size > 32) {
            var firstKey = mungedSdpToOriginal.keys().next().value;
            mapDel(mungedSdpToOriginal, firstKey);
        }
    }

    // Grupos de filtros (W3C estándar + Chromium legacy)
    var ECHO_FILTERS = ['echoCancellation', 'googEchoCancellation',
        'googExperimentalEchoCancellation', 'googDAEchoCancellation'];
    var NOISE_FILTERS = ['noiseSuppression', 'googNoiseSuppression',
        'googExperimentalNoiseSuppression', 'googHighpassFilter',
        'googNoiseReduction', 'googTypingNoiseDetection', 'googBeamforming', 'voiceIsolation'];
    var GAIN_FILTERS = ['autoGainControl', 'googAutoGainControl',
        'googExperimentalAutoGainControl', 'googAudioMirroring', 'googDucking'];

    // Referencia nativa guardada del realm principal
    var primaryApplyConstraints = (typeof MediaStreamTrack !== 'undefined' && MediaStreamTrack.prototype && MediaStreamTrack.prototype.applyConstraints)
        ? MediaStreamTrack.prototype.applyConstraints : null;
    var trackNativeApply = new _WeakMap();

    function getNativeApply(track) {
        return wmGet(trackNativeApply, track) || primaryApplyConstraints || (track && track.applyConstraints) || null;
    }

    // Helper seguro para definir métodos: configurable:false bloquea `delete`,
    // writable:true mantiene compatibilidad con librerías legítimas (adapter.js, Sentry, Meet).
    function defineHardenedMethod(obj, prop, fn) {
        if (!obj) return;
        try {
            var desc = _getOwnPropertyDescriptor(obj, prop);
            if (desc && desc.configurable === false) {
                if (desc.writable) obj[prop] = fn;
                return;
            }
            _defineProperty(obj, prop, {
                value: fn,
                writable: true,
                enumerable: desc ? desc.enumerable : true,
                configurable: false
            });
        } catch(e) {
            try { obj[prop] = fn; } catch(e2) {}
        }
    }

    function cleanupTracks() {
        var nextMic = [];
        for (var i = 0; i < activeMicTracks.length; i++) {
            var t = activeMicTracks[i];
            if (t && t.readyState === 'live') nextMic.push(t);
        }
        activeMicTracks = nextMic;

        var nextDisp = [];
        for (var j = 0; j < activeDisplayTracks.length; j++) {
            var d = activeDisplayTracks[j];
            if (d && d.readyState === 'live') nextDisp.push(d);
        }
        activeDisplayTracks = nextDisp;
    }

    function detectAppWorkletOnMic() {
        if (!hasAnyLoadedWorklet || activeMicContexts.length === 0) return false;
        var next = [];
        var found = false;
        for (var i = 0; i < activeMicContexts.length; i++) {
            var ctx = activeMicContexts[i];
            if (!ctx || ctx.state === 'closed') continue;
            next.push(ctx);
            try {
                if (ctx.audioWorklet && wsHas(loadedWorklets, ctx.audioWorklet)) {
                    found = true;
                }
            } catch(e) {}
        }
        activeMicContexts = next;
        return found;
    }

    function getLiveMicStatus() {
        cleanupTracks();
        var tracksOut = [];
        for (var i = 0; i < activeMicTracks.length; i++) {
            var t = activeMicTracks[i];
            var s = {};
            try { s = t.getSettings ? t.getSettings() : {}; } catch(e) {}
            tracksOut.push({
                label: t.label || 'Micrófono',
                sampleRate: s.sampleRate || null,
                channelCount: s.channelCount || null,
                echoCancellation: s.echoCancellation,
                noiseSuppression: s.noiseSuppression,
                autoGainControl: s.autoGainControl
            });
        }
        var p = currentConfig.protocols || {};
        var hasWorklet = tracksOut.length > 0 && detectAppWorkletOnMic();
        var recInfo = activeRecording || lastRecording || null;
        if (tracksOut.length > 0) {
            lastCapture = {
                label: tracksOut[0].label,
                sampleRate: tracksOut[0].sampleRate,
                channelCount: tracksOut[0].channelCount,
                echoCancellation: tracksOut[0].echoCancellation,
                noiseSuppression: tracksOut[0].noiseSuppression,
                autoGainControl: tracksOut[0].autoGainControl,
                hasAppWorklet: hasWorklet,
                recording: recInfo ? _assign({}, recInfo) : null,
                endedAt: null
            };
        } else if (lastCapture) {
            if (!lastCapture.endedAt) lastCapture.endedAt = _Date.now();
            if (recInfo) lastCapture.recording = _assign({}, recInfo);
        }
        return {
            isActive: !!currentConfig.isActive,
            channelMode: currentConfig.channelMode || 'auto',
            targetBitrate: getTargetBitrate(),
            hasAppWorklet: hasWorklet,
            recording: recInfo ? _assign({}, recInfo) : null,
            lastCapture: tracksOut.length === 0 ? lastCapture : null,
            protocols: {
                killEcho: p.killEcho !== false,
                killNoise: p.killNoise !== false,
                killGain: p.killGain !== false
            },
            tracks: tracksOut
        };
    }

    function notifyLiveStatus() {
        sendToContent({ type: 'LIVE', status: getLiveMicStatus() });
    }

    function getFiltersToKill(tier) {
        // tier 0: todos (W3C + Chromium goog*)
        // tier 1: W3C estándar (incluye voiceIsolation)
        // tier 2: W3C núcleo (solo echoCancellation, noiseSuppression, autoGainControl)
        var p = currentConfig.protocols || {};
        var list = [];
        if (tier === 2) {
            if (p.killEcho) list.push('echoCancellation');
            if (p.killNoise) list.push('noiseSuppression');
            if (p.killGain) list.push('autoGainControl');
            return list;
        }
        if (tier === 1) {
            if (p.killEcho) list.push('echoCancellation');
            if (p.killNoise) list.push('noiseSuppression', 'voiceIsolation');
            if (p.killGain) list.push('autoGainControl');
            return list;
        }
        if (p.killEcho) list = list.concat(ECHO_FILTERS);
        if (p.killNoise) list = list.concat(NOISE_FILTERS);
        if (p.killGain) list = list.concat(GAIN_FILTERS);
        return list;
    }

    function applyChannelMode(obj, isDisplay) {
        if (isDisplay) return;
        if (currentConfig.channelMode === '1') obj.channelCount = { ideal: 1 };
        else if (currentConfig.channelMode === '2') obj.channelCount = { ideal: 2 };
    }

    function isLowSampleRate(sr) {
        if (typeof sr === 'number') return sr > 0 && sr < 44100;
        if (sr && typeof sr === 'object') {
            return (typeof sr.ideal === 'number' && sr.ideal < 44100) ||
                (typeof sr.exact === 'number' && sr.exact < 44100) ||
                (typeof sr.max === 'number' && sr.max < 44100);
        }
        return false;
    }

    function cleanFilterBag(bag, filters, killEcho, fixChannel, fixSampleRate) {
        if (!bag || typeof bag !== 'object') return bag;
        var copy = _assign({}, bag);
        for (var i = 0; i < filters.length; i++) {
            if (copy[filters[i]] !== undefined) copy[filters[i]] = false;
        }
        if (killEcho && 'echoCancellationType' in copy) delete copy.echoCancellationType;
        if (fixChannel && copy.channelCount !== undefined) applyChannelMode(copy, false);
        if (fixSampleRate && isLowSampleRate(copy.sampleRate)) delete copy.sampleRate;
        return copy;
    }

    function extractLegacySourceId(cloned) {
        if (cloned.mandatory && typeof cloned.mandatory === 'object' && cloned.mandatory.sourceId) {
            return cloned.mandatory.sourceId;
        }
        if (_isArray(cloned.optional)) {
            for (var i = 0; i < cloned.optional.length; i++) {
                var item = cloned.optional[i];
                if (item && typeof item === 'object' && item.sourceId) return item.sourceId;
            }
        }
        return null;
    }

    function sanitizeAudioObject(audioObj, tier, isDisplay) {
        var filtersToKill = getFiltersToKill(tier);
        var killEcho = currentConfig.protocols && currentConfig.protocols.killEcho;
        var fixChannel = !isDisplay && currentConfig.channelMode !== 'auto';
        var fixSampleRate = !isDisplay && tier < 2;
        var cloned = (audioObj === true || !audioObj || typeof audioObj !== 'object')
            ? {} : _assign({}, audioObj);

        var hasLegacy = Boolean((cloned.mandatory && typeof cloned.mandatory === 'object') || _isArray(cloned.optional));
        var hasModernTop = ('echoCancellation' in cloned) || ('noiseSuppression' in cloned) ||
            ('autoGainControl' in cloned) || _isArray(cloned.advanced);
        var isPureLegacy = hasLegacy && !hasModernTop;

        if (isPureLegacy) {
            // En Chromium, mezclar mandatory/optional con claves modernas lanza TypeError.
            // Tier 0: mantener sintaxis legacy pura; Tier 1+: migrar a W3C moderno preservando sourceId.
            if (tier === 0) {
                var mand = (cloned.mandatory && typeof cloned.mandatory === 'object')
                    ? cleanFilterBag(cloned.mandatory, filtersToKill, killEcho, false, false)
                    : {};
                for (var li = 0; li < filtersToKill.length; li++) mand[filtersToKill[li]] = false;
                cloned.mandatory = mand;
                if (_isArray(cloned.optional)) {
                    cloned.optional = _FunctionCall.call(_arrayMap, cloned.optional, function(o) {
                        return cleanFilterBag(o, filtersToKill, killEcho, false, false);
                    });
                }
                return cloned;
            }
            var srcId = extractLegacySourceId(cloned);
            delete cloned.mandatory;
            delete cloned.optional;
            if (srcId && !cloned.deviceId) cloned.deviceId = { ideal: srcId };
        }

        if (filtersToKill.length > 0) {
            for (var i = 0; i < filtersToKill.length; i++) cloned[filtersToKill[i]] = false;
            if (killEcho && 'echoCancellationType' in cloned) delete cloned.echoCancellationType;
            if (_isArray(cloned.advanced)) {
                cloned.advanced = _FunctionCall.call(_arrayMap, cloned.advanced, function(a) {
                    return cleanFilterBag(a, filtersToKill, killEcho, fixChannel, fixSampleRate);
                });
            }
            if (cloned.mandatory && typeof cloned.mandatory === 'object') {
                cloned.mandatory = cleanFilterBag(cloned.mandatory, filtersToKill, killEcho, false, false);
            }
            if (_isArray(cloned.optional)) {
                cloned.optional = _FunctionCall.call(_arrayMap, cloned.optional, function(o) {
                    return cleanFilterBag(o, filtersToKill, killEcho, false, false);
                });
            }
        }

        if (fixSampleRate && isLowSampleRate(cloned.sampleRate)) {
            cloned.sampleRate = { ideal: 48000 };
        }
        if (tier < 2) applyChannelMode(cloned, isDisplay);
        return cloned;
    }

    function buildSanitizedConstraints(constraints, tier, isDisplay) {
        if (!currentConfig.isActive) return constraints;
        if (!constraints || !constraints.audio) return constraints;
        var p = currentConfig.protocols || {};
        if (!p.killEcho && !p.killNoise && !p.killGain && (isDisplay || currentConfig.channelMode === 'auto')) {
            return constraints;
        }
        var out = _assign({}, constraints);
        out.audio = sanitizeAudioObject(constraints.audio, tier, isDisplay);
        return out;
    }

    function isRetryableConstraintErr(err) {
        return Boolean(err && (err.name === 'OverconstrainedError' || err.name === 'TypeError'));
    }

    function applyTieredConstraints(track, baseConstraints, isDisplay, onDone) {
        var applyFn = getNativeApply(track);
        if (typeof applyFn !== 'function') {
            if (onDone) onDone();
            return null;
        }
        function finish(val) { if (onDone) onDone(); return val; }
        function fail(err) { if (onDone) onDone(); throw err; }
        function tryTier(tier) {
            var req = tier <= 2 ? sanitizeAudioObject(baseConstraints || {}, tier, isDisplay) : baseConstraints;
            var res = _FunctionCall.call(applyFn, track, req);
            if (!res || typeof res.then !== 'function') return finish(res);
            return res.then(finish, function(err) {
                if (!isRetryableConstraintErr(err)) return fail(err);
                if (tier < 2) return tryTier(tier + 1);
                if (tier === 2 && baseConstraints !== undefined) return tryTier(3);
                return fail(err);
            });
        }
        try { return tryTier(0); } catch(e) { if (onDone) onDone(); return null; }
    }

    function needsPostEnforcement(track) {
        if (!currentConfig.isActive || !track || typeof track.getSettings !== 'function') return false;
        try {
            var s = track.getSettings() || {};
            var p = currentConfig.protocols || {};
            return (p.killEcho && s.echoCancellation === true) ||
                (p.killNoise && s.noiseSuppression === true) ||
                (p.killGain && s.autoGainControl === true);
        } catch(e) {
            return false;
        }
    }

    function trackAudio(t, opts) {
        if (!t || t.kind !== 'audio') return;
        var isDisplay = Boolean(opts && opts.isDisplay);
        if (opts && opts.nativeApply) {
            wmSet(trackNativeApply, t, opts.nativeApply);
        }
        if (opts && opts.origAudio !== undefined && !wmHas(trackOrigConstraints, t)) {
            wmSet(trackOrigConstraints, t, opts.origAudio);
        }

        if (isDisplay) {
            wsAdd(displayAudioTracks, t);
            if (activeDisplayTracks.indexOf(t) === -1) activeDisplayTracks.push(t);
        } else if (!wsHas(displayAudioTracks, t)) {
            wsAdd(localMicTracks, t);
            if (activeMicTracks.indexOf(t) === -1) activeMicTracks.push(t);
        }

        if (!wsHas(hookedEndedTracks, t) && typeof t.addEventListener === 'function') {
            wsAdd(hookedEndedTracks, t);
            t.addEventListener('ended', function() {
                cleanupTracks();
                notifyLiveStatus();
            });
        }

        // Belt & suspenders: si un track llega ya activo con algún filtro encendido, forzar limpieza
        if (currentConfig.isActive && (!isDisplay || (currentConfig.protocols && currentConfig.protocols.displayMedia))) {
            if (needsPostEnforcement(t)) {
                var pRes = applyTieredConstraints(t, undefined, isDisplay, notifyLiveStatus);
                if (pRes && typeof pRes.catch === 'function') pRes.catch(function() {});
            }
        }

        cleanupTracks();
        if (!isDisplay) notifyLiveStatus();
    }

    // ============================================================
    // Re-aplicar o restaurar filtros y compresores ante cambios de configuración
    // ============================================================
    function buildRestoreConstraints(track) {
        var orig = wmGet(trackOrigConstraints, track);
        if (orig && typeof orig === 'object') return _assign({}, orig);
        return {};
    }

    function syncAllCompressors() {
        for (var i = 0; i < activeMicContexts.length; i++) {
            var ctx = activeMicContexts[i];
            if (!ctx || ctx.state === 'closed') continue;
            var comps = wmGet(ctxCompressors, ctx);
            if (!comps) continue;
            var active = Boolean(currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.compressorKill);
            for (var j = 0; j < comps.length; j++) {
                var ctrl = wmGet(compressorControls, comps[j]);
                if (!ctrl) continue;
                if (active) ctrl.enforce();
                else ctrl.restore();
            }
        }
    }

    function reapplyFilters() {
        cleanupTracks();
        syncAllCompressors();

        if (!currentConfig.isActive) {
            // Restaurar constraints originales en tracks activos (resuelve cold-start en sitios excluidos y toggle OFF)
            for (var r = 0; r < activeMicTracks.length; r++) {
                var tr = activeMicTracks[r];
                var fn = getNativeApply(tr);
                if (typeof fn === 'function') {
                    try {
                        var rest = _FunctionCall.call(fn, tr, buildRestoreConstraints(tr));
                        if (rest && typeof rest.then === 'function') rest.then(notifyLiveStatus, notifyLiveStatus);
                    } catch(e) {}
                }
            }
            notifyLiveStatus();
            return;
        }

        if (activeMicTracks.length === 0) {
            notifyLiveStatus();
            return;
        }

        var p = currentConfig.protocols || {};
        var anyRule = p.killEcho || p.killNoise || p.killGain || currentConfig.channelMode !== 'auto';
        for (var i = 0; i < activeMicTracks.length; i++) {
            var track = activeMicTracks[i];
            var base = buildRestoreConstraints(track);
            if (!anyRule) {
                var applyFn = getNativeApply(track);
                if (typeof applyFn === 'function') {
                    try {
                        var rr = _FunctionCall.call(applyFn, track, base);
                        if (rr && typeof rr.then === 'function') rr.then(notifyLiveStatus, notifyLiveStatus);
                    } catch(e) {}
                }
            } else {
                var res = applyTieredConstraints(track, base, false, notifyLiveStatus);
                if (res && typeof res.catch === 'function') res.catch(function() {});
            }
        }
    }

    // ============================================================
    // Receptor autenticado de configuración y telemetría desde content.js
    // ============================================================
    _addWindowListener('message', function(event) {
        if (!event || event.source !== window || !event.data) return;
        var data = event.data;
        if (data.__rme !== 'c2m') return;
        if (typeof data.seq !== 'number' || data.seq <= lastInSeq) return;
        if (typeof data.payload !== 'string') return;
        if (!channelSecret) initSecret();
        if (channelSecret) {
            var expected = hmacSha256Hex(channelSecret, 'c2m:' + data.seq + ':' + data.payload);
            if (data.mac !== expected) return;
            if (createdSecret) {
                createdSecret = false;
                clearHandshakeAttr();
            }
        }
        var msg;
        try { msg = _jsonParse(data.payload); } catch(e) { return; }
        if (!msg || typeof msg !== 'object') return;
        lastInSeq = data.seq;

        if (msg.type === 'CFG' && msg.config) {
            currentConfig = msg.config;
            reapplyFilters();
        } else if (msg.type === 'GET_STATUS' && msg.reqId) {
            sendToContent({ type: 'STATUS', reqId: msg.reqId, status: getLiveMicStatus() });
        }
    });

    sendToContent({ type: 'REQ_CFG' });

    // ============================================================
    // SDP Munging seguro (soporta múltiples PT Opus, CRLF/LF y rollback real)
    // ============================================================
    function mungeAudioSection(section, eol, sessionInactive) {
        var lineEnd = eol || '\r\n';
        var hasDirection = /a=(sendrecv|sendonly|recvonly|inactive)(\r?\n|$)/i.test(section);
        if (/a=(recvonly|inactive)(\r?\n|$)/i.test(section)) return section;
        if (!hasDirection && sessionInactive) return section;

        var rtpmapGlobal = /a=rtpmap:(\d+)\s+opus\/48000(?:\/\d+)?/gi;
        var pts = [];
        var match;
        while ((match = rtpmapGlobal.exec(section)) !== null) {
            if (pts.indexOf(match[1]) === -1) pts.push(match[1]);
        }
        if (pts.length === 0) return section;

        var br = getTargetBitrate();
        var isSendOnly = /a=sendonly(\r?\n|$)/i.test(section);

        for (var idx = 0; idx < pts.length; idx++) {
            var pt = pts[idx];
            var fmtpRe = new _RegExp('(a=fmtp:' + pt + '\\s)([^\\r\\n]*)');
            var existing = _create(null);
            var order = [];

            var fm = section.match(fmtpRe);
            if (fm && fm[2]) {
                var pairs = fm[2].split(';');
                for (var pi = 0; pi < pairs.length; pi++) {
                    var trimmed = pairs[pi].trim();
                    if (!trimmed) continue;
                    var eq = trimmed.indexOf('=');
                    if (eq > 0) {
                        var k = trimmed.slice(0, eq).trim();
                        var v = trimmed.slice(eq + 1).trim();
                        if (!(k in existing)) order.push(k);
                        existing[k] = v;
                    }
                }
            }

            var setParam = function(key, val) {
                if (!(key in existing)) order.push(key);
                existing[key] = String(val);
            };

            // Preservar minptime si el sitio ya especificó uno y usar Opus VBR adaptativo (sin cbr=1 fijo)
            if (!('minptime' in existing)) setParam('minptime', 10);
            setParam('maxaveragebitrate', br);
            setParam('usedtx', 0);
            setParam('useinbandfec', 1);
            if (currentConfig.channelMode !== '1') {
                setParam('sprop-stereo', 1);
                if (isSendOnly) setParam('stereo', 1);
            } else {
                setParam('sprop-stereo', 0);
                if (isSendOnly) setParam('stereo', 0);
            }

            var hqParts = [];
            for (var oi = 0; oi < order.length; oi++) {
                hqParts.push(order[oi] + '=' + existing[order[oi]]);
            }
            var hq = hqParts.join(';');

            if (fmtpRe.test(section)) {
                section = section.replace(fmtpRe, '$1' + hq);
            } else {
                var mapRe = new _RegExp('(a=rtpmap:' + pt + '[^\\r\\n]*)');
                section = section.replace(mapRe, '$1' + lineEnd + 'a=fmtp:' + pt + ' ' + hq);
            }
        }

        // Eliminar límites de ancho de banda restrictivos solo en esta sección saliente de audio
        section = section.replace(/\r?\nb=(AS|TIAS|CT):\d+(?=\r?\n|$)/g, '');
        return section;
    }

    function mungeSDP(sdp) {
        if (!currentConfig.isActive || !currentConfig.protocols || !currentConfig.protocols.sdpMunge) return sdp;
        if (!sdp || typeof sdp !== 'string') return sdp;

        var eol = sdp.indexOf('\r\n') !== -1 ? '\r\n' : '\n';
        var parts = sdp.split(eol + 'm=');
        var sessionInactive = /a=(recvonly|inactive)(\r?\n|$)/i.test(parts[0] || '');

        for (var i = 1; i < parts.length; i++) {
            var part = 'm=' + parts[i];
            if (/^m=audio/i.test(part)) {
                part = mungeAudioSection(part, eol, sessionInactive);
            }
            parts[i] = part.slice(2);
        }
        return parts.join(eol + 'm=');
    }

    // ============================================================
    // Web Audio — Neutralización irreversible de DynamicsCompressorNode
    // ============================================================
    var COMP_NEUTRAL = { threshold: 0, knee: 0, ratio: 1, attack: 0, release: 0.25 };
    var COMP_PARAM_KEYS = ['threshold', 'knee', 'ratio', 'attack', 'release'];
    var AUDIO_PARAM_METHODS = [
        'setValueAtTime',
        'linearRampToValueAtTime',
        'exponentialRampToValueAtTime',
        'setTargetAtTime',
        'setValueCurveAtTime'
    ];

    function isCompressorKillActive(ctx) {
        return Boolean(currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.compressorKill && wsHas(micContexts, ctx));
    }

    function registerMicContext(ctx) {
        if (!ctx) return;
        var already = wsHas(micContexts, ctx);
        wsAdd(micContexts, ctx);
        if (!already && activeMicContexts.indexOf(ctx) === -1) {
            activeMicContexts.push(ctx);
        }
        // Marcar streams de destino ya creados en este contexto como audio local de mic
        var dests = wmGet(ctxDestStreams, ctx);
        if (dests) {
            for (var d = 0; d < dests.length; d++) {
                try {
                    var st = dests[d];
                    if (st && typeof st.getAudioTracks === 'function') {
                        var tracks = st.getAudioTracks();
                        for (var ti = 0; ti < tracks.length; ti++) wsAdd(localMicTracks, tracks[ti]);
                    }
                } catch(e) {}
            }
        }
        if (currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.compressorKill) {
            var comps = wmGet(ctxCompressors, ctx);
            if (comps) {
                for (var i = 0; i < comps.length; i++) {
                    var ctrl = wmGet(compressorControls, comps[i]);
                    if (ctrl) ctrl.enforce();
                }
            }
        }
        if (hasAnyLoadedWorklet) notifyLiveStatus();
    }

    function streamHasLocalMic(stream) {
        if (!stream || typeof stream.getAudioTracks !== 'function') return false;
        try {
            var tracks = stream.getAudioTracks();
            for (var i = 0; i < tracks.length; i++) {
                if (wsHas(localMicTracks, tracks[i]) || activeMicTracks.indexOf(tracks[i]) !== -1) {
                    return true;
                }
            }
        } catch(e) {}
        return false;
    }

    function trackCompressorNode(node, ctx, initOpts) {
        if (!node || !ctx || wsHas(lockedCompressors, node)) return;
        wsAdd(lockedCompressors, node);

        var list = wmGet(ctxCompressors, ctx);
        if (!list) { list = []; wmSet(ctxCompressors, ctx, list); }
        list.push(node);

        var paramState = _create(null);
        for (var i = 0; i < COMP_PARAM_KEYS.length; i++) {
            (function(key) {
                var param = node[key];
                if (!param || typeof param !== 'object') return;
                var neutralVal = COMP_NEUTRAL[key];

                // Obtener descriptor nativo REAL de `value` (antes de nuestro parche en AudioParam.prototype)
                var valDesc = null;
                var rawInfo = null;
                var proto = param;
                while (proto) {
                    if (!rawInfo && wmHas(nativeAudioParamInfo, proto)) {
                        rawInfo = wmGet(nativeAudioParamInfo, proto);
                    }
                    if (!valDesc) {
                        valDesc = _getOwnPropertyDescriptor(proto, 'value');
                    }
                    proto = _Object.getPrototypeOf(proto);
                }
                var nativeGet = (rawInfo && rawInfo.get) || (valDesc && valDesc.get ? valDesc.get : null);
                var nativeSet = (rawInfo && rawInfo.set) || (valDesc && valDesc.set ? valDesc.set : null);
                var backing = (initOpts && typeof initOpts[key] === 'number')
                    ? initOpts[key]
                    : (nativeGet ? _FunctionCall.call(nativeGet, param) : param.value);
                var desired = backing;
                var nativeCancel = typeof param.cancelScheduledValues === 'function'
                    ? param.cancelScheduledValues.bind(param) : null;

                function readNative() {
                    return nativeGet ? _FunctionCall.call(nativeGet, param) : backing;
                }
                function writeNative(v) {
                    backing = v;
                    if (nativeSet) {
                        try { _FunctionCall.call(nativeSet, param, v); } catch(e) {}
                    }
                }

                // Registrar en WeakMap para bloquear también llamadas vía AudioParam.prototype.*.call(param, ...)
                wmSet(lockedAudioParams, param, {
                    ctx: ctx,
                    neutralVal: neutralVal,
                    setDesired: function(v) { desired = v; },
                    enforce: function() {
                        if (nativeCancel) { try { nativeCancel(0); } catch(e) {} }
                        writeNative(neutralVal);
                    }
                });

                // Bloquear `param.value` en esta instancia (configurable:false impide `delete`)
                try {
                    _defineProperty(param, 'value', {
                        get: function() { return readNative(); },
                        set: function(v) {
                            desired = v;
                            if (isCompressorKillActive(ctx)) {
                                if (nativeCancel) { try { nativeCancel(0); } catch(e) {} }
                                writeNative(neutralVal);
                                return;
                            }
                            writeNative(v);
                        },
                        enumerable: true,
                        configurable: false
                    });
                } catch(e) {}

                // Bloquear métodos de automatización en esta instancia de AudioParam (delegando al método nativo real)
                for (var mi = 0; mi < AUDIO_PARAM_METHODS.length; mi++) {
                    (function(mName) {
                        var origM = (rawInfo && rawInfo.methods && rawInfo.methods[mName]) || param[mName];
                        if (typeof origM !== 'function') return;
                        try {
                            _defineProperty(param, mName, {
                                value: function() {
                                    if (arguments.length > 0) {
                                        if (mName === 'setValueCurveAtTime' && arguments[0] && arguments[0].length > 0) {
                                            desired = arguments[0][arguments[0].length - 1];
                                        } else if (typeof arguments[0] === 'number') {
                                            desired = arguments[0];
                                        }
                                    }
                                    if (isCompressorKillActive(ctx)) {
                                        if (nativeCancel) { try { nativeCancel(0); } catch(e) {} }
                                        writeNative(neutralVal);
                                        return this;
                                    }
                                    return _FunctionApply.call(origM, this, arguments);
                                },
                                writable: false,
                                enumerable: false,
                                configurable: false
                            });
                        } catch(e) {}
                    })(AUDIO_PARAM_METHODS[mi]);
                }

                paramState[key] = {
                    enforce: function() {
                        if (nativeCancel) { try { nativeCancel(0); } catch(e) {} }
                        writeNative(neutralVal);
                    },
                    restore: function() {
                        writeNative(desired);
                    }
                };
            })(COMP_PARAM_KEYS[i]);
        }

        var ctrl = {
            enforce: function() {
                for (var k = 0; k < COMP_PARAM_KEYS.length; k++) {
                    if (paramState[COMP_PARAM_KEYS[k]]) paramState[COMP_PARAM_KEYS[k]].enforce();
                }
            },
            restore: function() {
                for (var k = 0; k < COMP_PARAM_KEYS.length; k++) {
                    if (paramState[COMP_PARAM_KEYS[k]]) paramState[COMP_PARAM_KEYS[k]].restore();
                }
            }
        };
        wmSet(compressorControls, node, ctrl);

        if (isCompressorKillActive(ctx)) {
            ctrl.enforce();
        }
    }

    // ============================================================
    // Instalador reentrante por realm (ventana principal + iframes about:blank/srcdoc)
    // ============================================================
    function installOnWindow(win) {
        if (!win || wsHas(patchedWindows, win)) return;
        wsAdd(patchedWindows, win);

        var winNativeApply = (win.MediaStreamTrack && win.MediaStreamTrack.prototype && win.MediaStreamTrack.prototype.applyConstraints)
            ? win.MediaStreamTrack.prototype.applyConstraints : primaryApplyConstraints;

        // --------------------------------------------------------
        // 1 & 2. getUserMedia y getDisplayMedia en MediaDevices.prototype
        //    (bloquea bypass `delete navigator.mediaDevices.getUserMedia` y
        //     `MediaDevices.prototype.getUserMedia.call(...)`)
        // --------------------------------------------------------
        var mdTarget = (win.MediaDevices && win.MediaDevices.prototype)
            ? win.MediaDevices.prototype
            : (win.navigator && win.navigator.mediaDevices ? win.navigator.mediaDevices : null);

        if (mdTarget && typeof mdTarget.getUserMedia === 'function' && !wsHas(patchedProtos, mdTarget)) {
            var wrapMediaAcquire = function(origFn, isDisplay) {
                return function(c) {
                    var self = this;
                    var orig = c;
                    var origAudio = (c && typeof c === 'object') ? c.audio : undefined;
                    var shouldSanitize = isDisplay
                        ? Boolean(currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.displayMedia && c && c.audio)
                        : true;
                    var onStream = function(stream) {
                        if (stream && typeof stream.getAudioTracks === 'function') {
                            var tracks = stream.getAudioTracks();
                            for (var i = 0; i < tracks.length; i++) {
                                trackAudio(tracks[i], { isDisplay: isDisplay, origAudio: origAudio, nativeApply: winNativeApply });
                            }
                        }
                        return stream;
                    };
                    var tryTier = function(tier) {
                        var req = (shouldSanitize && tier <= 2) ? buildSanitizedConstraints(orig, tier, isDisplay) : orig;
                        var p = _FunctionCall.call(origFn, self, req);
                        if (!p || typeof p.then !== 'function') return p;
                        return p.then(onStream, function(err) {
                            if (isRetryableConstraintErr(err) && req !== orig) {
                                return tryTier(tier + 1);
                            }
                            throw err;
                        });
                    };
                    return tryTier(0);
                };
            };

            defineHardenedMethod(mdTarget, 'getUserMedia', wrapMediaAcquire(mdTarget.getUserMedia, false));
            if (typeof mdTarget.getDisplayMedia === 'function') {
                defineHardenedMethod(mdTarget, 'getDisplayMedia', wrapMediaAcquire(mdTarget.getDisplayMedia, true));
            }
            if (win.navigator && win.navigator.mediaDevices && mdTarget !== win.navigator.mediaDevices) {
                var ownGum = _getOwnPropertyDescriptor(win.navigator.mediaDevices, 'getUserMedia');
                if (ownGum && ownGum.configurable) {
                    try { delete win.navigator.mediaDevices.getUserMedia; } catch(e) {}
                }
                var ownGdm = _getOwnPropertyDescriptor(win.navigator.mediaDevices, 'getDisplayMedia');
                if (ownGdm && ownGdm.configurable) {
                    try { delete win.navigator.mediaDevices.getDisplayMedia; } catch(e) {}
                }
            }
            wsAdd(patchedProtos, mdTarget);
        }

        // --------------------------------------------------------
        // 3. getUserMedia legacy (Navigator.prototype o navigator)
        // --------------------------------------------------------
        var legacyNames = ['getUserMedia', 'webkitGetUserMedia', 'mozGetUserMedia'];
        var navProto = (win.Navigator && win.Navigator.prototype) ? win.Navigator.prototype : null;
        for (var li = 0; li < legacyNames.length; li++) {
            (function(fn) {
                var target = (navProto && typeof navProto[fn] === 'function')
                    ? navProto
                    : (win.navigator && typeof win.navigator[fn] === 'function' ? win.navigator : null);
                if (!target) return;
                var _orig = target[fn];
                defineHardenedMethod(target, fn, function(c, ok, errCb) {
                    var origAudio = (c && typeof c === 'object') ? c.audio : undefined;
                    var modified = buildSanitizedConstraints(c, 0, false);
                    var wrappedOk = function(stream) {
                        if (stream && typeof stream.getAudioTracks === 'function') {
                            var tracks = stream.getAudioTracks();
                            for (var i = 0; i < tracks.length; i++) {
                                trackAudio(tracks[i], { isDisplay: false, origAudio: origAudio, nativeApply: winNativeApply });
                            }
                        }
                        if (typeof ok === 'function') ok(stream);
                    };
                    return _FunctionCall.call(_orig, this, modified, wrappedOk, errCb);
                });
            })(legacyNames[li]);
        }

        // --------------------------------------------------------
        // 4. RTCPeerConnection — SDP Munging con rollback real + tracking
        // --------------------------------------------------------
        if (win.RTCPeerConnection && win.RTCPeerConnection.prototype && !wsHas(patchedProtos, win.RTCPeerConnection.prototype)) {
            var pcProto = win.RTCPeerConnection.prototype;
            wsAdd(patchedProtos, pcProto);

            if (typeof pcProto.setLocalDescription === 'function') {
                var _sld = pcProto.setLocalDescription;
                defineHardenedMethod(pcProto, 'setLocalDescription', function(desc) {
                    var self = this;
                    var origArgs = _FunctionCall.call(_slice, arguments);
                    var args = origArgs.slice();
                    var fallbackDesc = null;

                    if (currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.sdpMunge && desc && desc.sdp) {
                        // ¿Este SDP ya vino modificado desde createOffer/createAnswer?
                        var priorOrig = mapGet(mungedSdpToOriginal, desc.sdp);
                        if (priorOrig) {
                            fallbackDesc = { type: desc.type, sdp: priorOrig };
                        } else {
                            var munged = mungeSDP(desc.sdp);
                            if (munged !== desc.sdp) {
                                rememberMungedSdp(munged, desc.sdp);
                                args[0] = { type: desc.type, sdp: munged };
                                fallbackDesc = desc;
                            }
                        }
                    }

                    var retried = false;
                    if (fallbackDesc && typeof origArgs[1] === 'function' && typeof origArgs[2] === 'function') {
                        var origErrCb = origArgs[2];
                        args[2] = function(err) {
                            if (!retried) {
                                retried = true;
                                var retryArgs = origArgs.slice();
                                retryArgs[0] = fallbackDesc;
                                return _FunctionApply.call(_sld, self, retryArgs);
                            }
                            return origErrCb(err);
                        };
                    }

                    var res = _FunctionApply.call(_sld, self, args);
                    if (fallbackDesc && res && typeof res.then === 'function') {
                        return res.catch(function(err) {
                            if (retried) throw err;
                            retried = true;
                            var retryArgs = origArgs.slice();
                            retryArgs[0] = fallbackDesc;
                            return _FunctionApply.call(_sld, self, retryArgs);
                        });
                    }
                    return res;
                });
            }

            // NOTA: setRemoteDescription NO se intercepta deliberadamente para no alterar audio entrante.

            var wrapSdpGen = function(origFn) {
                var patchDesc = function(desc) {
                    if (currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.sdpMunge && desc && desc.sdp) {
                        var raw = desc.sdp;
                        var munged = mungeSDP(raw);
                        if (munged !== raw) {
                            rememberMungedSdp(munged, raw);
                            try { desc.sdp = munged; } catch(e) { return { type: desc.type, sdp: munged }; }
                        }
                    }
                    return desc;
                };
                return function() {
                    if (typeof arguments[0] === 'function') {
                        var args = _FunctionCall.call(_slice, arguments);
                        var origOk = args[0];
                        args[0] = function(desc) { origOk(patchDesc(desc)); };
                        return _FunctionApply.call(origFn, this, args);
                    }
                    var res = _FunctionApply.call(origFn, this, arguments);
                    if (!res || typeof res.then !== 'function') return res;
                    return res.then(patchDesc);
                };
            };

            if (typeof pcProto.createOffer === 'function') {
                defineHardenedMethod(pcProto, 'createOffer', wrapSdpGen(pcProto.createOffer));
            }
            if (typeof pcProto.createAnswer === 'function') {
                defineHardenedMethod(pcProto, 'createAnswer', wrapSdpGen(pcProto.createAnswer));
            }

            if (typeof pcProto.addTrack === 'function') {
                var _at = pcProto.addTrack;
                defineHardenedMethod(pcProto, 'addTrack', function(track) {
                    if (track && track.kind === 'audio' && !wsHas(displayAudioTracks, track)) {
                        trackAudio(track, { isDisplay: false, nativeApply: winNativeApply });
                    }
                    return _FunctionApply.call(_at, this, arguments);
                });
            }

            if (typeof pcProto.addStream === 'function') {
                var _as = pcProto.addStream;
                defineHardenedMethod(pcProto, 'addStream', function(stream) {
                    if (stream && typeof stream.getAudioTracks === 'function') {
                        var tracks = stream.getAudioTracks();
                        for (var i = 0; i < tracks.length; i++) {
                            if (!wsHas(displayAudioTracks, tracks[i])) {
                                trackAudio(tracks[i], { isDisplay: false, nativeApply: winNativeApply });
                            }
                        }
                    }
                    return _FunctionApply.call(_as, this, arguments);
                });
            }

            if (typeof pcProto.addTransceiver === 'function') {
                var _atr = pcProto.addTransceiver;
                defineHardenedMethod(pcProto, 'addTransceiver', function(trackOrKind, init) {
                    if (trackOrKind && typeof trackOrKind === 'object' && trackOrKind.kind === 'audio' && !wsHas(displayAudioTracks, trackOrKind)) {
                        trackAudio(trackOrKind, { isDisplay: false, nativeApply: winNativeApply });
                    }
                    var args = _FunctionCall.call(_slice, arguments);
                    if (currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.sdpMunge &&
                        init && _isArray(init.sendEncodings) &&
                        (trackOrKind === 'audio' || (trackOrKind && trackOrKind.kind === 'audio'))) {
                        var br = getTargetBitrate();
                        // Clonar init y sendEncodings para no romper objetos congelados (Object.freeze)
                        var clonedInit = _assign({}, init);
                        clonedInit.sendEncodings = _FunctionCall.call(_arrayMap, init.sendEncodings, function(enc) {
                            if (!enc || typeof enc !== 'object') return enc;
                            var copy = _assign({}, enc);
                            if (copy.maxBitrate !== undefined && copy.maxBitrate < br) copy.maxBitrate = br;
                            if (copy.dtx === 'enabled') copy.dtx = 'disabled';
                            return copy;
                        });
                        args[1] = clonedInit;
                    }
                    return _FunctionApply.call(_atr, this, args);
                });
            }
        }

        // --------------------------------------------------------
        // 5. RTCRtpSender.setParameters() & replaceTrack()
        // --------------------------------------------------------
        if (win.RTCRtpSender && win.RTCRtpSender.prototype && !wsHas(patchedProtos, win.RTCRtpSender.prototype)) {
            var senderProto = win.RTCRtpSender.prototype;
            wsAdd(patchedProtos, senderProto);

            if (typeof senderProto.setParameters === 'function') {
                var _sp = senderProto.setParameters;
                defineHardenedMethod(senderProto, 'setParameters', function(params) {
                    var self = this;
                    var origArgs = _FunctionCall.call(_slice, arguments);
                    var isAudio = Boolean(
                        (self.track && self.track.kind === 'audio') ||
                        (!self.track && params && _isArray(params.codecs) && params.codecs.some(function(c) {
                            return c && typeof c.mimeType === 'string' && /^audio\//i.test(c.mimeType);
                        }))
                    );
                    var snapshots = [];
                    if (isAudio && currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.sdpMunge &&
                        params && _isArray(params.encodings)) {
                        var br = getTargetBitrate();
                        for (var i = 0; i < params.encodings.length; i++) {
                            var enc = params.encodings[i];
                            if (!enc || typeof enc !== 'object') continue;
                            var snap = null;
                            try {
                                if (enc.maxBitrate !== undefined && enc.maxBitrate < br) {
                                    snap = { enc: enc, hadBr: 'maxBitrate' in enc, maxBitrate: enc.maxBitrate, hadDtx: 'dtx' in enc, dtx: enc.dtx };
                                    enc.maxBitrate = br;
                                }
                                if (enc.dtx === 'enabled') {
                                    if (!snap) snap = { enc: enc, hadBr: 'maxBitrate' in enc, maxBitrate: enc.maxBitrate, hadDtx: 'dtx' in enc, dtx: enc.dtx };
                                    enc.dtx = 'disabled';
                                }
                            } catch(e) {}
                            if (snap) snapshots.push(snap);
                        }
                    }
                    var res = _FunctionApply.call(_sp, self, origArgs);
                    if (snapshots.length > 0 && res && typeof res.then === 'function') {
                        return res.catch(function() {
                            for (var si = 0; si < snapshots.length; si++) {
                                var s = snapshots[si];
                                try {
                                    if (s.hadBr) s.enc.maxBitrate = s.maxBitrate; else delete s.enc.maxBitrate;
                                    if (s.hadDtx) s.enc.dtx = s.dtx; else delete s.enc.dtx;
                                } catch(e) {}
                            }
                            return _FunctionApply.call(_sp, self, origArgs);
                        });
                    }
                    return res;
                });
            }

            if (typeof senderProto.replaceTrack === 'function') {
                var _rt = senderProto.replaceTrack;
                defineHardenedMethod(senderProto, 'replaceTrack', function(newTrack) {
                    if (newTrack && newTrack.kind === 'audio' && !wsHas(displayAudioTracks, newTrack)) {
                        trackAudio(newTrack, { isDisplay: false, nativeApply: winNativeApply });
                    }
                    return _FunctionApply.call(_rt, this, arguments);
                });
            }
        }

        // --------------------------------------------------------
        // 6. MediaStream.clone(), MediaStreamTrack.clone(), applyConstraints() & stop()
        // --------------------------------------------------------
        if (win.MediaStream && win.MediaStream.prototype && typeof win.MediaStream.prototype.clone === 'function' &&
            !wsHas(patchedProtos, win.MediaStream.prototype)) {
            wsAdd(patchedProtos, win.MediaStream.prototype);
            var _msClone = win.MediaStream.prototype.clone;
            defineHardenedMethod(win.MediaStream.prototype, 'clone', function() {
                var clonedStream = _FunctionApply.call(_msClone, this, arguments);
                try {
                    var srcAudio = this.getAudioTracks ? this.getAudioTracks() : [];
                    var dstAudio = (clonedStream && clonedStream.getAudioTracks) ? clonedStream.getAudioTracks() : [];
                    for (var i = 0; i < srcAudio.length; i++) {
                        var st = srcAudio[i];
                        var dt = dstAudio[i];
                        if (!dt) continue;
                        if (wsHas(displayAudioTracks, st)) {
                            trackAudio(dt, { isDisplay: true, origAudio: wmGet(trackOrigConstraints, st), nativeApply: winNativeApply });
                        } else if (wsHas(localMicTracks, st) || activeMicTracks.indexOf(st) !== -1) {
                            trackAudio(dt, { isDisplay: false, origAudio: wmGet(trackOrigConstraints, st), nativeApply: winNativeApply });
                        }
                    }
                } catch(e) {}
                return clonedStream;
            });
        }

        if (win.MediaStreamTrack && win.MediaStreamTrack.prototype && !wsHas(patchedProtos, win.MediaStreamTrack.prototype)) {
            var trackProto = win.MediaStreamTrack.prototype;
            wsAdd(patchedProtos, trackProto);

            if (typeof trackProto.clone === 'function') {
                var _tClone = trackProto.clone;
                defineHardenedMethod(trackProto, 'clone', function() {
                    var cloned = _FunctionApply.call(_tClone, this, arguments);
                    if (cloned && cloned.kind === 'audio') {
                        if (wsHas(displayAudioTracks, this)) {
                            trackAudio(cloned, { isDisplay: true, origAudio: wmGet(trackOrigConstraints, this), nativeApply: winNativeApply });
                        } else if (wsHas(localMicTracks, this) || activeMicTracks.indexOf(this) !== -1) {
                            trackAudio(cloned, { isDisplay: false, origAudio: wmGet(trackOrigConstraints, this), nativeApply: winNativeApply });
                        }
                    }
                    return cloned;
                });
            }

            if (typeof trackProto.applyConstraints === 'function') {
                var _ac = winNativeApply || trackProto.applyConstraints;
                defineHardenedMethod(trackProto, 'applyConstraints', function(c) {
                    var self = this;
                    var isDisplay = wsHas(displayAudioTracks, self);
                    var isMic = !isDisplay && (wsHas(localMicTracks, self) || activeMicTracks.indexOf(self) !== -1);

                    if (self.kind === 'audio' && (isMic || isDisplay)) {
                        // Guardar constraints pedidos por la página (incluso si llama applyConstraints() vacío)
                        wmSet(trackOrigConstraints, self, (c && typeof c === 'object') ? _assign({}, c) : {});
                    }

                    var shouldEnforce = Boolean(
                        currentConfig.isActive &&
                        self.kind === 'audio' &&
                        (isMic || (isDisplay && currentConfig.protocols && currentConfig.protocols.displayMedia))
                    );

                    if (shouldEnforce) {
                        var pr = currentConfig.protocols || {};
                        var hasRules = pr.killEcho || pr.killNoise || pr.killGain || (!isDisplay && currentConfig.channelMode !== 'auto');
                        if (hasRules) {
                            // Bloquea también el bypass `track.applyConstraints()` sin argumentos (que resetea filtros a ON)
                            return applyTieredConstraints(self, c || {}, isDisplay, isMic ? notifyLiveStatus : null);
                        }
                    }

                    var res = _FunctionCall.call(_ac, self, c);
                    if (isMic && res && typeof res.then === 'function') {
                        return res.then(function(v) { notifyLiveStatus(); return v; });
                    }
                    return res;
                });
            }

            // Interceptar stop(): según especificación W3C, track.stop() NO dispara 'ended'
            if (typeof trackProto.stop === 'function') {
                var _stop = trackProto.stop;
                defineHardenedMethod(trackProto, 'stop', function() {
                    var res = _FunctionApply.call(_stop, this, arguments);
                    if (wsHas(localMicTracks, this) || activeMicTracks.indexOf(this) !== -1) {
                        var idx = activeMicTracks.indexOf(this);
                        if (idx !== -1) activeMicTracks.splice(idx, 1);
                        cleanupTracks();
                        notifyLiveStatus();
                    }
                    return res;
                });
            }
        }

        // --------------------------------------------------------
        // 7. MediaRecorder (subclases ES6, bitrate VBR en cascada y telemetría de grabación)
        // --------------------------------------------------------
        function buildBitrateCascade(desiredBr, origBr) {
            var minKeep = (typeof origBr === 'number' && origBr > 0) ? origBr : 0;
            var raw = [desiredBr, 192000, 128000];
            var out = [];
            for (var i = 0; i < raw.length; i++) {
                var v = raw[i];
                if (v <= desiredBr && v > minKeep && out.indexOf(v) === -1) out.push(v);
            }
            if (out.length === 0 && desiredBr > 0) out.push(desiredBr);
            return out;
        }

        function setRecordingState(api, active, mimeType, bitrate) {
            var snap = {
                api: api,
                active: !!active,
                mimeType: mimeType || '',
                bitrate: bitrate || null,
                updatedAt: _Date.now()
            };
            if (active) {
                activeRecording = snap;
                lastRecording = _assign({}, snap, { active: false });
            } else {
                if (activeRecording && activeRecording.api === api) activeRecording = null;
                lastRecording = snap;
            }
            notifyLiveStatus();
        }

        if (win.MediaRecorder && !wsHas(patchedProtos, win.MediaRecorder)) {
            var _MR = win.MediaRecorder;
            var WrappedMediaRecorder = function(stream, opts) {
                var target = new.target || _MR;
                var origArgs = _FunctionCall.call(_slice, arguments);
                var audioTracks = (stream && typeof stream.getAudioTracks === 'function') ? stream.getAudioTracks() : [];
                var hasAudio = audioTracks.length > 0;
                var hasVideo = Boolean(stream && typeof stream.getVideoTracks === 'function' && stream.getVideoTracks().length > 0);
                var shouldForce = Boolean(hasAudio && currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.mediaRecorder);
                var rec = null;
                var appliedBr = (opts && typeof opts.audioBitsPerSecond === 'number') ? opts.audioBitsPerSecond : null;

                if (!shouldForce) {
                    rec = _reflectConstruct(_MR, origArgs, target);
                } else {
                    var targetBr = getTargetBitrate();
                    var origBr = (opts && typeof opts.audioBitsPerSecond === 'number') ? opts.audioBitsPerSecond : 0;
                    var desiredBr = origBr > targetBr ? origBr : targetBr;
                    var baseOpts = opts ? _assign({}, opts) : {};
                    // En grabaciones solo-audio, bitsPerSecond bajo puede limitar o chocar con audioBitsPerSecond
                    if (!hasVideo && 'bitsPerSecond' in baseOpts) delete baseOpts.bitsPerSecond;
                    if (baseOpts.audioBitrateMode === 'constant') delete baseOpts.audioBitrateMode;

                    var cascade = buildBitrateCascade(desiredBr, 0);
                    for (var ci = 0; ci < cascade.length; ci++) {
                        var attemptOpts = _assign({}, baseOpts);
                        attemptOpts.audioBitsPerSecond = cascade[ci];
                        try {
                            rec = _reflectConstruct(_MR, [stream, attemptOpts], target);
                            appliedBr = cascade[ci];
                            break;
                        } catch(e) {}
                    }
                    if (!rec) {
                        rec = _reflectConstruct(_MR, origArgs, target);
                        appliedBr = (opts && typeof opts.audioBitsPerSecond === 'number') ? opts.audioBitsPerSecond : null;
                    }
                }

                if (hasAudio && rec) {
                    wmSet(recorderMeta, rec, {
                        mimeType: (rec.mimeType || (opts && opts.mimeType) || ''),
                        bitrate: appliedBr || rec.audioBitsPerSecond || null
                    });
                    if (typeof rec.addEventListener === 'function') {
                        try {
                            var onRecEnd = function() {
                                var meta = wmGet(recorderMeta, rec);
                                if (meta) setRecordingState('MediaRecorder', false, rec.mimeType || meta.mimeType, meta.bitrate);
                            };
                            rec.addEventListener('stop', onRecEnd);
                            rec.addEventListener('error', onRecEnd);
                        } catch(e) {}
                    }
                }
                return rec;
            };
            WrappedMediaRecorder.prototype = _MR.prototype;
            _setPrototypeOf(WrappedMediaRecorder, _MR);
            wsAdd(patchedProtos, WrappedMediaRecorder);
            defineHardenedMethod(win, 'MediaRecorder', WrappedMediaRecorder);

            if (_MR.prototype && !wsHas(patchedProtos, _MR.prototype)) {
                wsAdd(patchedProtos, _MR.prototype);
                if (typeof _MR.prototype.start === 'function') {
                    var _mrStart = _MR.prototype.start;
                    defineHardenedMethod(_MR.prototype, 'start', function() {
                        var res = _FunctionApply.call(_mrStart, this, arguments);
                        var meta = wmGet(recorderMeta, this);
                        if (meta) {
                            setRecordingState('MediaRecorder', true, this.mimeType || meta.mimeType, meta.bitrate || this.audioBitsPerSecond || null);
                        }
                        return res;
                    });
                }
                if (typeof _MR.prototype.stop === 'function') {
                    var _mrStop = _MR.prototype.stop;
                    defineHardenedMethod(_MR.prototype, 'stop', function() {
                        var res = _FunctionApply.call(_mrStop, this, arguments);
                        var meta = wmGet(recorderMeta, this);
                        if (meta) {
                            setRecordingState('MediaRecorder', false, this.mimeType || meta.mimeType, meta.bitrate || this.audioBitsPerSecond || null);
                        }
                        return res;
                    });
                }
            }
        }

        // --------------------------------------------------------
        // 7b. WebCodecs AudioEncoder (grabaciones modernas Opus/AAC de alta calidad)
        // --------------------------------------------------------
        if (win.AudioEncoder && win.AudioEncoder.prototype && !wsHas(patchedProtos, win.AudioEncoder.prototype)) {
            var aeProto = win.AudioEncoder.prototype;
            wsAdd(patchedProtos, aeProto);

            if (typeof aeProto.configure === 'function') {
                var _aeConfigure = aeProto.configure;
                defineHardenedMethod(aeProto, 'configure', function(config) {
                    if (!currentConfig.isActive || !currentConfig.protocols || !currentConfig.protocols.mediaRecorder ||
                        !config || typeof config !== 'object') {
                        return _FunctionApply.call(_aeConfigure, this, arguments);
                    }
                    var codec = typeof config.codec === 'string' ? config.codec.toLowerCase() : '';
                    if (/^(pcm|flac|ulaw|alaw)/i.test(codec)) {
                        return _FunctionApply.call(_aeConfigure, this, arguments);
                    }

                    var targetBr = getTargetBitrate();
                    var ceiling = codec.indexOf('opus') !== -1 ? 510000 : (/^(mp4a|aac)/i.test(codec) ? 320000 : targetBr);
                    var origBr = typeof config.bitrate === 'number' ? config.bitrate : 0;
                    var desiredBr = _Math.min(origBr > targetBr ? origBr : targetBr, ceiling);
                    var isOpus = codec.indexOf('opus') !== -1;

                    var candidates = [];
                    if (isOpus) {
                        var fullOpus = _assign({}, config);
                        fullOpus.bitrate = desiredBr;
                        if (fullOpus.bitrateMode === 'constant') fullOpus.bitrateMode = 'variable';
                        var opusCfg = (config.opus && typeof config.opus === 'object') ? _assign({}, config.opus) : {};
                        opusCfg.application = 'audio';
                        opusCfg.usedtx = false;
                        if (opusCfg.signal === 'voice') opusCfg.signal = 'auto';
                        fullOpus.opus = opusCfg;
                        candidates.push({ cfg: fullOpus, br: desiredBr });
                    }
                    var cascade = buildBitrateCascade(desiredBr, 0);
                    for (var ci = 0; ci < cascade.length; ci++) {
                        var brOnly = _assign({}, config);
                        brOnly.bitrate = cascade[ci];
                        if (brOnly.bitrateMode === 'constant') brOnly.bitrateMode = 'variable';
                        candidates.push({ cfg: brOnly, br: cascade[ci] });
                    }

                    for (var k = 0; k < candidates.length; k++) {
                        try {
                            var res = _FunctionCall.call(_aeConfigure, this, candidates[k].cfg);
                            wmSet(encoderMeta, this, { codec: config.codec || 'audio', bitrate: candidates[k].br });
                            setRecordingState('AudioEncoder', true, config.codec || 'audio', candidates[k].br);
                            return res;
                        } catch(e) {}
                    }
                    var origRes = _FunctionApply.call(_aeConfigure, this, arguments);
                    wmSet(encoderMeta, this, { codec: config.codec || 'audio', bitrate: origBr || null });
                    setRecordingState('AudioEncoder', true, config.codec || 'audio', origBr || null);
                    return origRes;
                });
            }

            if (typeof aeProto.close === 'function') {
                var _aeClose = aeProto.close;
                defineHardenedMethod(aeProto, 'close', function() {
                    var res = _FunctionApply.call(_aeClose, this, arguments);
                    var meta = wmGet(encoderMeta, this);
                    if (meta) setRecordingState('AudioEncoder', false, meta.codec, meta.bitrate);
                    return res;
                });
            }

            if (typeof aeProto.reset === 'function') {
                var _aeReset = aeProto.reset;
                defineHardenedMethod(aeProto, 'reset', function() {
                    var res = _FunctionApply.call(_aeReset, this, arguments);
                    var meta = wmGet(encoderMeta, this);
                    if (meta) setRecordingState('AudioEncoder', false, meta.codec, meta.bitrate);
                    return res;
                });
            }
        }

        // --------------------------------------------------------
        // 8. Web Audio — Aislamiento total al micrófono + Compresores irreversibles
        // --------------------------------------------------------
        function patchAudioCtxProto(Ctx) {
            if (!Ctx || !Ctx.prototype || wsHas(patchedProtos, Ctx.prototype)) return;
            wsAdd(patchedProtos, Ctx.prototype);

            if (typeof Ctx.prototype.createMediaStreamSource === 'function') {
                var _cmss = Ctx.prototype.createMediaStreamSource;
                defineHardenedMethod(Ctx.prototype, 'createMediaStreamSource', function(stream) {
                    if (streamHasLocalMic(stream)) registerMicContext(this);
                    return _FunctionApply.call(_cmss, this, arguments);
                });
            }

            if (typeof Ctx.prototype.createMediaStreamTrackSource === 'function') {
                var _cmsts = Ctx.prototype.createMediaStreamTrackSource;
                defineHardenedMethod(Ctx.prototype, 'createMediaStreamTrackSource', function(track) {
                    if (track && (wsHas(localMicTracks, track) || activeMicTracks.indexOf(track) !== -1)) {
                        registerMicContext(this);
                    }
                    return _FunctionApply.call(_cmsts, this, arguments);
                });
            }

            if (typeof Ctx.prototype.createMediaStreamDestination === 'function') {
                var _cmsd = Ctx.prototype.createMediaStreamDestination;
                defineHardenedMethod(Ctx.prototype, 'createMediaStreamDestination', function() {
                    var dest = _FunctionApply.call(_cmsd, this, arguments);
                    try {
                        if (dest && dest.stream) {
                            var list = wmGet(ctxDestStreams, this);
                            if (!list) { list = []; wmSet(ctxDestStreams, this, list); }
                            list.push(dest.stream);
                            if (wsHas(micContexts, this) && typeof dest.stream.getAudioTracks === 'function') {
                                var tracks = dest.stream.getAudioTracks();
                                for (var i = 0; i < tracks.length; i++) wsAdd(localMicTracks, tracks[i]);
                            }
                        }
                    } catch(e) {}
                    return dest;
                });
            }

            if (typeof Ctx.prototype.close === 'function') {
                var _close = Ctx.prototype.close;
                defineHardenedMethod(Ctx.prototype, 'close', function() {
                    wsDel(micContexts, this);
                    var idx = activeMicContexts.indexOf(this);
                    if (idx !== -1) activeMicContexts.splice(idx, 1);
                    return _FunctionApply.call(_close, this, arguments);
                });
            }
        }

        // Parchear createDynamicsCompressor en BaseAudioContext.prototype si existe (bloquea bypass de prototipo)
        var compHostProto = (win.BaseAudioContext && win.BaseAudioContext.prototype && typeof win.BaseAudioContext.prototype.createDynamicsCompressor === 'function')
            ? win.BaseAudioContext.prototype
            : (win.AudioContext && win.AudioContext.prototype && typeof win.AudioContext.prototype.createDynamicsCompressor === 'function'
                ? win.AudioContext.prototype : null);

        if (compHostProto && !wsHas(patchedProtos, compHostProto)) {
            var _cdc = compHostProto.createDynamicsCompressor;
            defineHardenedMethod(compHostProto, 'createDynamicsCompressor', function() {
                var node = _FunctionApply.call(_cdc, this, arguments);
                trackCompressorNode(node, this, null);
                return node;
            });
            // Solo marcar BaseAudioContext como parcheado aquí; AudioContext.prototype se parchea abajo
            if (compHostProto !== (win.AudioContext && win.AudioContext.prototype)) {
                wsAdd(patchedProtos, compHostProto);
            }
        }

        patchAudioCtxProto(win.AudioContext);
        if (win.webkitAudioContext && win.webkitAudioContext !== win.AudioContext) {
            patchAudioCtxProto(win.webkitAudioContext);
            if (!compHostProto && win.webkitAudioContext.prototype && typeof win.webkitAudioContext.prototype.createDynamicsCompressor === 'function') {
                var _wcdc = win.webkitAudioContext.prototype.createDynamicsCompressor;
                defineHardenedMethod(win.webkitAudioContext.prototype, 'createDynamicsCompressor', function() {
                    var node = _FunctionApply.call(_wcdc, this, arguments);
                    trackCompressorNode(node, this, null);
                    return node;
                });
            }
        }

        // Constructores modernos de Web Audio: DynamicsCompressorNode, MediaStreamAudioSourceNode,
        // MediaStreamTrackAudioSourceNode y MediaStreamAudioDestinationNode
        if (win.DynamicsCompressorNode && !wsHas(patchedProtos, win.DynamicsCompressorNode)) {
            var _DCN = win.DynamicsCompressorNode;
            var WrappedDCN = function(ctx, opts) {
                var target = new.target || _DCN;
                var origOpts = opts;
                var args = _FunctionCall.call(_slice, arguments);
                if (opts && typeof opts === 'object' && isCompressorKillActive(ctx)) {
                    var cleanOpts = _assign({}, opts);
                    for (var i = 0; i < COMP_PARAM_KEYS.length; i++) {
                        cleanOpts[COMP_PARAM_KEYS[i]] = COMP_NEUTRAL[COMP_PARAM_KEYS[i]];
                    }
                    args[1] = cleanOpts;
                }
                var node = _reflectConstruct(_DCN, args, target);
                trackCompressorNode(node, ctx, origOpts);
                return node;
            };
            WrappedDCN.prototype = _DCN.prototype;
            _setPrototypeOf(WrappedDCN, _DCN);
            wsAdd(patchedProtos, WrappedDCN);
            defineHardenedMethod(win, 'DynamicsCompressorNode', WrappedDCN);
        }

        if (win.MediaStreamAudioSourceNode && !wsHas(patchedProtos, win.MediaStreamAudioSourceNode)) {
            var _MSASN = win.MediaStreamAudioSourceNode;
            var WrappedMSASN = function(ctx, opts) {
                if (opts && streamHasLocalMic(opts.mediaStream)) registerMicContext(ctx);
                return _reflectConstruct(_MSASN, arguments, new.target || _MSASN);
            };
            WrappedMSASN.prototype = _MSASN.prototype;
            _setPrototypeOf(WrappedMSASN, _MSASN);
            wsAdd(patchedProtos, WrappedMSASN);
            defineHardenedMethod(win, 'MediaStreamAudioSourceNode', WrappedMSASN);
        }

        if (win.MediaStreamTrackAudioSourceNode && !wsHas(patchedProtos, win.MediaStreamTrackAudioSourceNode)) {
            var _MSTASN = win.MediaStreamTrackAudioSourceNode;
            var WrappedMSTASN = function(ctx, opts) {
                if (opts && opts.mediaStreamTrack && (wsHas(localMicTracks, opts.mediaStreamTrack) || activeMicTracks.indexOf(opts.mediaStreamTrack) !== -1)) {
                    registerMicContext(ctx);
                }
                return _reflectConstruct(_MSTASN, arguments, new.target || _MSTASN);
            };
            WrappedMSTASN.prototype = _MSTASN.prototype;
            _setPrototypeOf(WrappedMSTASN, _MSTASN);
            wsAdd(patchedProtos, WrappedMSTASN);
            defineHardenedMethod(win, 'MediaStreamTrackAudioSourceNode', WrappedMSTASN);
        }

        if (win.MediaStreamAudioDestinationNode && !wsHas(patchedProtos, win.MediaStreamAudioDestinationNode)) {
            var _MSADN = win.MediaStreamAudioDestinationNode;
            var WrappedMSADN = function(ctx, opts) {
                var dest = _reflectConstruct(_MSADN, arguments, new.target || _MSADN);
                try {
                    if (dest && dest.stream) {
                        var list = wmGet(ctxDestStreams, ctx);
                        if (!list) { list = []; wmSet(ctxDestStreams, ctx, list); }
                        list.push(dest.stream);
                        if (wsHas(micContexts, ctx) && typeof dest.stream.getAudioTracks === 'function') {
                            var tracks = dest.stream.getAudioTracks();
                            for (var i = 0; i < tracks.length; i++) wsAdd(localMicTracks, tracks[i]);
                        }
                    }
                } catch(e) {}
                return dest;
            };
            WrappedMSADN.prototype = _MSADN.prototype;
            _setPrototypeOf(WrappedMSADN, _MSADN);
            wsAdd(patchedProtos, WrappedMSADN);
            defineHardenedMethod(win, 'MediaStreamAudioDestinationNode', WrappedMSADN);
        }

        // --------------------------------------------------------
        // 8b. AudioParam.prototype — Bloquear bypass directo vía AudioParam.prototype.*.call(comp.ratio, ...)
        // --------------------------------------------------------
        if (win.AudioParam && win.AudioParam.prototype && !wsHas(patchedProtos, win.AudioParam.prototype)) {
            var apProto = win.AudioParam.prototype;
            wsAdd(patchedProtos, apProto);
            var rawMethods = _create(null);
            var rawApEntry = { get: null, set: null, methods: rawMethods };
            wmSet(nativeAudioParamInfo, apProto, rawApEntry);
            try {
                var apValDesc = _getOwnPropertyDescriptor(apProto, 'value');
                if (apValDesc && apValDesc.set && apValDesc.get) {
                    var _apGet = apValDesc.get;
                    var _apSet = apValDesc.set;
                    rawApEntry.get = _apGet;
                    rawApEntry.set = _apSet;
                    _defineProperty(apProto, 'value', {
                        get: function() { return _FunctionCall.call(_apGet, this); },
                        set: function(v) {
                            var entry = wmGet(lockedAudioParams, this);
                            if (entry) {
                                entry.setDesired(v);
                                if (isCompressorKillActive(entry.ctx)) {
                                    entry.enforce();
                                    return;
                                }
                            }
                            _FunctionCall.call(_apSet, this, v);
                        },
                        enumerable: apValDesc.enumerable,
                        configurable: false
                    });
                }
                for (var ami = 0; ami < AUDIO_PARAM_METHODS.length; ami++) {
                    (function(mName) {
                        var origFn = apProto[mName];
                        if (typeof origFn !== 'function') return;
                        rawMethods[mName] = origFn;
                        defineHardenedMethod(apProto, mName, function() {
                            var entry = wmGet(lockedAudioParams, this);
                            if (entry) {
                                if (arguments.length > 0) {
                                    if (mName === 'setValueCurveAtTime' && arguments[0] && arguments[0].length > 0) {
                                        entry.setDesired(arguments[0][arguments[0].length - 1]);
                                    } else if (typeof arguments[0] === 'number') {
                                        entry.setDesired(arguments[0]);
                                    }
                                }
                                if (isCompressorKillActive(entry.ctx)) {
                                    entry.enforce();
                                    return this;
                                }
                            }
                            return _FunctionApply.call(origFn, this, arguments);
                        });
                    })(AUDIO_PARAM_METHODS[ami]);
                }
            } catch(e) {}
        }

        // --------------------------------------------------------
        // 9. AudioWorklet.addModule — Detección pasiva para telemetría honesta
        //    (Sin fetch, sin Blob, sin código remoto — 100% compatible con CWS)
        // --------------------------------------------------------
        if (win.AudioWorklet && win.AudioWorklet.prototype && typeof win.AudioWorklet.prototype.addModule === 'function' &&
            !wsHas(patchedProtos, win.AudioWorklet.prototype)) {
            wsAdd(patchedProtos, win.AudioWorklet.prototype);
            var _addMod = win.AudioWorklet.prototype.addModule;
            defineHardenedMethod(win.AudioWorklet.prototype, 'addModule', function() {
                wsAdd(loadedWorklets, this);
                hasAnyLoadedWorklet = true;
                if (activeMicTracks.length > 0) notifyLiveStatus();
                return _FunctionApply.call(_addMod, this, arguments);
            });
        }

        // --------------------------------------------------------
        // 10. AudioNode — Forzar Estéreo (EXPERIMENTAL, solo contexto de mic, con fallback)
        // --------------------------------------------------------
        if (win.AudioNode && win.AudioNode.prototype && !wsHas(patchedProtos, win.AudioNode.prototype)) {
            wsAdd(patchedProtos, win.AudioNode.prototype);
            try {
                var _ccDesc = _getOwnPropertyDescriptor(win.AudioNode.prototype, 'channelCount');
                var _ccmDesc = _getOwnPropertyDescriptor(win.AudioNode.prototype, 'channelCountMode');

                if (_ccDesc && _ccDesc.set && _ccDesc.get) {
                    var _ccSet = _ccDesc.set;
                    var _ccGet = _ccDesc.get;
                    _defineProperty(win.AudioNode.prototype, 'channelCount', {
                        get: function() { return _FunctionCall.call(_ccGet, this); },
                        set: function(val) {
                            if (currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.forceStereoNode &&
                                this.context && wsHas(micContexts, this.context) && val === 1) {
                                try {
                                    _FunctionCall.call(_ccSet, this, 2);
                                    return;
                                } catch(e) {}
                            }
                            _FunctionCall.call(_ccSet, this, val);
                        },
                        enumerable: _ccDesc.enumerable,
                        configurable: false
                    });
                }

                if (_ccmDesc && _ccmDesc.set && _ccmDesc.get) {
                    var _ccmSet = _ccmDesc.set;
                    var _ccmGet = _ccmDesc.get;
                    _defineProperty(win.AudioNode.prototype, 'channelCountMode', {
                        get: function() { return _FunctionCall.call(_ccmGet, this); },
                        set: function(val) {
                            if (currentConfig.isActive && currentConfig.protocols && currentConfig.protocols.forceStereoNode &&
                                this.context && wsHas(micContexts, this.context)) {
                                try {
                                    _FunctionCall.call(_ccmSet, this, 'explicit');
                                    return;
                                } catch(e) {}
                            }
                            _FunctionCall.call(_ccmSet, this, val);
                        },
                        enumerable: _ccmDesc.enumerable,
                        configurable: false
                    });
                }
            } catch(e) {}
        }

        // --------------------------------------------------------
        // 11. Protección síncrona contra bypass por iframes about:blank / srcdoc
        // --------------------------------------------------------
        if (win.HTMLIFrameElement && win.HTMLIFrameElement.prototype && !wsHas(patchedProtos, win.HTMLIFrameElement.prototype)) {
            wsAdd(patchedProtos, win.HTMLIFrameElement.prototype);
            try {
                var cwDesc = _getOwnPropertyDescriptor(win.HTMLIFrameElement.prototype, 'contentWindow');
                if (cwDesc && cwDesc.get) {
                    var origCwGet = cwDesc.get;
                    _defineProperty(win.HTMLIFrameElement.prototype, 'contentWindow', {
                        get: function() {
                            var cw = _FunctionCall.call(origCwGet, this);
                            if (cw) {
                                try {
                                    if (!wsHas(patchedWindows, cw) && cw.document) {
                                        installOnWindow(cw);
                                    }
                                } catch(e) {}
                            }
                            return cw;
                        },
                        enumerable: cwDesc.enumerable,
                        configurable: false
                    });
                }

                var cdDesc = _getOwnPropertyDescriptor(win.HTMLIFrameElement.prototype, 'contentDocument');
                if (cdDesc && cdDesc.get) {
                    var origCdGet = cdDesc.get;
                    _defineProperty(win.HTMLIFrameElement.prototype, 'contentDocument', {
                        get: function() {
                            var cd = _FunctionCall.call(origCdGet, this);
                            if (cd) {
                                try {
                                    var cw = cd.defaultView;
                                    if (cw && !wsHas(patchedWindows, cw)) {
                                        installOnWindow(cw);
                                    }
                                } catch(e) {}
                            }
                            return cd;
                        },
                        enumerable: cdDesc.enumerable,
                        configurable: false
                    });
                }
            } catch(e) {}
        }
    }

    installOnWindow(window);
})();
