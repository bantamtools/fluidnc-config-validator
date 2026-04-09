// app.js - UI orchestration for FluidNC Config Validator

let editor;
let currentTab = 'messages';
let lastResult = null;

document.addEventListener('DOMContentLoaded', () => {
    initEditor();
    initControls();
    initTabs();
});

// ============================================================
// CodeMirror Editor
// ============================================================

function initEditor() {
    editor = CodeMirror.fromTextArea(document.getElementById('config-editor'), {
        mode: 'yaml',
        theme: 'default',
        lineNumbers: true,
        gutters: ['CodeMirror-linenumbers', 'gutter-markers'],
        tabSize: 2,
        indentWithTabs: false,
        lineWrapping: false,
        viewportMargin: Infinity,
    });

    // Debounced validation on change
    let debounceTimer = null;
    editor.on('change', () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(runValidation, 400);
    });
}

// ============================================================
// Controls: board selector, file upload, validate button
// ============================================================

function initControls() {
    document.getElementById('board-select').addEventListener('change', runValidation);
    document.getElementById('validate-btn').addEventListener('click', runValidation);

    document.getElementById('file-input').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            editor.setValue(ev.target.result);
            runValidation();
        };
        reader.readAsText(file);
    });
}

// ============================================================
// Tabs: Messages vs Pin Summary
// ============================================================

function initTabs() {
    document.querySelectorAll('.results-tabs button').forEach(btn => {
        btn.addEventListener('click', () => {
            currentTab = btn.dataset.tab;
            document.querySelectorAll('.results-tabs button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById('messages-list').style.display = currentTab === 'messages' ? 'block' : 'none';
            document.getElementById('pin-summary').style.display = currentTab === 'pins' ? 'block' : 'none';
        });
    });
}

// ============================================================
// Run validation and update UI
// ============================================================

function runValidation() {
    const configText = editor.getValue();
    const boardType = document.getElementById('board-select').value;

    if (!configText.trim()) {
        clearResults();
        updateBanner('empty', 'Paste or upload a config file to validate');
        return;
    }

    const result = validate(configText, boardType);
    lastResult = result;

    updateBanner(
        result.errors.length > 0 ? 'fail' :
        result.warnings.length > 0 ? 'warn' : 'pass',
        result.errors.length > 0
            ? `${result.errors.length} error${result.errors.length !== 1 ? 's' : ''}, ${result.warnings.length} warning${result.warnings.length !== 1 ? 's' : ''}`
            : result.warnings.length > 0
                ? `No errors, ${result.warnings.length} warning${result.warnings.length !== 1 ? 's' : ''}`
                : 'Configuration is valid - no issues detected'
    );

    renderMessages(result.messages);
    renderPinSummary(result.pinTracker);
    updateGutterMarkers(result.messages);
}

// ============================================================
// Banner
// ============================================================

function updateBanner(cls, text) {
    const banner = document.getElementById('summary-banner');
    banner.className = cls;
    banner.textContent = text;
}

// ============================================================
// Messages list
// ============================================================

function renderMessages(messages) {
    const container = document.getElementById('messages-list');
    container.innerHTML = '';

    if (messages.length === 0) {
        container.innerHTML = '<div style="padding: 16px; color: var(--text-secondary); text-align: center;">No issues found</div>';
        return;
    }

    for (const msg of messages) {
        const div = document.createElement('div');
        div.className = `msg-item ${msg.level}`;

        const lineSpan = msg.line
            ? `<span class="msg-line">L${msg.line}</span>`
            : `<span class="msg-line">--</span>`;
        const levelTag = msg.level.toUpperCase();

        div.innerHTML = `${lineSpan}<strong>${levelTag}:</strong> ${escapeHtml(msg.text)}`;

        // Click to jump to line
        if (msg.line) {
            div.addEventListener('click', () => {
                editor.setCursor(msg.line - 1, 0);
                editor.focus();
            });
        }

        container.appendChild(div);
    }
}

// ============================================================
// Pin summary table
// ============================================================

function renderPinSummary(pinTracker) {
    const container = document.getElementById('pin-summary');
    if (!pinTracker) {
        container.innerHTML = '';
        return;
    }

    const summary = pinTracker.getSummary();

    let html = `<table>
        <thead>
            <tr><th>GPIO</th><th>Claimant</th><th>Function</th><th>Line</th></tr>
        </thead>
        <tbody>`;

    for (const entry of summary) {
        const rowClass = entry.conflict ? 'conflict' : entry.isProtected ? 'protected' : '';
        html += `<tr class="${rowClass}">
            <td>${entry.gpio}</td>
            <td>${escapeHtml(entry.claimant)}</td>
            <td>${entry.function}</td>
            <td>${entry.lineNum || '-'}</td>
        </tr>`;
    }

    html += '</tbody></table>';
    container.innerHTML = html;
}

// ============================================================
// Gutter markers and line highlights
// ============================================================

function updateGutterMarkers(messages) {
    // Clear all markers and highlights
    editor.clearGutter('gutter-markers');
    editor.eachLine(line => {
        editor.removeLineClass(line, 'background');
    });

    // Track worst level per line
    const lineLevel = new Map();
    for (const msg of messages) {
        if (!msg.line) continue;
        const current = lineLevel.get(msg.line);
        if (!current || (msg.level === 'error' && current !== 'error')) {
            lineLevel.set(msg.line, msg.level);
        }
    }

    for (const [line, level] of lineLevel) {
        const lineIdx = line - 1;
        if (lineIdx < 0 || lineIdx >= editor.lineCount()) continue;

        // Gutter marker
        const marker = document.createElement('span');
        if (level === 'error') {
            marker.className = 'gutter-error';
            marker.textContent = '\u25CF'; // filled circle
            editor.addLineClass(lineIdx, 'background', 'line-error');
        } else if (level === 'warning') {
            marker.className = 'gutter-warning';
            marker.textContent = '\u25CF';
            editor.addLineClass(lineIdx, 'background', 'line-warning');
        }
        editor.setGutterMarker(lineIdx, 'gutter-markers', marker);
    }
}

// ============================================================
// Utilities
// ============================================================

function clearResults() {
    document.getElementById('messages-list').innerHTML = '';
    document.getElementById('pin-summary').innerHTML = '';
    if (editor) {
        editor.clearGutter('gutter-markers');
        editor.eachLine(line => editor.removeLineClass(line, 'background'));
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
