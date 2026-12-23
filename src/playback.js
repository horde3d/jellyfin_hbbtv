var overlayTimer = null;
var timelineTimer = null;

var currentVideo = null;
var playbackGeneration = 0;
var currentPlayMethod = 'DirectPlay';

var normalChoice = null;
var seekPreview = null;
var seekTimer = null;
var clockSample = null;
var bufferState = '';

var nativeControls = false;
var currentMediaSourceId = null;
var currentTranscodeContainer = 'mp4';
var containerFallbackTried = false;
var currentForceTranscode = false;
var playbackRequestedStart = 0;
var playbackStreamOffset = 0;
var pausedStreamPosition = null;
var playbackInfoSource = null;

var sessionOutput = null;
var audioCheckTimer = null;
var selectedAudioIndex = null;
var playbackInfoOptions = null;
var playbackStatusTimer = null;
var playbackStatusRequest = 0;
var oipfVideo = null;
var oipfInitTimer = null;
var playbackLoadTimer = null;
var playbackStartedAt = 0;
var playbackSeeked = false;
var reportTimer = null;
var started = false;
var resumeSeconds = 0;
var playSessionId = null;

function formatTime(seconds) {
    var total = Math.max(0, Math.floor(seconds));
    var h = Math.floor(total / 3600);
    var m = Math.floor(total / 60) % 60;
    var s = total % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

function playbackDuration() {
    var duration = currentVideo && currentVideo.RunTimeTicks ? currentVideo.RunTimeTicks / 10000000 : 0;
    if (!(duration > 0) && (!oipfVideo || started)) {
        duration = oipfVideo ? oipfVideo.playTime / 1000 : element('video').duration;
        if (typeof duration === 'number' && isFinite(duration) && duration > 0) {
            duration += playbackStreamOffset;
        }
    }
    return typeof duration === 'number' && isFinite(duration) && duration > 0 ? duration : 0;
}

function updateTimeline() {
    var position = playbackPosition();
    if (started && (logRun || testRun)) {
        sampleClock(position, new Date().getTime());
    }
    if (seekPreview !== null) {
        position = seekPreview;
    }
    var duration = playbackDuration();
    element('timeCurrent').textContent = formatTime(position);
    element('timeTotal').textContent = duration ? formatTime(duration) : '--:--';
    element('timeFill').style.width = duration ? Math.min(100, position / duration * 100) + '%' : '0%';
}

// Shows the playback overlay and hides it again after a few seconds, unless paused
function showPlayerOverlay() {
    element('appContainer').className = 'playing';
    if (started && playbackInfoSource) {
        updatePlayerFormat();
    }
    updateTimeline();
    if (!timelineTimer) {
        timelineTimer = setInterval(updateTimeline, 500);
    }
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(function hideOverlay() {
        if (screen !== 'player') {
            return;
        }
        if (audioMenu || transcodeMenu || testRun || (oipfVideo && !started) || playbackPaused()) {
            overlayTimer = setTimeout(hideOverlay, 1000);
            return;
        }
        element('appContainer').className = 'playing overlayHidden';
    }, 5000);
}

function playDirect(item, startSeconds) {
    profileIndex = 0;
    nativeControls = false;
    receiverLines = null;
    testSummary = null;
    lastVideo = item;
    manualVideo = null;
    normalChoice = preferredChoice();
    playVideo(item, false, null, startSeconds);
}

function restartForControls() {
    if (testRun && testRun.focused) {
        return false;
    }
    var choice = playbackChoices[profileIndex];
    return currentPlayMethod !== 'DirectPlay' && !(choice.container && nativeControls);
}

function playbackPosition() {
    if (!started) {
        return playbackRequestedStart;
    }
    if (pausedStreamPosition !== null && playbackPaused()) {
        return pausedStreamPosition;
    }
    var position = oipfVideo ? oipfVideo.playPosition / 1000 : element('video').currentTime;
    return typeof position === 'number' && isFinite(position) ?
        Math.max(0, playbackStreamOffset + position) : playbackStreamOffset;
}

function playbackPaused() {
    return oipfVideo ? oipfVideo.playState === 2 ||
        (oipfVideo.playState === 0 && pausedStreamPosition !== null) : element('video').paused;
}

function cancelSeekPreview() {
    clearTimeout(seekTimer);
    seekTimer = null;
    seekPreview = null;
}

function queueSeek(delta) {
    if (!started) {
        status('Wait for playback to start before seeking.');
        return;
    }
    var generation = playbackGeneration;
    var duration = playbackDuration();
    var base = seekPreview === null ? playbackPosition() : seekPreview;
    seekPreview = Math.max(0, Math.min(base + delta, duration ? duration - 1 : Infinity));
    status('Seek to ' + formatTime(seekPreview));
    clearTimeout(seekTimer);
    seekTimer = setTimeout(function () {
        if (generation !== playbackGeneration || !currentVideo || seekPreview === null) {
            return;
        }
        var target = seekPreview;
        cancelSeekPreview();
        if (seekPlayback(target, false) && generation === playbackGeneration && !playbackPaused()) {
            status('Playing: ' + currentVideo.Name);
        }
    }, 500);
}

function seekPlayback(seconds, automatic) {
    if (!automatic) {
        if (!started) {
            status('Wait for playback to start before seeking.');
            return false;
        }
        playbackSeeked = true;
    }
    var duration = playbackDuration();
    seconds = Math.max(0, duration ? Math.min(seconds, Math.max(0, duration - 1)) : seconds);
    clockSample = null;
    playbackLog('seek', restartForControls() ? 'server restart' : 'native', seconds);
    if (restartForControls()) {
        if (playbackPaused()) {
            pausedStreamPosition = seconds;
            status('Paused at ' + formatTime(seconds) + '. Press OK to resume.');
            updateTimeline();
            return true;
        }
        return retryPlayback(currentForceTranscode, currentTranscodeContainer, seconds,
            playbackPosition(), 'Seeking');
    }
    try {
        if (oipfVideo) {
            if (typeof oipfVideo.seek !== 'function' || oipfVideo.seek(Math.floor(seconds * 1000)) === false) {
                playbackLog('error', 'OIPF seek rejected', seconds);
                status('Seeking is not supported by this stream.');
                return false;
            }
        } else {
            element('video').currentTime = seconds;
        }
        return true;
    } catch (error) {
        reportException('seek-playback');
        status('Seeking is not supported by this stream.');
        return false;
    }
}

function clearPlaybackLoadingTimer() {
    clearTimeout(playbackLoadTimer);
    playbackLoadTimer = null;
}

function monitorPlaybackLoading() {
    if (playbackLoadTimer) {
        return;
    }
    var generation = playbackGeneration;
    playbackLoadTimer = setTimeout(function () {
        playbackLoadTimer = null;
        if (generation === playbackGeneration && currentVideo && screen === 'player') {
            playbackLog('timeout', 'Still loading after 30 seconds');
            status('Still loading ' + currentVideo.Name + '. Press Back to return.');
        }
    }, 30000);
}

function endedDuringStartup() {
    var duration = currentVideo && currentVideo.RunTimeTicks ?
        currentVideo.RunTimeTicks / 10000000 : 0;
    return started && playbackStartedAt && !playbackSeeked && duration > 30 &&
        new Date().getTime() - playbackStartedAt < 5000 &&
        playbackPosition() < duration - 5;
}

function oipfStateChanged() {
    if (!currentVideo || !oipfVideo) {
        return;
    }
    if (oipfVideo.playState === 1) {
        clearPlaybackLoadingTimer();
        if (resumeSeconds > 0) {
            var position = resumeSeconds;
            resumeSeconds = 0;
            if (!seekPlayback(position, true)) {
                videoPlaying();
                status('Could not resume playback; seeking is not supported.');
                return;
            }
        }
        videoPlaying();
    } else if (oipfVideo.playState === 2) {
        clearPlaybackLoadingTimer();
        if (restartForControls() && pausedStreamPosition === null) {
            pausedStreamPosition = playbackPosition();
        }
        status('Paused: ' + currentVideo.Name);
    } else if (oipfVideo.playState === 3 || oipfVideo.playState === 4) {
        logBufferState(oipfVideo.playState === 3 ? 'connecting' : 'buffering');
        monitorPlaybackLoading();
        status('Loading ' + currentVideo.Name + '...');
    } else if (oipfVideo.playState === 5) {
        videoEnded();
    } else if (oipfVideo.playState === 6) {
        clearPlaybackLoadingTimer();
        var reasons = ['Unsupported audio or video format', 'Cannot connect to the media server',
            'Unknown playback error', 'Insufficient resources', 'Invalid media', 'Media unavailable', 'Position unavailable'];
        playbackLog('error', 'OIPF ' + oipfVideo.error + ': ' + (reasons[oipfVideo.error] || 'Unknown playback error'));
        if ((oipfVideo.error === 0 || oipfVideo.error === 4) &&
                (retryTranscodedPlayback(endedDuringStartup()) || retryAlternativeContainerPlayback(endedDuringStartup()))) {
            return;
        }
        testFailure('Playback failed: ' + (reasons[oipfVideo.error] || 'Unknown playback error') + '. Press Back.');
    }
}

function playVideo(item, forceTranscode, transcodeContainer, startSeconds, action, mediaSourceId, resetAutomatic) {
    if (broadcastState === 'pending') {
        if (!pendingVideo) {
            pendingVideo = item;
            pendingStart = startSeconds;
            status('Waiting for live TV to stop...');
        }
        return;
    }
    var choice = activeChoice();
    currentVideo = item;
    started = false;
    playbackStartedAt = 0;
    playbackSeeked = false;
    currentMediaSourceId = null;
    currentForceTranscode = !!forceTranscode;
    if (!mediaSourceId) {
        containerFallbackTried = false;
        selectedAudioIndex = null;
    }
    playbackRequestedStart = typeof startSeconds === 'number' && isFinite(startSeconds) ?
        Math.max(0, startSeconds) : (item.UserData && item.UserData.PlaybackPositionTicks ?
            item.UserData.PlaybackPositionTicks / 10000000 : 0);
    playbackStreamOffset = 0;
    pausedStreamPosition = null;
    var previousSource = playbackInfoSource;
    playbackInfoSource = null;
    sessionOutput = null;
    element('playerFormat').textContent = '';
    playbackInfoOptions = null;
    clearTimeout(playbackStatusTimer);
    playbackStatusTimer = null;
    var generation = ++playbackGeneration;
    resumeSeconds = playbackRequestedStart;
    lastStreamLog = '';
    clockSample = null;
    bufferState = '';
    playbackLog('request', action || 'initial', playbackRequestedStart);
    element('playbackInfo').textContent = 'Checking codecs...';
    showScreen('player');
    status((action || 'Checking playback for') + ' ' + item.Name + '...');
    var profile = devicePlaybackProfile();
    if (choice.container) {
        transcodeContainer = choice.container;
        forceTranscode = !!choice.encodeBoth;
        currentForceTranscode = forceTranscode;
    }
    var transportProfiles = transportStreamProfiles(profile);
    currentTranscodeContainer = transcodeContainer === 'ts' || transcodeContainer === 'mp4' ?
        transcodeContainer : (transportProfiles.length ? 'ts' : 'mp4');
    var allowDirectPlay = (!choice.container || choice.preferOriginal === true) && !forceTranscode &&
        (!mediaSourceId || (resetAutomatic === true && selectedAudioIndex === null));
    var playbackOptions = {
        UserId: userId,
        DeviceProfile: profile,
        EnableDirectPlay: allowDirectPlay,
        EnableDirectStream: !choice.direct && !choice.encodeAudio && !choice.encodeVideo && !forceTranscode,
        EnableTranscoding: !choice.direct,
        AllowVideoStreamCopy: !choice.encodeVideo && !forceTranscode,
        AllowAudioStreamCopy: !choice.encodeAudio && !forceTranscode,
        AlwaysBurnInSubtitleWhenTranscoding: false
    };
    if (playbackRequestedStart > 0) {
        playbackOptions.StartTimeTicks = Math.floor(playbackRequestedStart * 10000000);
    }
    if (mediaSourceId) {
        playbackOptions.MediaSourceId = mediaSourceId;
        playbackOptions.SubtitleStreamIndex = -1;
        if (selectedAudioIndex !== null) {
            playbackOptions.AudioStreamIndex = selectedAudioIndex;
        }
    }
    if (choice.container) {
        var target = profile.TranscodingProfiles[0];
        target.Container = choice.container;
        if (!choice.encodeBoth) {
            target.VideoCodec = choice.container === 'ts' && !choice.encodeVideo ? 'h264,mpeg2video' : 'h264';
            if (choice.audioTest) {
                target.AudioCodec = choice.audioTest;
                target.MaxAudioChannels = String(choice.audioChannels);
                playbackOptions.MaxAudioChannels = choice.audioChannels;
            } else if (!choice.encodeAudio) {
                target.AudioCodec = choice.container === 'ts' ? 'aac,ac3,eac3,mp2' : 'aac,ac3,eac3';
                delete target.MaxAudioChannels;
            }
        }
    } else if (currentTranscodeContainer === 'ts') {
        if (!transportProfiles.length) {
            testFailure('MPEG-TS playback is not supported by this device. Press Back.');
            return;
        }
        profile.TranscodingProfiles = transportProfiles;
    }
    function applyAudioPolicy(source) {
        if (!choice.container || !playbackOptions.AllowAudioStreamCopy || !source ||
                source.Id !== playbackOptions.MediaSourceId) {
            return;
        }
        var tracks = audioStreams(source);
        var index = selectedAudioIndex !== null ? selectedAudioIndex : source.DefaultAudioStreamIndex;
        if (index == null) {
            var requested = requestedStreamCodec(source, 'AudioStreamIndex');
            index = /^\d+$/.test(requested) ? Number(requested) : tracks.length === 1 ? tracks[0].Index : null;
        }
        for (var i = 0; i < tracks.length; i++) {
            if (tracks[i].Index !== index) {
                continue;
            }
            var dolbyCodec = automaticDolbyCodec(choice, tracks[i]);
            if (dolbyCodec) {
                allowDirectPlay = false;
                playbackOptions.EnableDirectPlay = false;
                playbackOptions.EnableDirectStream = false;
                playbackOptions.AllowAudioStreamCopy = false;
                playbackOptions.AudioStreamIndex = index;
                playbackOptions.MaxAudioChannels = 6;
                target.AudioCodec = dolbyCodec;
                target.MaxAudioChannels = '6';
                playbackLog('audio', 'Automatic ' + dolbyCodec.toUpperCase() + ' track ' + index);
                return;
            }
            if (allowDirectPlay && /^(dts|dca)/i.test(tracks[i].Codec) &&
                    !supportsDts(profile, source, source.Container, tracks[i])) {
                allowDirectPlay = false;
                playbackOptions.EnableDirectPlay = false;
            }
            if ((!choice.encodeVideo || sourceCodecs(source, 'Video').toLowerCase() === 'h264') &&
                    supportsDts(profile, source, choice.container, tracks[i])) {
                target.AudioCodec += ',dts';
                target.VideoCodec = sourceCodecs(source, 'Video').toLowerCase();
            }
            return;
        }
    }
    if (mediaSourceId) {
        applyAudioPolicy(previousSource);
    }
    var playbackPath = '/Items/' + encodeURIComponent(item.Id) + '/PlaybackInfo';
    function handlePlaybackInfo(error, info) {
        if (generation !== playbackGeneration || currentVideo !== item) {
            return;
        }
        if (error || !info || info.ErrorCode || !info.PlaySessionId || !info.MediaSources || !info.MediaSources.length) {
            playbackLog('error', 'PlaybackInfo ' + (/^HTTP \d{3}$/.test(error) ? error :
                (info && info.ErrorCode || 'unavailable')));
            testFailure('Could not determine playback: ' + (error || (info && info.ErrorCode) || 'No compatible media source') + '. Press Back.');
            return;
        }
        var source = null;
        var i;
        for (i = 0; i < info.MediaSources.length; i++) {
            if (allowDirectPlay && info.MediaSources[i].SupportsDirectPlay && info.MediaSources[i].Id &&
                    (!playbackOptions.MediaSourceId || info.MediaSources[i].Id === playbackOptions.MediaSourceId)) {
                source = info.MediaSources[i];
                break;
            }
        }
        if (!source && !choice.direct) {
            for (i = 0; i < info.MediaSources.length; i++) {
                if ((info.MediaSources[i].SupportsTranscoding ||
                        (playbackOptions.EnableDirectStream && info.MediaSources[i].SupportsDirectStream)) &&
                        typeof info.MediaSources[i].TranscodingUrl === 'string' && info.MediaSources[i].TranscodingUrl &&
                        info.MediaSources[i].Id &&
                        (!playbackOptions.MediaSourceId || info.MediaSources[i].Id === playbackOptions.MediaSourceId)) {
                    source = info.MediaSources[i];
                    break;
                }
            }
        }
        if (!source) {
            if (!playbackOptions.MediaSourceId) {
                for (i = 0; i < info.MediaSources.length; i++) {
                    if (info.MediaSources[i].Id) {
                        source = info.MediaSources[i];
                        break;
                    }
                }
            }
        }
        if (!source) {
            playbackLog('error', choice.direct ? 'Direct play unavailable' : 'No compatible stream');
            testFailure(choice.direct ? 'Direct play unavailable for this device profile. Press Back.' :
                'Jellyfin did not provide a compatible stream. Press Back.');
            return;
        }
        if (!playbackOptions.MediaSourceId) {
            playbackOptions.MediaSourceId = source.Id;
            playbackOptions.SubtitleStreamIndex = -1;
            applyAudioPolicy(source);
            request('POST', playbackPath, playbackOptions, handlePlaybackInfo);
            return;
        }
        var url;
        var mime = 'video/mp4';
        currentMediaSourceId = source.Id;
        playSessionId = info.PlaySessionId;
        if (allowDirectPlay && source.SupportsDirectPlay) {
            currentPlayMethod = 'DirectPlay';
            var isTs = /^(ts|mpegts)(,|$)/i.test(source.Container || '');
            mime = isTs ? 'video/mpeg' : 'video/mp4';
            url = jellyfin + '/Videos/' + encodeURIComponent(item.Id) +
                '/stream.' + (isTs ? 'ts' : 'mp4') + '?Static=true&MediaSourceId=' +
                encodeURIComponent(source.Id) + '&ApiKey=' + encodeURIComponent(token) +
                '&DeviceId=' + encodeURIComponent(deviceId) + '&PlaySessionId=' + encodeURIComponent(playSessionId);
        } else {
            var playlist = /\.m3u8(?:\?|$)/i.test(source.TranscodingUrl);
            if (selectedAudioIndex !== null) {
                var audioIndex = requestedStreamCodec(source, 'AudioStreamIndex');
                if (audioIndex !== String(selectedAudioIndex) &&
                        (audioIndex !== null || source.DefaultAudioStreamIndex !== selectedAudioIndex)) {
                    playbackLog('error', 'Audio track mismatch');
                    testFailure('Jellyfin did not confirm the requested audio track. Press Back.');
                    return;
                }
            }
            if ((normalChoice || (testRun && testRun.focused)) && (playlist || /\.mp4(?:\?|$)/i.test(source.TranscodingUrl))) {
                playbackLog('error', 'Expected continuous TS');
                testFailure('Expected continuous MPEG-TS.');
                return;
            }
            if (choice.container && source.TranscodingContainer &&
                    source.TranscodingContainer.toLowerCase() !== choice.container &&
                    !(choice.container === 'ts' && source.TranscodingContainer.toLowerCase() === 'mpegts')) {
                playbackLog('error', 'Container mismatch');
                testFailure('Jellyfin returned a different container. Press Back.');
                return;
            }
            currentPlayMethod = source.SupportsDirectStream && !source.SupportsTranscoding ?
                'DirectStream' : 'Transcode';
            if (source.TranscodingUrl.charAt(0) !== '/' || source.TranscodingUrl.charAt(1) === '/') {
                playbackLog('error', 'Unsupported playback URL');
                testFailure('Jellyfin returned an unsupported playback URL. Press Back.');
                return;
            }
            if (/(?:\?|&)SubtitleStreamIndex=(?!-1(?:&|$))[^&#]*/i.test(source.TranscodingUrl)) {
                playbackLog('error', 'Unexpected subtitles');
                testFailure('Jellyfin selected subtitles despite subtitles being disabled. Press Back.');
                return;
            }
            if (playbackRequestedStart > 0) {
                var startMatch = /(?:\?|&)StartTimeTicks=(\d+)(?:&|$)/i.exec(source.TranscodingUrl);
                if (!startMatch || Number(startMatch[1]) !== playbackOptions.StartTimeTicks) {
                    playbackLog('error', 'Start position mismatch');
                    status('Jellyfin could not start the stream at the requested position. Press Back.');
                    return;
                }
            }
            url = jellyfin + source.TranscodingUrl;
            playbackStreamOffset = playbackRequestedStart;
            resumeSeconds = 0;
            if (currentTranscodeContainer === 'ts') {
                mime = 'video/mpeg';
            }
        }
        playbackInfoSource = source;
        playbackInfoOptions = playbackOptions;
        updatePlayerFormat();
        playbackLog('selected', restartForControls() ? 'server restart' : 'native');
        element('playbackInfo').textContent = describePlayback(source, currentPlayMethod, playbackOptions);
        startVideoPlayer(item, url, mime);
    }
    request('POST', playbackPath, playbackOptions, handlePlaybackInfo);
}

function retryTranscodedPlayback(allowStarted) {
    if ((testRun && testRun.focused) || profileIndex || !currentVideo || !currentMediaSourceId ||
            (started && !allowStarted) || currentPlayMethod !== 'DirectPlay') {
        return false;
    }
    if (normalChoice) {
        return retryPlayback(false, 'ts', playbackRequestedStart, playbackRequestedStart, 'Retrying MPEG-TS for');
    }
    return retryPlayback(true, currentTranscodeContainer, playbackRequestedStart, playbackRequestedStart,
        'Retrying with transcoding for');
}

function retryAlternativeContainerPlayback(allowStarted) {
    if (normalChoice) {
        if (!currentVideo || !currentMediaSourceId || (started && !allowStarted) ||
                currentPlayMethod === 'DirectPlay' || !normalChoice.preferOriginal) {
            return false;
        }
        normalChoice = transcodeChoice(2, 5);
        return retryPlayback(true, 'ts', playbackRequestedStart, playbackRequestedStart, 'Retrying encoded MPEG-TS for');
    }
    if ((testRun && testRun.focused) || profileIndex || !usesOipfPlayer() || !currentVideo || !currentMediaSourceId || (started && !allowStarted) ||
            currentPlayMethod === 'DirectPlay' || containerFallbackTried) {
        return false;
    }
    var container = currentTranscodeContainer === 'ts' ? 'mp4' : 'ts';
    if (container === 'ts' && !transportStreamProfiles(devicePlaybackProfile()).length) {
        return false;
    }
    containerFallbackTried = true;
    return retryPlayback(currentForceTranscode, container, playbackRequestedStart,
        playbackRequestedStart, 'Retrying with ' + (container === 'ts' ? 'MPEG-TS' : 'MP4') + ' for');
}

function retryPlayback(forceTranscode, transcodeContainer, startSeconds, stopPosition, action, audioIndex, resetAutomatic) {
    cancelSeekPreview();
    resetPlaybackMenus();
    var item = currentVideo;
    var mediaSourceId = currentMediaSourceId;
    clearPlaybackLoadingTimer();
    clearInterval(reportTimer);
    reportTimer = null;
    clearTimeout(oipfInitTimer);
    oipfInitTimer = null;
    if (started && !testRun) {
        playbackReport('/Sessions/Playing/Stopped', item, stopPosition, false, playSessionId);
    }
    currentVideo = null;
    playbackGeneration++;
    if (oipfVideo) {
        oipfVideo.onPlayStateChange = null;
        if (typeof oipfVideo.stop === 'function') {
            try {
                oipfVideo.stop();
            } catch (error) {
                reportException('retry-stop-oipf-video');
            }
        }
        oipfVideo.parentNode.removeChild(oipfVideo);
        oipfVideo = null;
    } else {
        var video = element('video');
        video.pause();
        video.removeAttribute('src');
        video.load();
    }
    if (typeof audioIndex === 'number') {
        selectedAudioIndex = audioIndex;
    }
    playVideo(item, forceTranscode, transcodeContainer, startSeconds, action, mediaSourceId, resetAutomatic);
    return true;
}

function startVideoPlayer(item, url, mime) {
    if (usesOipfPlayer()) {
        oipfVideo = document.createElement('object');
        oipfVideo.id = 'oipfVideo';
        oipfVideo.setAttribute('type', mime);
        element('appContainer').insertBefore(oipfVideo, element('panel'));
        showScreen('player');
        status('Loading ' + item.Name + '...');
        monitorPlaybackLoading();
        var player = oipfVideo;
        var attempts = 0;
        var startOipfPlayer = function () {
            oipfInitTimer = null;
            if (oipfVideo !== player || currentVideo !== item) {
                return;
            }
            if (typeof player.play !== 'function') {
                if (++attempts < 60) {
                    oipfInitTimer = setTimeout(startOipfPlayer, 50);
                    return;
                }
                playbackLog('error', 'OIPF player unavailable');
                if (testRun) {
                    finishTestStep('No OIPF player');
                    return;
                }
                player.parentNode.removeChild(player);
                oipfVideo = null;
                currentVideo = null;
                clearPlaybackLoadingTimer();
                showScreen(detailPage ? 'details' : 'browser');
                status('This device does not provide an HbbTV video player.');
                return;
            }
            player.onPlayStateChange = oipfStateChanged;
            try {
                player.data = url;
            } catch (error) {
                reportException('load-oipf-video');
                testFailure('Could not load the video: ' + error.message);
                return;
            }
            tryPlayVideo();
        };
        startOipfPlayer();
        return;
    }
    var video = element('video');
    video.onloadedmetadata = function () {
        if (resumeSeconds > 0) {
            try {
                video.currentTime = resumeSeconds;
            } catch (error) {
                reportException('resume-video');
                status('Could not resume playback: ' + error.message);
            }
            resumeSeconds = 0;
        }
    };
    showScreen('player');
    status('Loading ' + item.Name + '...');
    monitorPlaybackLoading();
    video.src = url;
    tryPlayVideo();
}

function tryPlayVideo() {
    try {
        var item = currentVideo;
        var generation = playbackGeneration;
        var result = oipfVideo ? oipfVideo.play(1) : element('video').play();
        if (oipfVideo && result === false) {
            playbackLog('error', 'OIPF play rejected');
            testFailure('Playback could not start. Press OK to retry or Back to return.');
            return;
        }
        if (result && result.catch) {
            result.catch(function () {
                if (currentVideo !== item || generation !== playbackGeneration) {
                    return;
                }
                reportException('playback-rejected');
                testFailure('Playback could not start. Press OK to retry or Back to return.');
            });
        }
    } catch (error) {
        reportException('start-playback');
        testFailure('Playback could not start: ' + error.message);
    }
}

function videoPlaying() {
    if (!currentVideo) {
        return;
    }
    clearPlaybackLoadingTimer();
    logBufferState('playing');
    status(testRun ? 'Test ' + testRun.step + ': ' + testRun.choice.label : 'Playing: ' + currentVideo.Name);
    if (!started) {
        started = true;
        updatePlayerFormat();
        playbackStartedAt = new Date().getTime();
        playbackLog('playing');
        if (testRun) {
            clearTimeout(testRun.timer);
            if (testRun.focused) {
                testNativeControls();
            } else {
                testRun.timer = setTimeout(function () { finishTestStep('Unrated'); }, 15000);
            }
            refreshStreamStatus();
            return;
        }
        var generation = playbackGeneration;
        playbackReport('/Sessions/Playing', currentVideo, playbackPosition(), false, playSessionId, function () {
            if (generation === playbackGeneration) {
                refreshStreamStatus();
            }
        });
        reportTimer = setInterval(function () {
            if (currentVideo) {
                playbackReport('/Sessions/Playing/Progress', currentVideo, playbackPosition(), playbackPaused(), playSessionId, function () {
                    if (generation === playbackGeneration) {
                        refreshStreamStatus();
                    }
                });
            }
        }, 10000);
    }
}

function stopVideo(notice) {
    cancelSeekPreview();
    resetPlaybackMenus();
    if (!currentVideo) {
        return;
    }
    if (notice && !normalChoice) {
        notice += ' ' + element('playbackInfo').textContent;
    }
    var item = currentVideo;
    var video = element('video');
    var position = playbackPosition();
    var stopError = null;
    playbackLog('stop', notice ? 'unexpected stop' : 'stopped', position);
    playbackGeneration++;
    video.onloadedmetadata = null;
    clearPlaybackLoadingTimer();
    clearTimeout(playbackStatusTimer);
    playbackStatusTimer = null;
    clearInterval(reportTimer);
    reportTimer = null;
    clearTimeout(oipfInitTimer);
    oipfInitTimer = null;
    if (oipfVideo) {
        oipfVideo.onPlayStateChange = null;
        if (typeof oipfVideo.stop === 'function') {
            try {
                oipfVideo.stop();
            } catch (error) {
                reportException('stop-oipf-video');
                stopError = 'Could not stop the receiver player: ' + error.message;
            }
        }
        oipfVideo.parentNode.removeChild(oipfVideo);
        oipfVideo = null;
    } else {
        video.pause();
        video.removeAttribute('src');
        video.load();
    }
    currentVideo = null;
    var wasStarted = started;
    started = false;
    if (testRun) {
        if (playbackInfoSource && currentPlayMethod !== 'DirectPlay' && playSessionId) {
            request('DELETE', '/Videos/ActiveEncodings?deviceId=' + encodeURIComponent(deviceId) +
                '&playSessionId=' + encodeURIComponent(playSessionId), null, function (error) {
                if (error) {
                    reportException('test-encoding-cleanup');
                }
            });
        }
        return;
    }
    if (manualVideo) {
        if (wasStarted) {
            playbackReport('/Sessions/Playing/Stopped', item, position, false, playSessionId);
        }
        showScreen('profiles');
        renderPlaybackChoices();
        if (stopError || notice) {
            status(stopError || notice);
        }
        return;
    }
    normalChoice = null;
    showScreen(detailPage ? 'details' : 'browser');
    var message = (stopError ? stopError + (notice ? ' ' : '') : '') + (notice || '');
    status(message || (detailPage ? '' : 'Select an item.'));
    if (wasStarted) {
        var generation = playbackGeneration;
        var page = items;
        var origin = detailPage;
        var revision = browserRevision;
        if (origin) {
            origin.dirty = true;
        }
        var stoppedSession = playSessionId;
        var refreshCurrent = function () {
            return visible && screen === 'browser' && !loading && !pendingVideo &&
                generation === playbackGeneration && page === items && revision === browserRevision;
        };
        playbackReport('/Sessions/Playing/Stopped', item, position, false, playSessionId, function (error) {
            var reportError = error || reportErrors[stoppedSession];
            delete reportErrors[stoppedSession];
            if (origin && origin === detailPage && screen === 'details' && !pendingVideo &&
                    generation === playbackGeneration && revision === browserRevision) {
                refreshDetailProgress(item, reportError);
                return;
            }
            if (!refreshCurrent()) {
                return;
            }
            if (reportError) {
                message = 'Playback progress not saved: ' + reportError + (message ? ' ' + message : '');
                status(message);
            }
            if (!currentFolder && homeRows) {
                refreshHome();
            } else {
                loadFolder(currentFolder, currentTitle, selected, null, message || null, null, null, refreshCurrent);
            }
        });
    }
}

function videoEnded() {
    clearPlaybackLoadingTimer();
    playbackLog('ended', endedDuringStartup() ? 'during startup' : 'finished');
    if (testRun) {
        if (currentVideo) {
            finishTestStep('Ended early');
        }
        return;
    }
    if (endedDuringStartup()) {
        if (retryTranscodedPlayback(true) || retryAlternativeContainerPlayback(true)) {
            return;
        }
        stopVideo('Playback stopped unexpectedly shortly after starting.');
        return;
    }
    stopVideo();
}

function videoError() {
    if (currentVideo) {
        clearPlaybackLoadingTimer();
        var video = element('video');
        playbackLog('error', 'HTML5 media error ' + (video.error ? video.error.code : 'unknown'));
        if (video.error && video.error.code === 4 && retryTranscodedPlayback(endedDuringStartup())) {
            return;
        }
        testFailure('Video playback failed. The TV may not support this stream; press Back.');
    }
}
