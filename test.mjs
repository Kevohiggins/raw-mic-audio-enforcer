import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadInjectEnv() {
    const listeners = [];
    const posted = [];
    let lastLocalDesc = null;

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

    const sandbox = {
        console: { log() {}, warn() {} },
        navigator: {
            mediaDevices: {
                getUserMedia: async (c) => {
                    const track = {
                        kind: 'audio',
                        readyState: 'live',
                        label: 'Mic Test',
                        applyConstraints: () => Promise.resolve(),
                        getSettings: () => ({ sampleRate: 48000, channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false })
                    };
                    return {
                        constraints: c,
                        getAudioTracks: () => [track]
                    };
                }
            }
        },
        RTCPeerConnection: MockRTCPeerConnection,
        RTCRtpSender: { prototype: { setParameters(p) { return p; } } },
        AudioContext: MockAudioContext,
        MediaStreamTrack: { prototype: { applyConstraints(c) { return c; } } },
        addEventListener(ev, fn) { if (ev === 'message') listeners.push(fn); },
        postMessage(data) { posted.push(data); }
    };
    sandbox.window = sandbox;

    const code = fs.readFileSync(new URL('./inject.js', import.meta.url), 'utf8');
    vm.runInNewContext(code, sandbox);

    function setConfig(cfg) {
        listeners.forEach(fn => fn({ data: { type: 'RAW_MIC_CONFIG_UPDATE', config: cfg } }));
    }

    return { sandbox, setConfig, getLastLocalDesc: () => lastLocalDesc, posted, listeners };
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

    // recvonly and video must stay completely untouched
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

test('DynamicsCompressor is only neutralized in microphone AudioContexts, not playback contexts', async () => {
    const { sandbox } = loadInjectEnv();

    // Playback context (no local mic)
    const playbackCtx = new sandbox.AudioContext();
    const playbackComp = playbackCtx.createDynamicsCompressor();
    assert.equal(playbackComp.ratio.value, 12);

    // Mic context
    const micStream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    const micCtx = new sandbox.AudioContext();
    micCtx.createMediaStreamSource(micStream);
    const micComp = micCtx.createDynamicsCompressor();
    assert.equal(micComp.ratio.value, 1);
});

test('channelMode auto does not force channelCount in getUserMedia', async () => {
    const { sandbox } = loadInjectEnv();
    const stream = await sandbox.navigator.mediaDevices.getUserMedia({ audio: true });
    assert.equal(stream.constraints.audio.echoCancellation, false);
    assert.equal(stream.constraints.audio.channelCount, undefined);
});
