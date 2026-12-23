var detailPage = null;
var detailPageLimit = 12;

function youtubeTrailer(trailers) {
    for (var i = 0; trailers && i < trailers.length; i++) {
        var url = trailers[i].Url || '';
        var match = /^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})(?:[?&#]|$)/i.exec(url);
        if (match) {
            return match[1];
        }
    }
    return '';
}

function detailItemPath(item) {
    return '/Items/' + encodeURIComponent(item.Id) + '?UserId=' + encodeURIComponent(userId);
}

function openDetails(item, person) {
    if (detailPage) {
        // Keep indices, not detached artwork, in the Back history.
        detailPage.groups.forEach(function (group) {
            group.cards = null;
            group.count = null;
        });
    }
    var page = {
        item: item, person: person, parent: detailPage, row: 0, action: 0,
        groups: [], actions: [], notice: 'Loading details...', ready: false
    };
    detailPage = page;
    var oldest = page;
    for (var depth = 1; depth < detailPageLimit && oldest.parent; depth++) {
        oldest = oldest.parent;
    }
    oldest.parent = null;
    showScreen('details');
    renderDetails(page);
    request('GET', detailItemPath(item), null, function (error, result) {
        if (page !== detailPage) {
            return;
        }
        page.ready = true;
        if (error || !result || result.Id !== item.Id) {
            page.notice = 'Details unavailable. ' + (error || 'Invalid item response.');
            renderDetails(page);
            return;
        }
        page.item = result;
        page.notice = '';
        page.trailer = youtubeTrailer(result.RemoteTrailers);
        var people = (result.People || []).filter(function (person) { return person.Id && person.Name; });
        if (!person && people.length) {
            page.groups.push(detailGroup('Cast & crew', people, true));
        }
        renderDetails(page);
        var user = '?UserId=' + encodeURIComponent(userId) + '&Limit=20';
        var path = person ? '/Items' + user + '&Recursive=true&IncludeItemTypes=Movie,Episode' +
            '&EnableUserData=true&SortBy=PremiereDate&SortOrder=Descending&PersonIds=' + encodeURIComponent(item.Id) :
            '/Items/' + encodeURIComponent(item.Id) + '/Similar' + user;
        request('GET', path, null, function (relatedError, data) {
            var label = person ? 'In your library' : 'More like this';
            if (relatedError || !data || !Array.isArray(data.Items)) {
                page.notice = label + ' unavailable.';
            } else {
                var videos = data.Items.filter(function (video) {
                    return video.Id && video.Id !== item.Id && isPlayableVideo(video);
                });
                if (videos.length) {
                    page.groups.push(detailGroup(label, videos, false));
                }
            }
            if (page === detailPage) {
                renderDetailRows(page);
            }
        });
    });
}

function detailGroup(title, list, people) {
    return { title: title, list: list, people: people, cursor: 0, start: 0 };
}

function detailNode(parent, tag, className, text) {
    var node = document.createElement(tag);
    node.className = className;
    node.textContent = text || '';
    parent.appendChild(node);
    return node;
}

function detailImage(box, item, width, height, backdrop) {
    var id = item.Id;
    var tag = item.PrimaryImageTag || (item.ImageTags && item.ImageTags.Primary);
    if (backdrop) {
        tag = item.BackdropImageTags && item.BackdropImageTags[0];
        if (!tag) {
            tag = item.ParentBackdropImageTags && item.ParentBackdropImageTags[0];
            id = item.ParentBackdropItemId;
        }
    } else if (item.SeriesPrimaryImageTag && item.SeriesId && (!tag || height > width)) {
        tag = item.SeriesPrimaryImageTag;
        id = item.SeriesId;
    }
    box.textContent = backdrop ? '' : 'No artwork';
    if (!tag || !id) {
        return;
    }
    box.textContent = '';
    var image = detailNode(box, 'img', '');
    image.alt = '';
    image.onerror = function () {
        if (image.parentNode === box) {
            box.textContent = backdrop ? '' : 'Artwork unavailable';
        }
    };
    image.src = jellyfin + '/Items/' + encodeURIComponent(id) + '/Images/' + (backdrop ? 'Backdrop/0' : 'Primary') +
        '?maxWidth=' + width + '&maxHeight=' + height + '&tag=' + encodeURIComponent(tag) +
        '&ApiKey=' + encodeURIComponent(token);
}

function detailStreams(item) {
    var source = item.MediaSources && item.MediaSources[0];
    var streams = item.MediaStreams || (source && source.MediaStreams) || [];
    var tracks = { Audio: [], Subtitle: [] };
    var summary = [];
    for (var i = 0; i < streams.length; i++) {
        var stream = streams[i];
        if (stream.Type === 'Video' && stream.Width && stream.Height && !summary.length) {
            summary.push(stream.Width + 'x' + stream.Height);
        } else if (stream.Type === 'Audio' || stream.Type === 'Subtitle') {
            var languages = tracks[stream.Type];
            var label = audioLanguage(stream.Language).toUpperCase() || stream.DisplayTitle || 'Unknown';
            if (languages.indexOf(label) === -1) {
                languages.push(label);
            }
        }
    }
    if (tracks.Audio.length) {
        summary.push('Audio: ' + tracks.Audio.join(', '));
    }
    if (tracks.Subtitle.length) {
        summary.push('Subtitles: ' + tracks.Subtitle.join(', '));
    }
    return summary.join('  |  ');
}

function renderDetails(page) {
    var item = page.item;
    var facts = [];
    var genres = (item.Genres || []).join(', ');
    var streams = '';
    var actions = [];
    var previousAction = page.actions[page.action];
    if (page.person) {
        if (item.PremiereDate) {
            facts.push('Born ' + item.PremiereDate.substring(0, 10));
        }
        if (item.EndDate) {
            facts.push('Died ' + item.EndDate.substring(0, 10));
        }
        genres = (item.ProductionLocations || []).join(', ');
    } else {
        if (item.ProductionYear) {
            facts.push(item.ProductionYear);
        }
        if (item.RunTimeTicks) {
            facts.push(Math.round(item.RunTimeTicks / 600000000) + ' min');
        }
        if (item.OfficialRating) {
            facts.push(item.OfficialRating);
        }
        if (item.CommunityRating != null) {
            facts.push(item.CommunityRating + '/10');
        }
        if (item.UserData && item.UserData.Played) {
            facts.push('Watched');
        }
        var directors = (item.People || []).filter(function (p) { return p.Type === 'Director'; });
        if (directors.length) {
            genres += (genres ? '  |  ' : '') + 'Director: ' + directors.map(function (p) { return p.Name; }).join(', ');
        }
        streams = detailStreams(item);
        var resume = item.UserData && item.UserData.PlaybackPositionTicks;
        actions.push({ id: 'play', label: resume > 0 ? 'Resume ' + formatTime(resume / 10000000) : 'Play' });
        if (resume > 0) {
            actions.push({ id: 'restart', label: 'Restart' });
        }
        if (page.trailer) {
            actions.push({ id: 'trailer', label: 'Trailer' });
        }
    }
    var title = cardTitle(item);
    var overview = item.Overview || (page.ready ? 'No description available.' : 'Loading...');
    page.text = [title, item.OriginalTitle !== item.Name ? item.OriginalTitle : '', facts.join('  |  '),
        genres, overview, streams].filter(Boolean).join('\n\n');
    actions.push({ id: 'read', label: page.person ? 'Biography' : 'Full info' });
    page.actions = actions;
    page.action = 0;
    for (var index = 0; previousAction && index < actions.length; index++) {
        if (actions[index].id === previousAction.id) {
            page.action = index;
        }
    }
    element('detailTitle').textContent = title;
    element('detailFacts').textContent = facts.join('  |  ');
    element('detailGenres').textContent = genres;
    element('detailOverview').textContent = overview;
    element('detailStreams').textContent = streams;
    detailImage(element('detailPoster'), item, 368, 552);
    detailImage(element('detailBackdrop'), item, 1280, 720, true);
    var buttons = element('detailActions');
    buttons.textContent = '';
    for (var i = 0; i < actions.length; i++) {
        detailNode(buttons, 'span', '', actions[i].label);
    }
    renderDetailRows(page);
}

function renderDetailRows(page) {
    var rows = element('detailRows');
    rows.textContent = '';
    for (var i = 0; i < page.groups.length; i++) {
        var group = page.groups[i];
        var row = detailNode(rows, 'div', 'detailGroup');
        var heading = detailNode(row, 'h2', '', group.title);
        group.count = detailNode(heading, 'span', 'shelfCount');
        group.cards = detailNode(row, 'div', '');
        renderDetailCards(group);
    }
    focusDetails(page);
}

function renderDetailCards(group) {
    group.cards.textContent = '';
    for (var j = group.start; j < Math.min(group.list.length, group.start + shelfColumns); j++) {
        var entry = group.list[j];
        var card = detailNode(group.cards, 'div', 'detailCard');
        detailImage(detailNode(card, 'div', 'detailImage'), entry, 376, 156);
        detailNode(card, 'div', 'detailCaption', cardTitle(entry));
    }
}

function focusedDetailVideo(page) {
    var group = page.groups[page.row - 1];
    if (group) {
        return group.people ? null : group.list[group.cursor];
    }
    return page.person ? null : page.item;
}

function focusDetails(page) {
    var actions = element('detailActions').children;
    for (var i = 0; i < actions.length; i++) {
        actions[i].className = !page.row && page.action === i ? 'selected' : '';
    }
    var notice = page.notice;
    for (i = 0; i < page.groups.length; i++) {
        var group = page.groups[i];
        var active = page.row === i + 1;
        group.cards.parentNode.className = active ? 'detailGroup active' : 'detailGroup';
        group.count.textContent = shelfPosition(group);
        for (var j = 0; j < group.cards.children.length; j++) {
            group.cards.children[j].className = active && j + group.start === group.cursor ?
                'detailCard selected' : 'detailCard';
        }
        if (active) {
            var entry = group.list[group.cursor];
            var role = group.people ? entry.Role || entry.Type : entry.ProductionYear;
            notice = cardTitle(entry) + (role ? ' - ' + role : '') +
                (entry.UserData && entry.UserData.Played ? ' [watched]' : '');
        }
    }
    var video = focusedDetailVideo(page);
    element('detailOK').textContent = page.row ? 'Details' : page.actions[page.action].label;
    element('detailPlay').style.display = video ? '' : 'none';
    element('detailPlayLabel').textContent = playLabel(video);
    element('detailWatched').style.display = video && page.ready ? '' : 'none';
    if (screen === 'details') {
        status(notice);
    }
}

function closeDetailOverlay() {
    if (detailPage.frame) {
        detailPage.frame.onload = null;
        detailPage.frame = null;
    }
    element('detailContent').textContent = '';
    element('detailOverlay').style.display = 'none';
    detailPage.overlay = '';
}

function showDetailOverlay(page, action) {
    var content = element('detailContent');
    page.overlay = action;
    element('detailOverlay').style.display = 'block';
    if (action === 'trailer') {
        var frame = document.createElement('iframe');
        var help = element('detailOverlayHelp');
        var controls = 'youtu.be/' + page.trailer + '     Back: close trailer';
        help.textContent = 'Loading YouTube trailer...     ' + controls;
        page.frame = frame;
        frame.onload = function () {
            if (page === detailPage && frame === page.frame) {
                help.textContent = 'YouTube: ' + controls;
            }
        };
        frame.title = 'YouTube trailer';
        frame.tabIndex = -1;
        frame.setAttribute('allow', 'autoplay; encrypted-media');
        frame.src = 'https://www.youtube-nocookie.com/embed/' + page.trailer + '?autoplay=1&playsinline=1';
        content.appendChild(frame);
    } else {
        content.textContent = page.text;
        content.scrollTop = 0;
        element('detailOverlayHelp').textContent = 'Up/Down: scroll     Back: close';
    }
}

function clearDetails() {
    closeDetailOverlay();
    detailPage = null;
    element('detailPoster').textContent = '';
    element('detailBackdrop').textContent = '';
    element('detailRows').textContent = '';
}

function detailBack() {
    var page = detailPage;
    if (page.parent) {
        detailPage = page.parent;
        if (page.dirty) {
            detailPage.dirty = true;
        }
        page.parent = null;
        renderDetails(detailPage);
        return;
    }
    clearDetails();
    showScreen('browser');
    status('Select an item.');
    if (page.dirty) {
        if (currentFolder) {
            loadFolder(currentFolder, currentTitle, selected);
        } else {
            refreshHome();
        }
    }
}

function updateDetailUserData(item) {
    function update(other) {
        if (other.Id === item.Id) {
            other.UserData = item.UserData;
        }
    }
    for (var page = detailPage; page; page = page.parent) {
        page.dirty = true;
        update(page.item);
        page.groups.forEach(function (group) { group.list.forEach(update); });
    }
    renderDetails(detailPage);
}

function refreshDetailProgress(item, error) {
    if (error) {
        status('Playback progress not saved: ' + error);
        return;
    }
    var generation = playbackGeneration;
    var page = detailPage;
    var revision = browserRevision;
    page.dirty = true;
    request('GET', detailItemPath(item), null, function (failure, result) {
        if (page !== detailPage || screen !== 'details' || generation !== playbackGeneration ||
                revision !== browserRevision || pendingVideo) {
            return;
        }
        if (failure || !result || result.Id !== item.Id || !result.UserData) {
            status('Could not refresh playback progress.');
            return;
        }
        updateDetailUserData(result);
    });
}

function moveDetailFocus(page, code) {
    var group = page.groups[page.row - 1];
    var step = code === 37 || code === 38 ? -1 : 1;
    if (code === 38 || code === 40) {
        var column = group ? group.cursor - group.start : page.action;
        page.row = Math.max(0, Math.min(page.groups.length, page.row + step));
        group = page.groups[page.row - 1];
        if (group) {
            group.cursor = Math.min(group.list.length - 1, group.start + column);
        } else {
            page.action = Math.min(column, page.actions.length - 1);
        }
    } else if (group) {
        var start = group.start;
        if (moveShelf(group, step) && start !== group.start) {
            renderDetailCards(group);
        }
    } else {
        page.action = Math.max(0, Math.min(page.actions.length - 1, page.action + step));
    }
    focusDetails(page);
}

function handleDetailKey(code, name, back, playKey) {
    var page = detailPage;
    var video = focusedDetailVideo(page);
    if (page.overlay) {
        if (back || code === 413 || name === 'MediaStop') {
            closeDetailOverlay();
        } else if (page.overlay === 'read' && (code === 38 || code === 40)) {
            element('detailContent').scrollTop += code === 38 ? -512 : 512;
        }
    } else if (back) {
        cancelBrowserOperation();
        detailBack();
    } else if (loading) {
        return true;
    } else if (playKey && video) {
        playDirect(video);
    } else if (!page.ready) {
        return true;
    } else if (code >= 37 && code <= 40) {
        moveDetailFocus(page, code);
    } else if (code === 13) {
        if (page.row) {
            var group = page.groups[page.row - 1];
            openDetails(group.list[group.cursor], group.people);
        } else {
            var action = page.actions[page.action].id;
            if (action === 'play' || action === 'restart') {
                playDirect(video, action === 'restart' ? 0 : undefined);
            } else {
                showDetailOverlay(page, action);
            }
        }
    } else if (video && (code === 406 || name === 'ColorF3Blue' || name === 'Blue')) {
        status('Updating watched status...');
        toggleWatched(video, function () {
            if (detailPage) {
                updateDetailUserData(video);
                status(video.UserData.Played ? 'Marked watched.' : 'Marked unwatched.');
            }
        });
    } else {
        return false;
    }
    return true;
}
