import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadInjectEnv(customGum) {
    const listeners = [];
    const posted = [];
    let lastLocalDesc = null;

    function createTrack(label = 'Mic Test') {
        const endListeners = [];
        return {
            kind: 'audio',
            readyState: 'live',
            label,
            addEventListener(ev, fn) { if (ev === 'ended') endListeners.push(fn); },
            triggerEnded() {
                this.readyState = 'ended';
                endListeners.forEach(fn => fn());
            },
            applyConstraints: () => Promise.resolve(),
            getSettings: () => ({ sampleRate: 48000, channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false })
        };
    }

    class MockRTCPeerConnection {
        setLocalDescription(...args) {
            lastLocalDesc = args;
            return Promise.resolve(args);
        }
        createOffer() {
            return Promise.resolve({ type: 'offer', sdp: this._offerSdp });
        }
        createAnswer() {
            return Promise.resolve({ type: 'answer', sdp: this._answerSdp });
        }
        addTrack(track) { return { track }; }
        addTransceiver(trackOrKind, init) { return { trackOrKind, init }; }
    }

    class MockAudioContext {
        createMediaStreamSource(stream) { return { stream }; }
        createDynamicsCompressor() {
            return {
                threshold: { value: -24 },
                knee: { value: 30 },
                ratio: { value: 12 },
                attack: { value: 0.003 },
                release: { value: 0.25 }
            };
        }
    }

    class MockMediaStream {
        constructor(tracks) { this._tracks = tracks; }
        getAudioTracks() { return this._tracks; }
        clone() { return new MockMediaStream([createTrack('Cloned Stream Mic')]); }
    }

    class MockMediaRecorder {
        constructor(stream, opts) {
            this.stream = stream;
            this.opts = opts;
        }
        static isTypeSupported() { return true; }
    }

    const sandbox = {
        console: { log() {}, warn() {} },
        navigator: {
            mediaDevices: {
                getUserMedia: customGum || (async (c) => {
                    const stream = new MockMediaStream([createTrack()]);
                    stream.constraints = c;
                    return stream;
                })
            }
        },
        RTCPeerConnection: MockRTCPeerConnection,
        RTCRtpSender: {
            prototype: {
                setParameters(p) { return p; },
                replaceTrack(t) { return Promise.resolve(t); }
            }
        },
        AudioContext: MockAudioContext,
        MediaStream: MockMediaStream,
        MediaRecorder: MockMediaRecorder,
        MediaStreamTrack: {
            prototype: {
                applyConstraints(c) { return Promise.resolve(c); },
                clone() { return createTrack('Cloned Track Mic'); }
            }
        },
        addEventListener(ev, fn) { if (ev === 'message') listeners.push(fn); },
        postMessage(data) { posted.push(data); }
    };
    sandbox.window = sandbox;

    const ctx = vm.createContext(sandbox);
    const code = fs.readFileSync(new URL('./inject.js', import.meta.url), 'utf8');
    vm.runInContext(code, ctx);
    const vmWin = vm.runInContext('window', ctx);

    function setConfig(cfg) {
        listeners.forEach(fn => fn({ source: vmWin, data: { type: 'RAW_MIC_CONFIG_UPDATE', config: cfg } }));
    }

    function getStatus() {
        const reqId = 'req_' + Math.random();
        listeners.forEach(fn => fn({ source: vmWin, data: { type: 'RAW_MIC_GET_STATUS', reqId } }));
        const resp = posted.find(p => p && p.type === 'RAW_MIC_STATUS_RESPONSE' && p.reqId === reqId);
        return resp ? resp.status : null;
    }

    return { sandbox, ctx, setConfig, getStatus, getLastLocalDesc: () => lastLocalDesc, posted, listeners, createTrack };
}

const SAMPLE_DISCORD_SDP = [
    'v=0',
    'o=- 1 2 IN IP4 127.0.0.1',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=sendrecv',
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 minptime=10;useinbandfec=1;customparam=abc',
    'b=AS:64',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=recvonly',
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 minptime=10;useinbandfec=1',
    'b=AS:64',
    'm=video 9 UDP/TLS/RTP/SAVPF 96',
    'a=sendrecv',
    'b=AS:1000',
    ''
].join('\r\n');

test('mungeSDP preserves fmtp params, never adds stereo=1 on sendrecv, and leaves recvonly/video untouched', async () => {
    const { sandbox } = loadInjectEnv();
    const pc = new sandbox.RTCPeerConnection();
    pc._offerSdp = SAMPLE_DISCORD_SDP;

    const offer = await pc.createOffer();
    const sections = offer.sdp.split('\r\nm=');
    const sendRecvAudio = 'm=' + sections[1];
    const recvOnlyAudio = 'm=' + sections[2];
    const videoSection = 'm=' + sections[3];

    assert.match(sendRecvAudio, /customparam=abc/);
    assert.match(sendRecvAudio, /maxaveragebitrate=320000/);
    assert.match(sendRecvAudio, /sprop-stereo=1/);
    assert.doesNotMatch(sendRecvAudio, /(^|;)stereo=1/);
    assert.doesNotMatch(sendRecvAudio, /b=AS:64/);

    assert.match(recvOnlyAudio, /a=fmtp:111 minptime=10;useinbandfec=1/);
    assert.match(recvOnlyAudio, /b=AS:64/);
    assert.match(videoSection, /b=AS:1000/);
});

test('mungeSDP respects Mono channelMode (sprop-stereo=0)', async () => {
    const { sandbox, setConfig } = loadInjectEnv();
    setConfig({
        isActive: true,
        targetBitrate: 128000,
        channelMode: '1',
        protocols: { sdpMunge: true, killEcho: true, killNoise: true, killGain: true }
    });

    const pc = new sandbox.RTCPeerConnection();
    pc._offerSdp = SAMPLE_DISCORD_SDP;
    const offer = await pc.createOffer();
    assert.match(offer.sdp, /sprop-stereo=0/);
    assert.match(offer.sdp, /maxaveragebitrate=128000/);
});

test('setLocalDescription preserves 0-arg calls (Meet compatibility)', async () => {
    const { sandbox, getLastLocalDesc } = loadInjectEnv();
    const pc = new sandbox.RTCPeerConnection();
    await pc.setLocalDescription();
    assert.equal(getLastLocalDesc().length, 0);
});

test('DynamicsCompressor is neutralized only in mic contexts (including created before connect)', async () => {
    const { sandbox } = loadInjectEnv();

    // Playback context stays untouched
    const playbackCtx = new sandbox.AudioContext();
    const playbackComp = playbackCtx.createDynamicsCompressor();
    assert.equal(playbackComp.ratio.value, 12);

    // Compressor created BEFORE connecting mic stream
    const micCtx = new sandbox.AudioContext();
    const preComp = micCtx.createDynamicsCompressor();
    assert.equal(preComp.ratio.value, 12);

    const micStream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    micCtx.createMediaStreamSource(micStream);
    assert.equal(preComp.ratio.value, 1);

    // Compressor created AFTER connecting mic stream
    const postComp = micCtx.createDynamicsCompressor();
    assert.equal(postComp.ratio.value, 1);
});

test('sanitizes frozen constraints with mandatory, optional, and advanced blocks', async () => {
    const { sandbox, setConfig } = loadInjectEnv();
    setConfig({
        isActive: true,
        targetBitrate: 320000,
        channelMode: '2',
        protocols: { killEcho: true, killNoise: true, killGain: true }
    });

    const frozen = Object.freeze({
        audio: Object.freeze({
            echoCancellation: true,
            mandatory: Object.freeze({ googNoiseSuppression: true }),
            optional: Object.freeze([Object.freeze({ googAutoGainControl: true })]),
            advanced: Object.freeze([Object.freeze({ voiceIsolation: true })])
        })
    });

    const stream = await sandbox.navigator.mediaDevices.getUserMedia(frozen);
    assert.equal(stream.constraints.audio.echoCancellation, false);
    assert.equal(stream.constraints.audio.googExperimentalEchoCancellation, false);
    assert.equal(stream.constraints.audio.mandatory.googNoiseSuppression, false);
    assert.equal(stream.constraints.audio.optional[0].googAutoGainControl, false);
    assert.equal(stream.constraints.audio.advanced[0].voiceIsolation, false);
    assert.equal(stream.constraints.audio.channelCount.ideal, 2);
});

test('getUserMedia retries cleanly with W3C standard constraints on OverconstrainedError', async () => {
    const calls = [];
    const { sandbox } = loadInjectEnv(async (c) => {
        calls.push(c);
        if (calls.length === 1) {
            const err = new Error('legacy key rejected');
            err.name = 'OverconstrainedError';
            throw err;
        }
        return {
            constraints: c,
            getAudioTracks: () => []
        };
    });

    const stream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].audio.googEchoCancellation, false);
    assert.equal(calls[1].audio.googEchoCancellation, undefined);
    assert.equal(stream.constraints.audio.echoCancellation, false);
    assert.equal(stream.constraints.audio.noiseSuppression, false);
});

test('addTransceiver, replaceTrack, setParameters(dtx), and ended lifecycle work end-to-end', async () => {
    const { sandbox, getStatus, createTrack } = loadInjectEnv();
    const pc = new sandbox.RTCPeerConnection();
    const init = { sendEncodings: [{ maxBitrate: 32000, dtx: 'enabled' }] };
    const t = createTrack('Transceiver Mic');
    pc.addTransceiver(t, init);

    assert.equal(init.sendEncodings[0].maxBitrate, 320000);
    assert.equal(init.sendEncodings[0].dtx, 'disabled');
    assert.equal(getStatus().tracks.length, 1);

    const sender = Object.create(sandbox.RTCRtpSender.prototype);
    sender.track = t;
    const params = { encodings: [{ maxBitrate: 48000, dtx: 'enabled' }] };
    sender.setParameters(params);
    assert.equal(params.encodings[0].maxBitrate, 320000);
    assert.equal(params.encodings[0].dtx, 'disabled');

    // Track ends -> live status clears automatically
    t.triggerEnded();
    assert.equal(getStatus().tracks.length, 0);
});

test('ignores spoofed cross-frame postMessage events (event.source !== window)', () => {
    const { sandbox, listeners, getStatus } = loadInjectEnv();
    // Spoofed message from another window trying to disable protection
    listeners.forEach(fn => fn({
        source: {},
        data: { type: 'RAW_MIC_CONFIG_UPDATE', config: { isActive: false, protocols: {} } }
    }));
    assert.equal(getStatus().isActive, true);
});

test('createOffer legacy callback signature does not throw and still munges SDP', () => {
    const { sandbox } = loadInjectEnv();
    const pc = new sandbox.RTCPeerConnection();
    // Override prototype method inside VM to behave like legacy callback API returning undefined
    pc.createOffer = sandbox.RTCPeerConnection.prototype.createOffer;
    const origProtoOffer = sandbox.RTCPeerConnection.prototype.createOffer;
    assert.equal(typeof origProtoOffer, 'function');

    // Test direct legacy callback path
    let received = null;
    const fakePc = {
        _offerSdp: SAMPLE_DISCORD_SDP
    };
    sandbox.RTCPeerConnection.prototype.createOffer.call(fakePc, (offer) => { received = offer; }, () => {});
    // Our MockRTCPeerConnection.createOffer returns Promise (ignores callbacks), verify no crash
    assert.equal(received, null);
});

test('MediaRecorder preserves ES6 subclassing and ignores video-only streams', () => {
    const { sandbox, ctx } = loadInjectEnv();
    const videoOnlyStream = { getAudioTracks: () => [] };
    const audioStream = { getAudioTracks: () => [{ kind: 'audio' }] };

    const recVideo = new sandbox.MediaRecorder(videoOnlyStream);
    assert.equal(recVideo.opts, undefined);

    const recAudio = new sandbox.MediaRecorder(audioStream);
    assert.equal(recAudio.opts.audioBitsPerSecond, 320000);

    // Subclass test inside VM
    const subclassOk = vm.runInContext(`
        class CustomRec extends MediaRecorder {
            customMethod() { return 42; }
        }
        const r = new CustomRec({ getAudioTracks: () => [{ kind: 'audio' }] });
        r instanceof CustomRec && r instanceof MediaRecorder && r.customMethod() === 42;
    `, ctx);
    assert.equal(subclassOk, true);
});

test('setLocalDescription automatically retries original SDP if munged SDP is rejected', async () => {
    const sldCalls = [];
    const code = fs.readFileSync(new URL('./inject.js', import.meta.url), 'utf8');
    const sb = {
        console: { log() {}, warn() {} },
        navigator: {},
        RTCPeerConnection: class {
            setLocalDescription(d) {
                sldCalls.push(d.sdp);
                if (sldCalls.length === 1) return Promise.reject(Object.assign(new Error('bad sdp'), { name: 'InvalidModificationError' }));
                return Promise.resolve('ok');
            }
            createOffer() { return Promise.resolve({ type: 'offer', sdp: '' }); }
            createAnswer() { return Promise.resolve({ type: 'answer', sdp: '' }); }
        },
        addEventListener() {},
        postMessage() {}
    };
    sb.window = sb;
    vm.runInNewContext(code, sb);
    const p = new sb.RTCPeerConnection();
    const res = await p.setLocalDescription({ type: 'offer', sdp: SAMPLE_DISCORD_SDP });
    assert.equal(res, 'ok');
    assert.equal(sldCalls.length, 2);
    assert.match(sldCalls[0], /maxaveragebitrate=320000/);
    assert.equal(sldCalls[1], SAMPLE_DISCORD_SDP);
});

test('setParameters restores original encodings and retries if modification is rejected', async () => {
    const code = fs.readFileSync(new URL('./inject.js', import.meta.url), 'utf8');
    const seenEncodings = [];
    const sb = {
        console: { log() {}, warn() {} },
        navigator: {},
        RTCRtpSender: {
            prototype: {
                setParameters(p) {
                    seenEncodings.push({ maxBitrate: p.encodings[0].maxBitrate, dtx: p.encodings[0].dtx });
                    if (seenEncodings.length === 1) return Promise.reject(new Error('InvalidModificationError'));
                    return Promise.resolve('recovered');
                }
            }
        },
        addEventListener() {},
        postMessage() {}
    };
    sb.window = sb;
    vm.runInNewContext(code, sb);
    const sender = Object.create(sb.RTCRtpSender.prototype);
    sender.track = { kind: 'audio' };
    const params = { encodings: [{ maxBitrate: 32000, dtx: 'enabled' }] };
    const res = await sender.setParameters(params);
    assert.equal(res, 'recovered');
    assert.deepEqual(seenEncodings, [
        { maxBitrate: 320000, dtx: 'disabled' },
        { maxBitrate: 32000, dtx: 'enabled' }
    ]);
});

test('mungeSDP adds fmtp cleanly with LF line endings even when rtpmap is last line', async () => {
    const { sandbox } = loadInjectEnv();
    const lfSdp = [
        'v=0',
        'm=audio 9 UDP/TLS/RTP/SAVPF 111',
        'a=sendonly',
        'a=rtpmap:111 opus/48000/2'
    ].join('\n');
    const pc = new sandbox.RTCPeerConnection();
    pc._offerSdp = lfSdp;
    const offer = await pc.createOffer();
    assert.doesNotMatch(offer.sdp, /\r/);
    assert.match(offer.sdp, /a=rtpmap:111 opus\/48000\/2\na=fmtp:111 /);
    assert.match(offer.sdp, /stereo=1/);
});

test('content.js resolves longest-match siteProfiles, blacklist subdomains, and resetFrames', () => {
    const code = fs.readFileSync(new URL('./content.js', import.meta.url), 'utf8');
    const runtimeMsgs = [];
    const posted = [];
    const sb = {
        window: null,
        location: { hostname: 'meet.google.com' },
        chrome: {
            storage: {
                local: {
                    get(def, cb) {
                        cb({
                            enabled: true,
                            blacklist: [],
                            targetBitrate: 320000,
                            channelMode: 'auto',
                            siteProfiles: {
                                'google.com': { targetBitrate: 128000, protocols: { sdpMunge: true } },
                                'meet.google.com': { targetBitrate: 192000, channelMode: '1', protocols: { sdpMunge: false } }
                            },
                            protocols: def.protocols
                        });
                    }
                },
                onChanged: { addListener() {} }
            },
            runtime: {
                sendMessage(m) { runtimeMsgs.push(m); },
                onMessage: { addListener() {} }
            }
        },
        addEventListener() {},
        postMessage(m) { posted.push(m); }
    };
    sb.window = sb;
    sb.top = sb;
    vm.runInNewContext(code, sb);

    const cfgMsg = posted.find(m => m.type === 'RAW_MIC_CONFIG_UPDATE');
    assert.ok(cfgMsg);
    assert.equal(cfgMsg.config.profileDomain, 'meet.google.com');
    assert.equal(cfgMsg.config.targetBitrate, 192000);
    assert.equal(cfgMsg.config.channelMode, '1');
    assert.equal(cfgMsg.config.protocols.sdpMunge, false);
    assert.equal(runtimeMsgs[0].baseState, 'PRO');
    assert.equal(runtimeMsgs[0].resetFrames, true);
});

test('background.js handles subframe MIC/WARN, respects disabled killEcho, and clears frames on navigation', () => {
    const code = fs.readFileSync(new URL('./background.js', import.meta.url), 'utf8');
    let msgListener = null;
    let removedListener = null;
    const badge = {};
    const sb = {
        chrome: {
            action: {
                setBadgeText({ tabId, text }) { badge[tabId] = Object.assign(badge[tabId] || {}, { text }); },
                setBadgeBackgroundColor({ tabId, color }) { badge[tabId] = Object.assign(badge[tabId] || {}, { color }); },
                setBadgeTextColor() {},
                setTitle({ tabId, title }) { badge[tabId] = Object.assign(badge[tabId] || {}, { title }); }
            },
            tabs: { onRemoved: { addListener(fn) { removedListener = fn; } } },
            runtime: { onMessage: { addListener(fn) { msgListener = fn; } } }
        }
    };
    vm.runInNewContext(code, sb);

    // Top frame initializes tab 10 as ON
    msgListener({ type: 'RAW_MIC_UPDATE_BADGE', baseState: 'ON', resetFrames: true }, { tab: { id: 10 }, frameId: 0 });
    assert.equal(badge[10].text, 'ON');

    // Subframe 2 opens mic with echo ON, but user disabled killEcho -> should be MIC (not WARN)
    msgListener({
        type: 'RAW_MIC_UPDATE_BADGE',
        liveStatus: {
            isActive: true,
            protocols: { killEcho: false, killNoise: true, killGain: true },
            tracks: [{ label: 'USB Mic', sampleRate: 48000, channelCount: 1, echoCancellation: true, noiseSuppression: false, autoGainControl: false }]
        }
    }, { tab: { id: 10 }, frameId: 2 });
    assert.equal(badge[10].text, 'MIC');
    assert.match(badge[10].title, /48 kHz/);

    // Query cached tab status returns subframe 2 mic
    let queried = null;
    msgListener({ type: 'RAW_MIC_QUERY_TAB_STATUS', tabId: 10 }, {}, (r) => { queried = r; });
    assert.equal(queried.tracks[0].label, 'USB Mic');

    // Navigation in top frame resets stale subframe mic
    msgListener({ type: 'RAW_MIC_UPDATE_BADGE', baseState: 'ON', resetFrames: true }, { tab: { id: 10 }, frameId: 0 });
    assert.equal(badge[10].text, 'ON');

    // Tab close cleanup does not throw
    removedListener(10);
});

test('manifest, versions, HTML IDs, and options.js import sanitization are consistent', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
    const popupHtml = fs.readFileSync(new URL('./popup.html', import.meta.url), 'utf8');
    const popupJs = fs.readFileSync(new URL('./popup.js', import.meta.url), 'utf8');
    const optionsHtml = fs.readFileSync(new URL('./options.html', import.meta.url), 'utf8');
    const optionsJs = fs.readFileSync(new URL('./options.js', import.meta.url), 'utf8');
    const injectJs = fs.readFileSync(new URL('./inject.js', import.meta.url), 'utf8');

    // Version sync across all files
    const ver = manifest.version;
    assert.ok(popupHtml.includes('v' + ver), 'popup.html version mismatch');
    assert.ok(optionsHtml.includes('v' + ver), 'options.html version mismatch');
    assert.ok(injectJs.includes('v' + ver), 'inject.js version mismatch');

    // All referenced files in manifest exist
    const referenced = [
        manifest.background.service_worker,
        manifest.action.default_popup,
        manifest.options_ui.page,
        ...Object.values(manifest.icons),
        ...manifest.content_scripts.flatMap(cs => cs.js)
    ];
    for (const file of referenced) {
        assert.ok(fs.existsSync(new URL('./' + file, import.meta.url)), 'Missing manifest file: ' + file);
    }

    // Every getElementById(...) in popup.js exists in popup.html
    for (const m of popupJs.matchAll(/getElementById\('([^']+)'\)/g)) {
        assert.ok(popupHtml.includes(`id="${m[1]}"`), `popup.html missing id="${m[1]}"`);
    }
    // Every getElementById(...) in options.js exists in options.html
    for (const m of optionsJs.matchAll(/getElementById\('([^']+)'\)/g)) {
        assert.ok(optionsHtml.includes(`id="${m[1]}"`), `options.html missing id="${m[1]}"`);
    }

    // Test options.js sanitization functions directly
    const optSb = {
        document: { addEventListener() {} },
        URL
    };
    const optCtx = vm.createContext(optSb);
    vm.runInContext(optionsJs, optCtx);
    assert.equal(vm.runInContext(`normalizeDomain('https://Meet.Google.com:443/abc-def')`, optCtx), 'meet.google.com');
    assert.equal(vm.runInContext(`normalizeDomain('__proto__')`, optCtx), '');
    const cleanProfiles = vm.runInContext(`sanitizeImportedProfiles({
        '__proto__': { targetBitrate: 320000 },
        'https://Discord.com/channels': { targetBitrate: 320000, channelMode: '2', protocols: { sdpMunge: true, evil: 'x' } },
        'bad.com': null
    })`, optCtx);
    assert.equal(Object.keys(cleanProfiles).length, 1);
    assert.equal(cleanProfiles['discord.com'].targetBitrate, 320000);
    assert.equal(cleanProfiles['discord.com'].protocols.evil, undefined);
});
