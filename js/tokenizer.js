// tokenizer.js - Faithful port of FluidNC Tokenizer.cpp
// Line-based YAML tokenizer with indent tracking

const TokenState = Object.freeze({
    BOF: 'BOF',
    MATCHING: 'MATCHING',
    MATCHED: 'MATCHED',
    HELD: 'HELD',
    EOF: 'EOF',
});

class ParseError extends Error {
    constructor(lineNum, message) {
        super(`Line ${lineNum}: ${message}`);
        this.lineNum = lineNum;
    }
}

class Token {
    constructor() {
        this.key = '';
        this.value = null;   // null = section entry (empty value after colon)
        this.indent = -1;
        this.state = TokenState.BOF;
        this.lineNum = 0;
    }
}

class Tokenizer {
    constructor(input) {
        this._lines = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
        this._lineIndex = 0;
        this._token = new Token();
    }

    get token() {
        return this._token;
    }

    tokenize() {
        // If token was held, release it to MATCHING state
        if (this._token.state === TokenState.HELD) {
            this._token.state = TokenState.MATCHING;
            return true;
        }

        this._token.state = TokenState.MATCHING;

        // Try to parse the next meaningful line
        if (!this._nextLine()) {
            this._token.state = TokenState.EOF;
            return false;
        }

        return true;
    }

    _nextLine() {
        while (this._lineIndex < this._lines.length) {
            const rawLine = this._lines[this._lineIndex];
            this._lineIndex++;
            this._token.lineNum = this._lineIndex; // 1-based line numbers

            // Find first non-space character
            let indent = 0;
            while (indent < rawLine.length && rawLine[indent] === ' ') {
                indent++;
            }

            // Skip empty lines
            if (indent >= rawLine.length) {
                continue;
            }

            // Check for tabs
            if (rawLine[indent] === '\t') {
                throw new ParseError(this._token.lineNum,
                    'Use spaces, not tabs, for indentation');
            }

            // Skip comment-only lines
            if (rawLine[indent] === '#') {
                continue;
            }

            this._token.indent = indent;

            // Parse key and value from the line content (after indent)
            const content = rawLine.substring(indent);
            this._parseKeyValue(content);
            return true;
        }

        return false; // EOF
    }

    _parseKeyValue(content) {
        // Find the colon separator
        const colonIdx = content.indexOf(':');
        if (colonIdx < 0) {
            throw new ParseError(this._token.lineNum,
                `Key "${content.trim()}" must be followed by ':'`);
        }

        // Key is everything before the colon, trimmed
        const key = content.substring(0, colonIdx).trimEnd();
        if (key.length === 0) {
            throw new ParseError(this._token.lineNum,
                'Empty key before ":"');
        }

        // Validate first character is identifier-like
        if (!/^[a-zA-Z0-9_]/.test(key)) {
            throw new ParseError(this._token.lineNum,
                `Invalid character at start of key "${key}"`);
        }

        this._token.key = key;

        // Value is everything after the colon
        let valueStr = content.substring(colonIdx + 1).trimStart();

        // Handle inline comments for unquoted values
        if (valueStr.length === 0) {
            // Empty value = section entry
            this._token.value = null;
        } else if (valueStr[0] === '"') {
            // Double-quoted string
            const endQuote = valueStr.indexOf('"', 1);
            if (endQuote < 0) {
                throw new ParseError(this._token.lineNum,
                    'Unclosed double quote in value');
            }
            this._token.value = valueStr.substring(1, endQuote);
        } else if (valueStr[0] === "'") {
            // Single-quoted string
            const endQuote = valueStr.indexOf("'", 1);
            if (endQuote < 0) {
                throw new ParseError(this._token.lineNum,
                    'Unclosed single quote in value');
            }
            this._token.value = valueStr.substring(1, endQuote);
        } else {
            // Unquoted value - strip inline comments
            const commentIdx = valueStr.indexOf('#');
            if (commentIdx >= 0) {
                valueStr = valueStr.substring(0, commentIdx).trimEnd();
            }
            this._token.value = valueStr;
        }
    }
}

// Export for use in other modules
window.Tokenizer = Tokenizer;
window.TokenState = TokenState;
window.ParseError = ParseError;
