(function() {
    // ============================================================
    // RAW MIC AUDIO ENFORCER v2.8.0
    // Intercepción dinámica de audio WebRTC / Web Audio (solo micrófono).
    // ============================================================
    if (window.__rawMicEnforcerInjected) return;
    window.__rawMicEnforcerInjected = true;

    var LOG = '[Raw Mic Enforcer]';

    function getTargetBitrate() {
        return currentConfig.targetBitrate || 320000;
    }

    // Configuración por defecto: ACTIVO por defecto para evitar la ventana ciega
    // durante el tiempo que tarda content.js en enviar la config real.
    // Si el usuario lo apagó, content.js lo corregirá en <50ms.
    var currentConfig = {
        isActive: true,
        targetBitrate: 320000,
        channelMode: 'auto',
        profileDomain: null,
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

    // Tracks de audio locales activos y AudioContexts asociados al micrófono
    var activeTracks = [];
    var micContexts = new WeakSet();
    var ctxCompressors = new WeakMap();

    function cleanupTracks() {
        activeTracks = activeTracks.filter(function(t) {
            return t && t.readyState === 'live';
        });
    }

    function notifyLiveStatus() {
        try {
            window.postMessage({
                type: 'RAW_MIC_LIVE_UPDATE',
                status: getLiveMicStatus()
            }, '*');
        } catch(e) {}
    }

    function trackLocalAudio(t) {
        if (!t || t.kind !== 'audio') return;
        t.__rawMicLocal = true;
        if (activeTracks.indexOf(t) === -1) {
            activeTracks.push(t);
        }
        if (!t.__rawMicEndedHooked && typeof t.addEventListener === 'function') {
            t.__rawMicEndedHooked = true;
            t.addEventListener('ended', function() {
                cleanupTracks();
                notifyLiveStatus();
            });
        }
        cleanupTracks();
        notifyLiveStatus();
    }

    function applyChannelMode(obj) {
        if (currentConfig.channelMode === '1') obj.channelCount = { ideal: 1 };
        else if (currentConfig.channelMode === '2') obj.channelCount = { ideal: 2 };
    }

    var nativeApplyConstraints = (window.MediaStreamTrack && MediaStreamTrack.prototype.applyConstraints)
        ? MediaStreamTrack.prototype.applyConstraints
        : null;

    function reapplyFilters() {
        cleanupTracks();
        if (!currentConfig.isActive || activeTracks.length === 0) {
            notifyLiveStatus();
            return;
        }
        var p = currentConfig.protocols;
        var clean = {};
        if (p.killEcho) ECHO_FILTERS.forEach(function(f) { clean[f] = false; });
        if (p.killNoise) NOISE_FILTERS.forEach(function(f) { clean[f] = false; });
        if (p.killGain) GAIN_FILTERS.forEach(function(f) { clean[f] = false; });
        applyChannelMode(clean);
        if (Object.keys(clean).length === 0) {
            notifyLiveStatus();
            return;
        }
        activeTracks.forEach(function(track) {
            try {
                var applyFn = nativeApplyConstraints || track.applyConstraints;
                if (typeof applyFn !== 'function') return;
                var res = applyFn.call(track, clean);
                if (res && typeof res.then === 'function') {
                    res.then(notifyLiveStatus, function() {
                        // Fallback estándar si un driver rechaza keys goog*
                        var std = {};
                        if (p.killEcho) std.echoCancellation = false;
                        if (p.killNoise) { std.noiseSuppression = false; std.voiceIsolation = false; }
                        if (p.killGain) std.autoGainControl = false;
                        applyChannelMode(std);
                        try {
                            var r2 = applyFn.call(track, std);
                            if (r2 && typeof r2.then === 'function') r2.then(notifyLiveStatus, notifyLiveStatus);
                        } catch(e2) {}
                    });
                }
            } catch(e) {}
        });
        console.log(LOG, 'Filtros re-aplicados en ' + activeTracks.length + ' track(s) activo(s).');
    }

    function getLiveMicStatus() {
        cleanupTracks();
        return {
            isActive: !!currentConfig.isActive,
            profileDomain: currentConfig.profileDomain || null,
            channelMode: currentConfig.channelMode || 'auto',
            targetBitrate: getTargetBitrate(),
            protocols: {
                killEcho: currentConfig.protocols.killEcho !== false,
                killNoise: currentConfig.protocols.killNoise !== false,
                killGain: currentConfig.protocols.killGain !== false
            },
            tracks: activeTracks.map(function(t) {
                var s = {};
                try { s = t.getSettings ? t.getSettings() : {}; } catch(e) {}
                return {
                    label: t.label || 'Micrófono',
                    sampleRate: s.sampleRate || null,
                    channelCount: s.channelCount || null,
                    echoCancellation: s.echoCancellation,
                    noiseSuppression: s.noiseSuppression,
                    autoGainControl: s.autoGainControl
                };
            })
        };
    }

    // Escuchar actualizaciones dinámicas y consultas de estado desde content.js (solo mismo frame)
    window.addEventListener('message', function(event) {
        if (!event || event.source !== window || !event.data) return;
        if (event.data.type === 'RAW_MIC_CONFIG_UPDATE' && event.data.config) {
            currentConfig = event.data.config;
            console.log(LOG, 'Estado actualizado:', currentConfig);
            reapplyFilters();
        } else if (event.data.type === 'RAW_MIC_GET_STATUS' && event.data.reqId) {
            window.postMessage({
                type: 'RAW_MIC_STATUS_RESPONSE',
                reqId: event.data.reqId,
                status: getLiveMicStatus()
            }, '*');
        }
    });

    // Solicitar estado a content.js inmediatamente
    window.postMessage({ type: 'RAW_MIC_REQUEST_CONFIG' }, '*');

    // Grupos de filtros separados por categoría (W3C estándar + Chromium legacy)
    var ECHO_FILTERS = ['echoCancellation', 'googEchoCancellation',
        'googExperimentalEchoCancellation', 'googDAEchoCancellation'];
    var NOISE_FILTERS = ['noiseSuppression', 'googNoiseSuppression',
        'googExperimentalNoiseSuppression', 'googHighpassFilter',
        'googNoiseReduction', 'googTypingNoiseDetection', 'googBeamforming', 'voiceIsolation'];
    var GAIN_FILTERS = ['autoGainControl', 'googAutoGainControl',
        'googExperimentalAutoGainControl', 'googAudioMirroring', 'googDucking'];

    function getFiltersToKill(standardOnly) {
        var p = currentConfig.protocols;
        var list = [];
        if (standardOnly) {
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

    // ============================================================
    // 1. HELPER: Clonar y desactivar filtros (soporta W3C, advanced, mandatory y optional)
    // ============================================================
    function sanitizeAudioObject(audioObj, standardOnly) {
        var filtersToKill = getFiltersToKill(standardOnly);
        var cloned = (audioObj === true) ? {} : Object.assign({}, audioObj);

        if (filtersToKill.length > 0) {
            filtersToKill.forEach(function(f) { cloned[f] = false; });

            if (Array.isArray(cloned.advanced)) {
                cloned.advanced = cloned.advanced.map(function(adv) {
                    if (!adv || typeof adv !== 'object') return adv;
                    var copy = Object.assign({}, adv);
                    filtersToKill.forEach(function(f) {
                        if (copy[f] !== undefined) copy[f] = false;
                    });
                    return copy;
                });
            }

            if (cloned.mandatory && typeof cloned.mandatory === 'object') {
                var mand = Object.assign({}, cloned.mandatory);
                filtersToKill.forEach(function(f) {
                    if (mand[f] !== undefined) mand[f] = false;
                });
                cloned.mandatory = mand;
            }

            if (Array.isArray(cloned.optional)) {
                cloned.optional = cloned.optional.map(function(opt) {
                    if (!opt || typeof opt !== 'object') return opt;
                    var copy = Object.assign({}, opt);
                    filtersToKill.forEach(function(f) {
                        if (copy[f] !== undefined) copy[f] = false;
                    });
                    return copy;
                });
            }
        }

        applyChannelMode(cloned);
        return cloned;
    }

    function buildSanitizedConstraints(constraints, standardOnly) {
        if (!currentConfig.isActive) return constraints;
        if (!constraints || !constraints.audio) return constraints;
        var p = currentConfig.protocols;
        if (!p.killEcho && !p.killNoise && !p.killGain && currentConfig.channelMode === 'auto') {
            return constraints;
        }
        var out = Object.assign({}, constraints);
        out.audio = sanitizeAudioObject(constraints.audio, standardOnly);
        return out;
    }

    // ============================================================
    // 2. HELPER: SDP Munging — Forzar Opus a máxima calidad en pistas locales
    //    Preserva parámetros existentes y evita stereo=1 en sendrecv
    //    (RFC 7587: stereo=1 indica preferencia de RECEPCIÓN, afectando audio entrante).
    // ============================================================
    function mungeAudioSection(section, eol) {
        var lineEnd = eol || '\r\n';
        var m = section.match(/a=rtpmap:(\d+)\s+opus\/48000(?:\/\d+)?/i);
        if (!m) return section;

        var pt = m[1];
        var br = getTargetBitrate();
        var isSendOnly = /a=sendonly(\r?\n|$)/i.test(section);

        var fmtpRe = new RegExp('(a=fmtp:' + pt + '\\s)([^\\r\\n]*)');
        var existing = {};
        var order = [];

        var fm = section.match(fmtpRe);
        if (fm && fm[2]) {
            fm[2].split(';').forEach(function(pair) {
                var trimmed = pair.trim();
                if (!trimmed) return;
                var eq = trimmed.indexOf('=');
                if (eq > 0) {
                    var k = trimmed.slice(0, eq).trim();
                    var v = trimmed.slice(eq + 1).trim();
                    if (!(k in existing)) order.push(k);
                    existing[k] = v;
                }
            });
        }

        function setParam(k, v) {
            if (!(k in existing)) order.push(k);
            existing[k] = String(v);
        }

        setParam('minptime', 10);
        setParam('maxaveragebitrate', br);
        setParam('usedtx', 0);
        setParam('useinbandfec', 1);
        setParam('cbr', 1);
        if (currentConfig.channelMode !== '1') {
            setParam('sprop-stereo', 1);
            if (isSendOnly) setParam('stereo', 1);
        } else {
            setParam('sprop-stereo', 0);
            if (isSendOnly) setParam('stereo', 0);
        }

        var hq = order.map(function(k) { return k + '=' + existing[k]; }).join(';');

        if (fmtpRe.test(section)) {
            section = section.replace(fmtpRe, '$1' + hq);
        } else {
            var mapRe = new RegExp('(a=rtpmap:' + pt + '[^\\r\\n]*)');
            section = section.replace(mapRe, '$1' + lineEnd + 'a=fmtp:' + pt + ' ' + hq);
        }

        // Eliminar límites de banda restrictivos en esta sección
        section = section.replace(/\r?\nb=(AS|TIAS|CT):\d+(?=\r?\n|$)/g, '');

        return section;
    }

    function mungeSDP(sdp) {
        if (!currentConfig.isActive || !currentConfig.protocols.sdpMunge) return sdp;
        if (!sdp) return sdp;

        var eol = sdp.indexOf('\r\n') !== -1 ? '\r\n' : '\n';
        var parts = sdp.split(eol + 'm=');
        for (var i = 1; i < parts.length; i++) {
            var part = 'm=' + parts[i];
            if (/^m=audio/i.test(part)) {
                // NUNCA tocar secciones recvonly o inactive (audio entrante o inactivo)
                if (!/a=(recvonly|inactive)(\r?\n|$)/i.test(part)) {
                    part = mungeAudioSection(part, eol);
                }
            }
            parts[i] = part.slice(2);
        }

        return parts.join(eol + 'm=');
    }

    // ============================================================
    // 3. getUserMedia — API moderna (con fallback ante OverconstrainedError)
    // ============================================================
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        var _gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = function(c) {
            var orig = c;
            var modified = buildSanitizedConstraints(c, false);
            if (currentConfig.isActive && modified && modified.audio) {
                console.log(LOG, 'getUserMedia interceptado.', modified);
            }
            var onStream = function(stream) {
                stream.getAudioTracks().forEach(trackLocalAudio);
                return stream;
            };
            return _gum(modified).then(onStream, function(err) {
                if (err && err.name === 'OverconstrainedError' && modified !== orig) {
                    console.warn(LOG, 'OverconstrainedError — reintentando con constraints W3C estándar.');
                    var std = buildSanitizedConstraints(orig, true);
                    return _gum(std).then(onStream, function(err2) {
                        if (err2 && err2.name === 'OverconstrainedError') {
                            console.warn(LOG, 'OverconstrainedError persistente — usando constraints originales.');
                            return _gum(orig).then(onStream);
                        }
                        throw err2;
                    });
                }
                throw err;
            });
        };
    }

    // ============================================================
    // 4. getDisplayMedia — Captura de pantalla con audio del sistema (con fallback)
    // ============================================================
    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
        var _gdm = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getDisplayMedia = function(c) {
            var orig = c;
            var req = c;
            if (currentConfig.isActive && currentConfig.protocols.displayMedia && c && c.audio) {
                req = buildSanitizedConstraints(c, false);
                console.log(LOG, 'getDisplayMedia interceptado — filtros de audio del sistema bloqueados.');
            }
            var onStream = function(stream) {
                if (currentConfig.isActive && currentConfig.protocols.displayMedia) {
                    stream.getAudioTracks().forEach(trackLocalAudio);
                }
                return stream;
            };
            return _gdm(req).then(onStream, function(err) {
                if (err && err.name === 'OverconstrainedError' && req !== orig) {
                    var std = buildSanitizedConstraints(orig, true);
                    return _gdm(std).then(onStream, function(err2) {
                        if (err2 && err2.name === 'OverconstrainedError') {
                            return _gdm(orig).then(onStream);
                        }
                        throw err2;
                    });
                }
                throw err;
            });
        };
    }

    // ============================================================
    // 5. getUserMedia — API legacy
    // ============================================================
    ['getUserMedia', 'webkitGetUserMedia', 'mozGetUserMedia'].forEach(function(fn) {
        if (navigator[fn]) {
            var _orig = navigator[fn].bind(navigator);
            navigator[fn] = function(c, ok, err) {
                var modified = buildSanitizedConstraints(c, false);
                if (currentConfig.isActive) {
                    console.log(LOG, fn + ' legacy interceptado.');
                }
                var wrappedOk = function(stream) {
                    if (stream && stream.getAudioTracks) {
                        stream.getAudioTracks().forEach(trackLocalAudio);
                    }
                    if (typeof ok === 'function') ok(stream);
                };
                return _orig(modified, wrappedOk, err);
            };
        }
    });

    // ============================================================
    // 6. RTCPeerConnection — SDP Munging
    // ============================================================
    if (window.RTCPeerConnection) {
        var proto = RTCPeerConnection.prototype;

        var _sld = proto.setLocalDescription;
        proto.setLocalDescription = function(desc) {
            var self = this;
            var origArgs = Array.prototype.slice.call(arguments);
            var args = origArgs.slice();
            var modified = false;
            if (currentConfig.isActive && currentConfig.protocols.sdpMunge && desc && desc.sdp) {
                var munged = mungeSDP(desc.sdp);
                if (munged !== desc.sdp) {
                    args[0] = { type: desc.type, sdp: munged };
                    modified = true;
                    console.log(LOG, 'SDP local modificado → Opus ' + (getTargetBitrate()/1000) + 'kbps CBR.');
                }
            }
            var res = _sld.apply(self, args);
            if (modified && res && typeof res.then === 'function') {
                return res.catch(function(err) {
                    console.warn(LOG, 'setLocalDescription rechazó SDP modificado — reintentando original:', err && err.name);
                    return _sld.apply(self, origArgs);
                });
            }
            return res;
        };

        // NOTA: setRemoteDescription NO se intercepta deliberadamente.
        // El SDP remoto describe los streams entrantes (lo que escuchamos de otros usuarios).
        // Modificarlo corrompe la decodificación de audio entrante (dobla canales o genera eco en Discord/Meet).

        var _co = proto.createOffer;
        proto.createOffer = function() {
            // Soporta tanto Promesas modernas como callbacks legacy createOffer(ok, err, opts)
            if (typeof arguments[0] === 'function') {
                var args = Array.prototype.slice.call(arguments);
                var origOk = args[0];
                args[0] = function(offer) {
                    if (currentConfig.isActive && currentConfig.protocols.sdpMunge && offer && offer.sdp) {
                        offer.sdp = mungeSDP(offer.sdp);
                    }
                    origOk(offer);
                };
                return _co.apply(this, args);
            }
            var res = _co.apply(this, arguments);
            if (!res || typeof res.then !== 'function') return res;
            return res.then(function(offer) {
                if (currentConfig.isActive && currentConfig.protocols.sdpMunge && offer && offer.sdp) {
                    offer.sdp = mungeSDP(offer.sdp);
                    console.log(LOG, 'Offer SDP modificado.');
                }
                return offer;
            });
        };

        var _ca = proto.createAnswer;
        proto.createAnswer = function() {
            if (typeof arguments[0] === 'function') {
                var args = Array.prototype.slice.call(arguments);
                var origOk = args[0];
                args[0] = function(answer) {
                    if (currentConfig.isActive && currentConfig.protocols.sdpMunge && answer && answer.sdp) {
                        answer.sdp = mungeSDP(answer.sdp);
                    }
                    origOk(answer);
                };
                return _ca.apply(this, args);
            }
            var res = _ca.apply(this, arguments);
            if (!res || typeof res.then !== 'function') return res;
            return res.then(function(answer) {
                if (currentConfig.isActive && currentConfig.protocols.sdpMunge && answer && answer.sdp) {
                    answer.sdp = mungeSDP(answer.sdp);
                    console.log(LOG, 'Answer SDP modificado.');
                }
                return answer;
            });
        };

        if (proto.addTrack) {
            var _at = proto.addTrack;
            proto.addTrack = function(track) {
                if (track && track.kind === 'audio') {
                    trackLocalAudio(track);
                }
                return _at.apply(this, arguments);
            };
        }

        if (proto.addTransceiver) {
            var _atr = proto.addTransceiver;
            proto.addTransceiver = function(trackOrKind, init) {
                if (trackOrKind && typeof trackOrKind === 'object' && trackOrKind.kind === 'audio') {
                    trackLocalAudio(trackOrKind);
                }
                if (currentConfig.isActive && currentConfig.protocols.sdpMunge &&
                    init && Array.isArray(init.sendEncodings) &&
                    (trackOrKind === 'audio' || (trackOrKind && trackOrKind.kind === 'audio'))) {
                    var br = getTargetBitrate();
                    init.sendEncodings.forEach(function(enc) {
                        if (enc.maxBitrate !== undefined && enc.maxBitrate < br) enc.maxBitrate = br;
                        if (enc.dtx === 'enabled') enc.dtx = 'disabled';
                    });
                }
                return _atr.apply(this, arguments);
            };
        }
    }

    // ============================================================
    // 7. RTCRtpSender.setParameters() & replaceTrack()
    // ============================================================
    if (window.RTCRtpSender && RTCRtpSender.prototype.setParameters) {
        var _sp = RTCRtpSender.prototype.setParameters;
        RTCRtpSender.prototype.setParameters = function(params) {
            var self = this;
            var origArgs = arguments;
            var isAudio = self.track && self.track.kind === 'audio';
            var snapshots = [];
            if (isAudio && currentConfig.isActive && currentConfig.protocols.sdpMunge && params && params.encodings) {
                var br = getTargetBitrate();
                params.encodings.forEach(function(enc) {
                    var snap = null;
                    if (enc.maxBitrate !== undefined && enc.maxBitrate < br) {
                        snap = { enc: enc, maxBitrate: enc.maxBitrate, dtx: enc.dtx };
                        console.log(LOG, 'Bitrate audio ' + enc.maxBitrate + ' → ' + br);
                        enc.maxBitrate = br;
                    }
                    if (enc.dtx === 'enabled') {
                        if (!snap) snap = { enc: enc, maxBitrate: enc.maxBitrate, dtx: enc.dtx };
                        enc.dtx = 'disabled';
                    }
                    if (snap) snapshots.push(snap);
                });
            }
            var res = _sp.apply(self, origArgs);
            if (snapshots.length > 0 && res && typeof res.then === 'function') {
                return res.catch(function() {
                    // Restaurar valores originales si el navegador/sitio rechazó la modificación
                    snapshots.forEach(function(s) {
                        s.enc.maxBitrate = s.maxBitrate;
                        s.enc.dtx = s.dtx;
                    });
                    return _sp.apply(self, origArgs);
                });
            }
            return res;
        };
    }

    if (window.RTCRtpSender && RTCRtpSender.prototype.replaceTrack) {
        var _rt = RTCRtpSender.prototype.replaceTrack;
        RTCRtpSender.prototype.replaceTrack = function(newTrack) {
            if (newTrack && newTrack.kind === 'audio') {
                trackLocalAudio(newTrack);
            }
            return _rt.apply(this, arguments);
        };
    }

    // ============================================================
    // 8. RTCRtpSender — Encoded Transform API (Insertable Streams)
    //    Desactivado por defecto: Meet y Discord (E2EE) usan esto para
    //    encriptación de paquetes, no para filtros de micrófono.
    // ============================================================
    if (window.RTCRtpSender && RTCRtpSender.prototype.createEncodedStreams) {
        var _ces = RTCRtpSender.prototype.createEncodedStreams;
        RTCRtpSender.prototype.createEncodedStreams = function() {
            var streams = _ces.apply(this, arguments);
            var isAudio = this.track && this.track.kind === 'audio';
            if (isAudio && currentConfig.isActive && currentConfig.protocols.encodedTransform) {
                try {
                    streams.readable.pipeTo(streams.writable);
                    console.log(LOG, 'Encoded Transform (audio) interceptado → passthrough activado.');
                } catch(e) {}
            }
            return streams;
        };
    }

    // ============================================================
    // 9. MediaStream.clone(), MediaStreamTrack.clone() & applyConstraints()
    // ============================================================
    if (window.MediaStream && MediaStream.prototype.clone) {
        var _msClone = MediaStream.prototype.clone;
        MediaStream.prototype.clone = function() {
            var clonedStream = _msClone.apply(this, arguments);
            try {
                var srcAudio = this.getAudioTracks ? this.getAudioTracks() : [];
                var dstAudio = (clonedStream && clonedStream.getAudioTracks) ? clonedStream.getAudioTracks() : [];
                srcAudio.forEach(function(t, idx) {
                    if ((t.__rawMicLocal || activeTracks.indexOf(t) !== -1) && dstAudio[idx]) {
                        trackLocalAudio(dstAudio[idx]);
                    }
                });
            } catch(e) {}
            return clonedStream;
        };
    }

    if (window.MediaStreamTrack && MediaStreamTrack.prototype.clone) {
        var _clone = MediaStreamTrack.prototype.clone;
        MediaStreamTrack.prototype.clone = function() {
            var cloned = _clone.apply(this, arguments);
            var isLocal = this.__rawMicLocal || (activeTracks.indexOf(this) !== -1);
            if (isLocal && cloned && cloned.kind === 'audio') {
                trackLocalAudio(cloned);
            }
            return cloned;
        };
    }

    if (window.MediaStreamTrack && MediaStreamTrack.prototype.applyConstraints) {
        var _ac = nativeApplyConstraints || MediaStreamTrack.prototype.applyConstraints;
        MediaStreamTrack.prototype.applyConstraints = function(c) {
            var self = this;
            var isLocal = self.__rawMicLocal || (activeTracks.indexOf(self) !== -1);
            var req = c;
            if (currentConfig.isActive && self.kind === 'audio' && isLocal && c) {
                var pr = currentConfig.protocols;
                if (pr.killEcho || pr.killNoise || pr.killGain || currentConfig.channelMode !== 'auto') {
                    req = sanitizeAudioObject(c, false);
                    console.log(LOG, 'applyConstraints interceptado en track local.');
                }
            }
            var res = _ac.call(self, req);
            if (isLocal && res && typeof res.then === 'function') {
                return res.then(function(v) {
                    notifyLiveStatus();
                    return v;
                }, function(err) {
                    if (err && err.name === 'OverconstrainedError' && req !== c) {
                        var std = sanitizeAudioObject(c, true);
                        return _ac.call(self, std).then(function(v) {
                            notifyLiveStatus();
                            return v;
                        }, function() {
                            return _ac.call(self, c);
                        });
                    }
                    throw err;
                });
            }
            return res;
        };
    }

    // ============================================================
    // 10. MediaRecorder (preserva subclases ES6 y solo toca streams con audio)
    // ============================================================
    if (window.MediaRecorder) {
        var _MR = window.MediaRecorder;
        var WrappedMediaRecorder = function(stream, opts) {
            var hasAudio = Boolean(stream && stream.getAudioTracks && stream.getAudioTracks().length > 0);
            var finalOpts = opts ? Object.assign({}, opts) : {};
            if (hasAudio && currentConfig.isActive && currentConfig.protocols.mediaRecorder) {
                finalOpts.audioBitsPerSecond = getTargetBitrate();
                console.log(LOG, 'MediaRecorder → ' + (getTargetBitrate()/1000) + 'kbps.');
            }
            var args = opts !== undefined || (hasAudio && currentConfig.isActive && currentConfig.protocols.mediaRecorder)
                ? [stream, finalOpts]
                : [stream];
            return Reflect.construct(_MR, args, new.target || _MR);
        };
        WrappedMediaRecorder.prototype = _MR.prototype;
        Object.setPrototypeOf(WrappedMediaRecorder, _MR);
        window.MediaRecorder = WrappedMediaRecorder;
    }

    // ============================================================
    // 11. AudioContext — Aislar Web Audio SOLO a contextos de micrófono
    //     Neutraliza compresores creados antes o después de conectar el mic,
    //     sin tocar jamás AudioContexts de reproducción / audio entrante.
    // ============================================================
    function neutralizeCompressor(node) {
        try {
            node.threshold.value = 0;
            node.knee.value = 0;
            node.ratio.value = 1;   // 1:1 = passthrough
            node.attack.value = 0;
            node.release.value = 0.25;
            console.log(LOG, 'DynamicsCompressor neutralizado (contexto de micrófono).');
        } catch(e) {}
    }

    function patchCtx(Ctx) {
        if (!Ctx || !Ctx.prototype || Ctx.prototype.__rawMicPatched) return;
        Ctx.prototype.__rawMicPatched = true;

        if (Ctx.prototype.createMediaStreamSource) {
            var _cmss = Ctx.prototype.createMediaStreamSource;
            Ctx.prototype.createMediaStreamSource = function(stream) {
                try {
                    if (stream && stream.getAudioTracks) {
                        var hasLocalMic = stream.getAudioTracks().some(function(t) {
                            return t.__rawMicLocal || activeTracks.indexOf(t) !== -1;
                        });
                        if (hasLocalMic) {
                            micContexts.add(this);
                            if (currentConfig.isActive && currentConfig.protocols.compressorKill) {
                                var pending = ctxCompressors.get(this);
                                if (pending) pending.forEach(neutralizeCompressor);
                            }
                        }
                    }
                } catch(e) {}
                return _cmss.apply(this, arguments);
            };
        }

        if (Ctx.prototype.createDynamicsCompressor) {
            var _cc = Ctx.prototype.createDynamicsCompressor;
            Ctx.prototype.createDynamicsCompressor = function() {
                var node = _cc.apply(this, arguments);
                var list = ctxCompressors.get(this);
                if (!list) { list = []; ctxCompressors.set(this, list); }
                list.push(node);
                if (currentConfig.isActive && currentConfig.protocols.compressorKill && micContexts.has(this)) {
                    neutralizeCompressor(node);
                }
                return node;
            };
        }
    }
    patchCtx(window.AudioContext);
    if (window.webkitAudioContext && window.webkitAudioContext !== window.AudioContext) {
        patchCtx(window.webkitAudioContext);
    }

    // ============================================================
    // 12 & 13. AudioWorklet.addModule — Monitoreo y WorkletFetch (EXPERIMENTAL)
    //     Sin instanciar AudioContext en document_start y sin romper
    //     subclases de AudioWorkletNode (Google Meet, Discord, etc.).
    // ============================================================
    if (window.AudioWorklet && AudioWorklet.prototype && AudioWorklet.prototype.addModule) {
        var _addModuleReal = AudioWorklet.prototype.addModule;
        AudioWorklet.prototype.addModule = function(url, opts) {
            var self = this;
            if (currentConfig.isActive && currentConfig.protocols.audioWorklet) {
                console.log(LOG, 'AudioWorklet.addModule detectado: ' + url);
            }
            if (!currentConfig.isActive || !currentConfig.protocols.workletFetch) {
                return _addModuleReal.call(self, url, opts);
            }
            console.log(LOG, '[EXPERIMENTAL] WorkletFetch: interceptando módulo → ' + url);
            return fetch(url, { credentials: 'same-origin' })
                .then(function(r) {
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    return r.text();
                })
                .then(function(code) {
                    var passthroughPrefix = [
                        ';(function(){',
                        '  var __rp = (typeof registerProcessor !== "undefined") ? registerProcessor : null;',
                        '  if (!__rp) return;',
                        '  registerProcessor = function(name, processorClass) {',
                        '    if (processorClass && processorClass.prototype) {',
                        '      processorClass.prototype.process = function(inputs, outputs) {',
                        '        try {',
                        '          for (var i = 0; i < inputs.length; i++) {',
                        '            for (var j = 0; j < (inputs[i] || []).length; j++) {',
                        '              if (outputs[i] && outputs[i][j] && inputs[i][j]) {',
                        '                outputs[i][j].set(inputs[i][j]);',
                        '              }',
                        '            }',
                        '          }',
                        '        } catch(e) {}',
                        '        return true;',
                        '      };',
                        '    }',
                        '    return __rp(name, processorClass);',
                        '  };',
                        '})();'
                    ].join('\n');
                    var wrappedCode = passthroughPrefix + '\n' + code;
                    var blob = new Blob([wrappedCode], { type: 'application/javascript' });
                    var blobUrl = URL.createObjectURL(blob);
                    console.log(LOG, '[EXPERIMENTAL] WorkletFetch: blob listo, cargando módulo parcheado.');
                    return _addModuleReal.call(self, blobUrl, opts).then(function(res) {
                        URL.revokeObjectURL(blobUrl);
                        return res;
                    }, function(err) {
                        URL.revokeObjectURL(blobUrl);
                        throw err;
                    });
                })
                .catch(function(e) {
                    console.warn(LOG, '[EXPERIMENTAL] WorkletFetch fallback (sin interceptar): ' + e.message);
                    return _addModuleReal.call(self, url, opts);
                });
        };
    }

    // ============================================================
    // 14. AudioNode — Forzar Estéreo (EXPERIMENTAL, solo contexto de mic)
    // ============================================================
    if (window.AudioNode && AudioNode.prototype) {
        try {
            var _ccDesc = Object.getOwnPropertyDescriptor(AudioNode.prototype, 'channelCount');
            var _ccmDesc = Object.getOwnPropertyDescriptor(AudioNode.prototype, 'channelCountMode');

            if (_ccDesc && _ccDesc.set) {
                var _ccSet = _ccDesc.set;
                Object.defineProperty(AudioNode.prototype, 'channelCount', {
                    get: function() { return _ccDesc.get.call(this); },
                    set: function(val) {
                        if (currentConfig.isActive && currentConfig.protocols.forceStereoNode &&
                            this.context && micContexts.has(this.context) && val === 1) {
                            console.log(LOG, '[EXPERIMENTAL] channelCount interceptado (mic): forzando 2 canales');
                            val = 2;
                        }
                        _ccSet.call(this, val);
                    },
                    configurable: true
                });
            }

            if (_ccmDesc && _ccmDesc.set) {
                var _ccmSet = _ccmDesc.set;
                Object.defineProperty(AudioNode.prototype, 'channelCountMode', {
                    get: function() { return _ccmDesc.get.call(this); },
                    set: function(val) {
                        if (currentConfig.isActive && currentConfig.protocols.forceStereoNode &&
                            this.context && micContexts.has(this.context)) {
                            val = 'explicit';
                        }
                        _ccmSet.call(this, val);
                    },
                    configurable: true
                });
            }
        } catch(e) {
            console.log(LOG, 'Error al parchear AudioNode.prototype: ' + e.message);
        }
    }

    console.log(
        '%c' + LOG + ' v2.8.0 — Protección de Audio Inicializada (MAIN world)',
        'color: #00ff88; font-weight: bold; font-size: 13px;'
    );
})();
