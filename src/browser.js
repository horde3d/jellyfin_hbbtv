var items = [];
var selected = 0;
var pageStart = 0;
var totalItems = 0;
var pageSize = 10;
var galleryColumns = 5;
var homeRows = null;
var homeIndex = 0;
var shelfColumns = 5;
var currentFilters = emptyFilters();
var genres = [];
var languages = [];
var languageCatalog = null;
var navigationHistory = [];
var currentFolder = null;
var currentTitle = 'Libraries';
var browserOperation = null;
var browserRevision = 0;

// Only foreground navigation and watched updates can be abandoned, not sign-in or logout.
function beginBrowserOperation() {
    loading = true;
    browserRevision++;
    browserOperation = {};
    return browserOperation;
}

function cancelBrowserOperation() {
    if (!browserOperation) {
        return false;
    }
    browserOperation = null;
    loading = false;
    return true;
}

function emptyFilters() {
    return { search: '', genre: '', watched: '', sort: 'title', audio: '' };
}

function copyFilters(filters) {
    return {
        search: filters.search,
        genre: filters.genre,
        watched: filters.watched,
        sort: filters.sort,
        audio: filters.audio
    };
}

function loadFolder(folder, title, selection, onSuccess, notice, onFailure, filterOverride, refreshCurrent) {
    if (loading) {
        return;
    }
    var filters = copyFilters(filterOverride || currentFilters);
    var requestedStart = folder ? Math.floor(selection / pageSize) * pageSize : 0;
    var path;
    if (folder) {
        path = '/Items?UserId=' + encodeURIComponent(userId) +
            '&ParentId=' + encodeURIComponent(folder) +
            '&StartIndex=' + requestedStart + '&Limit=' + pageSize +
            '&EnableUserData=true&EnableTotalRecordCount=true' +
            '&SortBy=' + (filters.sort === 'date' ? 'DateCreated' : 'SortName') +
            '&SortOrder=' + (filters.sort === 'date' ? 'Descending' : 'Ascending');
        if (filters.search || filters.genre || filters.watched || filters.audio) {
            path += '&Recursive=true';
        }
        if (filters.search) {
            path += '&SearchTerm=' + encodeURIComponent(filters.search);
        }
        if (filters.genre) {
            path += '&GenreIds=' + encodeURIComponent(filters.genre);
        }
        if (filters.watched) {
            path += '&IsPlayed=' + filters.watched;
        }
        if (filters.audio) {
            path += '&AudioLanguages=' + encodeURIComponent(filters.audio);
        }
    } else {
        path = '/Users/' + encodeURIComponent(userId) + '/Views';
    }
    var operation;
    if (!refreshCurrent) {
        if (screen === 'login') {
            loading = true;
        } else {
            operation = beginBrowserOperation();
        }
        status('Loading...');
    }
    request('GET', path, null, function (error, result, httpStatus) {
        if (refreshCurrent) {
            if (!refreshCurrent()) {
                return;
            }
        } else if (operation && operation !== browserOperation) {
            return;
        } else {
            browserOperation = null;
            loading = false;
        }
        if (error || !result || Object.prototype.toString.call(result.Items) !== '[object Array]' ||
                (folder && (typeof result.TotalRecordCount !== 'number' || result.TotalRecordCount < 0))) {
            status(error || 'Jellyfin did not return a library listing.');
            if (onFailure) {
                onFailure(error || 'Jellyfin did not return a library listing.', httpStatus);
            }
            return;
        }
        var count = folder ? result.TotalRecordCount : result.Items.length;
        if (folder && count > 0 && requestedStart >= count) {
            loadFolder(folder, title, count - 1, onSuccess, notice, onFailure, filters, refreshCurrent);
            return;
        }
        if (refreshCurrent && folder) {
            // A watched filter can move the highlighted movie while the refresh is in flight.
            var highlighted = selectedItem();
            selection = selected;
            for (var i = 0; highlighted && i < result.Items.length; i++) {
                if (result.Items[i].Id === highlighted.Id) {
                    selection = requestedStart + i;
                    break;
                }
            }
        }
        if (onSuccess) {
            onSuccess();
        }
        currentFolder = folder;
        element('yellowAction').textContent = folder ? 'Filters' : 'Diagnostics';
        currentTitle = title;
        currentFilters = filters;
        totalItems = count;
        selected = Math.min(selection, Math.max(count - 1, 0));
        pageStart = folder ? Math.floor(selected / pageSize) * pageSize : 0;
        items = result.Items;
        if (!folder) {
            prepareHome();
        }
        showScreen('browser');
        renderItems();
        status(notice || (items.length ? 'Select an item.' : 'No items found.'));
        if (!folder && items.length) {
            refreshHome();
        }
    });
}

function homeLibrary(type, fallback) {
    var match = null;
    for (var i = 0; i < items.length; i++) {
        var library = items[i];
        if (library.CollectionType === type || (!library.CollectionType && fallback.test(library.Name))) {
            if (match) {
                return null; // Query all accessible libraries of this type together.
            }
            match = library;
        }
    }
    return match;
}

function setHomeItems(row, list) {
    var previous = row.list[row.cursor];
    row.list = list;
    row.cursor = Math.min(row.cursor, Math.max(0, list.length - 1));
    for (var i = 0; previous && i < list.length; i++) {
        if (list[i].Id === previous.Id) {
            row.cursor = i;
            break;
        }
    }
    row.start = Math.max(0, Math.min(row.start, list.length - shelfColumns, row.cursor));
    row.start = Math.max(row.start, row.cursor - shelfColumns + 1);
}

function prepareHome() {
    var movies = homeLibrary('movies', /^(movies|filme)$/i);
    var series = homeLibrary('tvshows', /^(series|serien)$/i);
    var user = '?UserId=' + encodeURIComponent(userId) + '&EnableUserData=true&Limit=20';
    function latest(library, type) {
        return '/Items/Latest' + user + '&IncludeItemTypes=' + type + '&GroupItems=true' +
            (library ? '&ParentId=' + encodeURIComponent(library.Id) : '');
    }
    function shelf(index, title, path) {
        var old = homeRows && homeRows[index];
        return { title: title, path: path, list: old ? old.list : [],
            message: old ? old.message : 'Loading...',
            cursor: old ? old.cursor : 0, start: old ? old.start : 0 };
    }
    homeRows = [
        shelf(0, 'Libraries'),
        shelf(1, 'Continue watching', '/UserItems/Resume' + user + '&MediaTypes=Video'),
        shelf(2, 'Recently added in ' + (movies ? movies.Name : 'Movies'), latest(movies, 'Movie')),
        shelf(3, 'Recently added in ' + (series ? series.Name : 'Series'), latest(series, 'Episode'))
    ];
    setHomeItems(homeRows[0], items);
    homeRows[0].message = '';
    if (!items.length) {
        homeRows.length = 1;
        homeIndex = 0;
    }
    if (!homeRows[homeIndex].list.length) {
        homeIndex = 0;
    }
}

function recentSeries(list) {
    var shows = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
        var entry = list[i];
        var id = entry.Type === 'Series' ? entry.Id : entry.SeriesId;
        if (id && !seen[id]) {
            seen[id] = true;
            shows.push(entry.Type === 'Series' ? entry : {
                Id: id, Type: 'Series', Name: entry.SeriesName || entry.Name,
                ImageTags: { Primary: entry.SeriesPrimaryImageTag }
            });
        }
    }
    return shows;
}

function refreshHome() {
    var rows = homeRows;
    function fetchRow(index) {
        var row = rows[index];
        var version = row.version = (row.version || 0) + 1;
        request('GET', row.path, null, function (error, result) {
            if (rows !== homeRows || version !== row.version) {
                return;
            }
            var list = index === 1 && result ? result.Items : result;
            if (error || Object.prototype.toString.call(list) !== '[object Array]') {
                row.message = 'Unavailable';
                reportException('home-row-' + index);
            } else {
                setHomeItems(row, index === 3 ? recentSeries(list) : list);
                row.message = '';
                if (!row.list.length && homeIndex === index) {
                    homeIndex = 0;
                }
            }
            if (!currentFolder) {
                renderItems();
            }
        });
    }
    for (var i = 1; i < rows.length; i++) {
        fetchRow(i);
    }
}

function moveShelf(row, step) {
    var target = row.cursor + step;
    if (target < 0 || target >= row.list.length) {
        return false;
    }
    row.cursor = target;
    row.start = Math.max(target - shelfColumns + 1, Math.min(row.start, target));
    return true;
}

function moveHome(code) {
    var row = homeRows[homeIndex];
    var step = code === 37 || code === 38 ? -1 : 1;
    if (code === 38 || code === 40) {
        var next = homeIndex + step;
        while (homeRows[next] && !homeRows[next].list.length) {
            next += step;
        }
        if (!homeRows[next]) {
            return;
        }
        var column = row.cursor - row.start;
        var destination = homeRows[next];
        destination.cursor = Math.min(destination.start + column, destination.list.length - 1);
        homeIndex = next;
    } else if (!moveShelf(row, step)) {
        return;
    }
    renderItems();
}

function fitPosterImage(image) {
    var width = image.naturalWidth || image.width;
    var height = image.naturalHeight || image.height;
    var frame = image.parentNode;
    if (!frame || !width || !height || !frame.clientWidth || !frame.clientHeight) {
        return;
    }
    var scale = Math.min(frame.clientWidth / width, frame.clientHeight / height);
    image.style.width = Math.round(width * scale) + 'px';
    image.style.height = Math.round(height * scale) + 'px';
}

function resizePosterImages() {
    var images = element('items').getElementsByTagName('img');
    for (var i = 0; i < images.length; i++) {
        fitPosterImage(images[i]);
    }
}

function shelfVisible(row) {
    return row.list.length > 0 || !!row.message;
}

function scrollHome(container) {
    var count = 0;
    var active = 0;
    for (var i = 0; i < homeRows.length; i++) {
        if (shelfVisible(homeRows[i])) {
            if (i === homeIndex) {
                active = count;
            }
            count++;
        }
    }
    var track = element('homeScroll');
    track.style.visibility = 'hidden';
    var rowHeight = container.children[0].offsetHeight;
    var viewport = container.clientHeight;
    if (!count || !rowHeight || !viewport) {
        return; // Hidden during playback; recalculate on return.
    }
    var height = rowHeight * count;
    var offset = Math.max(0, Math.min((active - 1) * rowHeight, height - viewport));
    container.scrollTop = offset;
    if (height <= viewport) {
        return;
    }
    track.style.visibility = 'visible';
    var thumb = element('homeThumb');
    thumb.style.height = Math.min(100, viewport * 100 / height) + '%';
    thumb.style.top = offset * 100 / height + '%';
}

function shelfPosition(shelf) {
    var length = shelf.list.length;
    return length ? (shelf.cursor ? '<  ' : '') + (shelf.cursor + 1) + ' / ' +
        length + (shelf.cursor < length - 1 ? '  >' : '') : '';
}

function renderItems() {
    var container = element('items');
    var home = !currentFolder && homeRows;
    element('browser').className = home ? 'home' : '';
    if (home) {
        if (!homeRows[0].section) {
            container.textContent = '';
        }
        for (var i = 0; i < homeRows.length; i++) {
            var shelf = homeRows[i];
            var section = shelf.section;
            if (!section) {
                section = document.createElement('div');
                shelf.section = section;
                container.appendChild(section);
            }
            section.className = 'shelf' + (i === homeIndex ? ' active' : '');
            section.style.display = shelfVisible(shelf) ? 'block' : 'none';
            var limit = Math.min(shelf.start + shelfColumns, shelf.list.length);
            // Keep the receiver's loaded artwork when only the highlight changes.
            if (shelf.renderedList !== shelf.list || shelf.renderedStart !== shelf.start) {
                section.textContent = '';
                var heading = document.createElement('h2');
                shelf.count = document.createElement('span');
                shelf.count.className = 'shelfCount';
                heading.appendChild(shelf.count);
                shelf.label = document.createElement('span');
                heading.appendChild(shelf.label);
                section.appendChild(heading);
                renderCards(section, shelf.list, shelf.start, limit, -1, true);
                shelf.renderedList = shelf.list;
                shelf.renderedStart = shelf.start;
            }
            shelf.label.textContent = shelf.title + (!shelf.list.length && shelf.message ?
                ' - ' + shelf.message : '');
            shelf.count.textContent = shelfPosition(shelf);
            for (var j = shelf.start; j < limit; j++) {
                section.children[j - shelf.start + 1].className =
                    i === homeIndex && j === shelf.cursor ? 'item selected' : 'item';
            }
        }
        showSelectedTitle();
        return;
    }
    container.textContent = '';
    element('heading').textContent = currentTitle;
    element('galleryInfo').textContent = totalItems ?
        'Items ' + (pageStart + 1) + '-' + Math.min(pageStart + items.length, totalItems) + ' of ' + totalItems :
        'No items';
    if (currentFilters.search || currentFilters.genre || currentFilters.watched || currentFilters.audio) {
        element('galleryInfo').textContent += ' | Filters active (including subfolders)';
    } else if (currentFilters.sort !== 'title') {
        element('galleryInfo').textContent += ' | Sorting active';
    }
    renderCards(container, items, 0, items.length, selected - pageStart, false);
    showSelectedTitle();
}

function cardTitle(item) {
    if (item.Type === 'Episode' && item.SeriesName) {
        return item.SeriesName + ' - ' + (item.ParentIndexNumber != null ? 'S' + item.ParentIndexNumber + ' ' : '') +
            (item.IndexNumber != null ? 'E' + item.IndexNumber + ' ' : '') + item.Name;
    }
    return item.Name;
}

function renderCards(container, list, first, end, active, home) {
    var pixelRatio = window.devicePixelRatio;
    if (typeof pixelRatio !== 'number' || !isFinite(pixelRatio) || pixelRatio < 1) {
        pixelRatio = 1;
    }
    var posterWidth = Math.ceil((home ? 188 : 180) * pixelRatio);
    var posterHeight = Math.ceil((home ? 106 : 165) * pixelRatio);
    for (var i = first; i < end; i++) {
        var item = list[i];
        var row = document.createElement('div');
        row.className = 'item' + (i === active ? ' selected' : '');
        var frame = document.createElement('span');
        frame.className = 'posterFrame';
        var imageId = item.Id;
        var imageTag = item.ImageTags && item.ImageTags.Primary;
        if (!imageTag && item.SeriesId && item.SeriesPrimaryImageTag) {
            imageId = item.SeriesId;
            imageTag = item.SeriesPrimaryImageTag;
        }
        if (imageId && imageTag) {
            var image = document.createElement('img');
            image.alt = '';
            image.onload = function () {
                fitPosterImage(this);
            };
            image.onerror = function () {
                var placeholder = document.createElement('span');
                placeholder.className = 'posterPlaceholder';
                placeholder.textContent = 'Artwork unavailable';
                this.parentNode.replaceChild(placeholder, this);
            };
            image.src = jellyfin + '/Items/' + encodeURIComponent(imageId) +
                '/Images/Primary?maxWidth=' + posterWidth + '&maxHeight=' + posterHeight +
                '&tag=' + encodeURIComponent(imageTag) +
                '&ApiKey=' + encodeURIComponent(token);
            frame.appendChild(image);
        } else {
            var placeholder = document.createElement('span');
            placeholder.className = 'posterPlaceholder';
            placeholder.textContent = 'No artwork';
            frame.appendChild(placeholder);
        }
        row.appendChild(frame);
        var watched = item.UserData && item.UserData.Played ? ' [watched]' : '';
        var progress = item.UserData && item.UserData.PlaybackPositionTicks > 0 ? ' [in progress]' : '';
        var label = document.createElement('span');
        label.className = 'itemTitle';
        label.textContent = home ? cardTitle(item) + watched : item.Name + watched + progress;
        row.appendChild(label);
        if (home && progress && item.RunTimeTicks > 0) {
            var bar = document.createElement('span');
            bar.className = 'resumeBar';
            bar.style.width = Math.min(100, item.UserData.PlaybackPositionTicks * 100 / item.RunTimeTicks) + '%';
            row.appendChild(bar);
        }
        container.appendChild(row);
    }
}

function showSelectedTitle() {
    var item = selectedItem();
    var playable = isPlayableVideo(item);
    element('watchedHelp').style.display = playable ? '' : 'none';
    element('openAction').textContent = playable ? 'Details' : 'Open';
    element('quickPlayHelp').style.display = playable ? '' : 'none';
    element('quickPlayAction').textContent = playLabel(item);
    if (!currentFolder && homeRows) {
        if (homeRows[0].section) {
            scrollHome(element('items'));
        }
        element('selectedTitle').textContent = item ? cardTitle(item) : '';
        return;
    }
    var row = element('items').children[selected - pageStart];
    var label = row && row.lastChild;
    element('selectedTitle').textContent = label && label.scrollHeight > label.clientHeight ?
        label.textContent : '';
}

function selectedItem() {
    if (!currentFolder && homeRows) {
        var row = homeRows[homeIndex];
        return row.list[row.cursor];
    }
    return items[selected - pageStart];
}

function selectOnPage(target) {
    var rows = element('items').children;
    var oldIndex = selected - pageStart;
    var newIndex = target - pageStart;
    if (rows[oldIndex]) {
        rows[oldIndex].className = 'item';
    }
    selected = target;
    if (rows[newIndex]) {
        rows[newIndex].className = 'item selected';
    }
    showSelectedTitle();
}

function isBrowseFolder(item) {
    return item.IsFolder || item.Type === 'Series' || item.Type === 'Season' ||
        item.Type === 'CollectionFolder' || item.Type === 'Folder';
}

function isPlayableVideo(item) {
    return item && !isBrowseFolder(item) && (item.MediaType === 'Video' ||
        item.Type === 'Movie' || item.Type === 'Episode' || item.Type === 'Video');
}

function playLabel(item) {
    return item && item.UserData && item.UserData.PlaybackPositionTicks > 0 ? 'Resume' : 'Play';
}

function openSelected() {
    var item = selectedItem();
    if (!item) {
        return;
    }
    if (isBrowseFolder(item)) {
        var previous = { folder: currentFolder, title: currentTitle, selection: selected, filters: copyFilters(currentFilters) };
        loadFolder(item.Id, item.Name, 0, function () { navigationHistory.push(previous); }, null, null, emptyFilters());
    } else if (isPlayableVideo(item)) {
        openDetails(item, false);
    } else {
        status('This item is not a supported video or folder.');
    }

}

function toggleWatched(item, onUpdated) {
    var watched = item.UserData && item.UserData.Played;
    var path = '/Users/' + encodeURIComponent(userId) + '/PlayedItems/' + encodeURIComponent(item.Id);
    var operation = beginBrowserOperation();
    request(watched ? 'DELETE' : 'POST', path, null, function (error, result) {
        if (operation !== browserOperation) {
            return;
        }
        cancelBrowserOperation();
        if (error || !result) {
            status(error || 'Could not update watched status.');
            return;
        }
        item.UserData = result;
        if (onUpdated) {
            onUpdated();
            return;
        }
        if (!currentFolder && homeRows) {
            homeRows[homeIndex].renderedList = null;
            renderItems();
            refreshHome();
            status(watched ? 'Marked unwatched.' : 'Marked watched.');
        } else if (currentFilters.watched) {
            loadFolder(currentFolder, currentTitle, selected, null, watched ? 'Marked unwatched.' : 'Marked watched.');
        } else {
            renderItems();
            status(watched ? 'Marked unwatched.' : 'Marked watched.');
        }
    });
}

function addOption(select, value, label) {
    var option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
}

function languageOptions(cultures) {
    var result = [];
    var seen = {};
    for (var i = 0; i < cultures.length; i++) {
        var culture = cultures[i];
        var aliases = culture.ThreeLetterISOLanguageNames || [];
        if (Object.prototype.toString.call(aliases) !== '[object Array]') {
            aliases = [];
        }
        aliases = aliases.slice(0);
        aliases.push(culture.ThreeLetterISOLanguageName);
        aliases.push(culture.TwoLetterISOLanguageName);
        var codes = [];
        for (var j = 0; j < aliases.length; j++) {
            var code = aliases[j];
            if (typeof code === 'string' && /^[a-z]{2,3}$/i.test(code)) {
                code = code.toLowerCase();
                if (codes.indexOf(code) === -1) {
                    codes.push(code);
                }
            }
        }
        codes.sort();
        var value = codes.join(',');
        if (value && !seen[value] && culture.DisplayName) {
            seen[value] = true;
            result.push({ value: value, name: culture.DisplayName });
        }
    }
    return result;
}

function availableLanguages(available, catalog) {
    var result = [];
    var seen = {};
    for (var i = 0; i < available.length; i++) {
        var entry = available[i];
        if (!entry || typeof entry.Value !== 'string' || !entry.Value ||
                typeof entry.Name !== 'string' || !entry.Name) {
            return null;
        }
        var code = entry.Value.toLowerCase();
        var option = { value: code, name: code === 'und' ? 'Unknown language' : entry.Name };
        if (code !== 'und') {
            for (var j = 0; j < catalog.length; j++) {
                if (catalog[j].value.split(',').indexOf(code) !== -1) {
                    option = catalog[j];
                    break;
                }
            }
        }
        if (!Object.prototype.hasOwnProperty.call(seen, option.value)) {
            seen[option.value] = true;
            result.push(option);
        }
    }
    return result;
}

function populateFilterForm() {
    var genre = element('filterGenre');
    var audio = element('filterAudio');
    while (genre.firstChild) {
        genre.removeChild(genre.firstChild);
    }
    while (audio.firstChild) {
        audio.removeChild(audio.firstChild);
    }
    addOption(genre, '', 'All genres');
    for (var i = 0; i < genres.length; i++) {
        addOption(genre, genres[i].Id, genres[i].Name);
    }
    addOption(audio, '', 'All languages');
    var selectedAudioAvailable = !currentFilters.audio;
    for (var j = 0; j < languages.length; j++) {
        addOption(audio, languages[j].value, languages[j].name);
        if (languages[j].value === currentFilters.audio) {
            selectedAudioAvailable = true;
        }
    }
    if (!selectedAudioAvailable) {
        addOption(audio, currentFilters.audio, 'Previously selected (no longer available)');
    }
    element('filterSearch').value = currentFilters.search;
    genre.value = currentFilters.genre;
    element('filterWatched').value = currentFilters.watched;
    element('filterSort').value = currentFilters.sort;
    audio.value = currentFilters.audio;
}

function openFilters() {
    if (!currentFolder) {
        status('Open a library or folder to filter it.');
        return;
    }
    var operation = beginBrowserOperation();
    status('Loading filter options...');
    request('GET', '/Genres?UserId=' + encodeURIComponent(userId) +
        '&ParentId=' + encodeURIComponent(currentFolder) + '&SortBy=SortName&SortOrder=Ascending',
        null, function (error, result) {
            if (operation !== browserOperation) {
                return;
            }
            if (error || !result || Object.prototype.toString.call(result.Items) !== '[object Array]') {
                cancelBrowserOperation();
                status(error || 'Jellyfin did not return genres.');
                return;
            }
            genres = result.Items;
            request('GET', '/Items/Filters2?UserId=' + encodeURIComponent(userId) +
                '&ParentId=' + encodeURIComponent(currentFolder) +
                '&Recursive=true&IncludeItemTypes=Movie,Series,Season,Episode,Video,MusicVideo,Trailer',
                null, function (filterError, filters) {
                if (operation !== browserOperation) {
                    return;
                }
                if (filterError || !filters ||
                        Object.prototype.toString.call(filters.AudioLanguages) !== '[object Array]') {
                    cancelBrowserOperation();
                    status(filterError || 'Jellyfin did not return available audio languages.');
                    return;
                }
                if (languageCatalog !== null) {
                    setAvailableLanguages(filters.AudioLanguages);
                    return;
                }
                request('GET', '/Localization/Cultures', null, function (languageError, cultures) {
                    if (operation !== browserOperation) {
                        return;
                    }
                    if (languageError || Object.prototype.toString.call(cultures) !== '[object Array]') {
                        cancelBrowserOperation();
                        status(languageError || 'Jellyfin did not return language names.');
                        return;
                    }
                    languageCatalog = languageOptions(cultures);
                    if (!languageCatalog.length) {
                        cancelBrowserOperation();
                        languageCatalog = null;
                        status('Jellyfin did not return usable language names.');
                        return;
                    }
                    setAvailableLanguages(filters.AudioLanguages);
                });
            });
        });
}

function setAvailableLanguages(available) {
    var options = availableLanguages(available, languageCatalog);
    if (options === null) {
        cancelBrowserOperation();
        status('Jellyfin returned invalid audio languages.');
        return;
    }
    languages = options;
    showFilters();
}

function showFilters() {
    cancelBrowserOperation();
    if (!visible) {
        return;
    }
    populateFilterForm();
    showScreen('filters');
    status('Choose filters for this folder.');
    element('filterSearch').focus();
}

function applyFilters() {
    if (loading) {
        return;
    }
    var filters = {
        search: element('filterSearch').value.replace(/^\s+|\s+$/g, ''),
        genre: element('filterGenre').value,
        watched: element('filterWatched').value,
        sort: element('filterSort').value,
        audio: element('filterAudio').value
    };
    loadFolder(currentFolder, currentTitle, 0, null, null, null, filters);
}

function resetFilterForm() {
    element('filterSearch').value = '';
    element('filterGenre').value = '';
    element('filterWatched').value = '';
    element('filterSort').value = 'title';
    element('filterAudio').value = '';
}

function cancelFilters() {
    showScreen('browser');
    status('Select an item.');
}
