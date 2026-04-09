// validator.js - Core validation engine
// Implements the 4-phase pipeline: Parse -> AfterParse -> Validate -> Init checks

class ValidationResult {
    constructor() {
        this.messages = [];     // { level: 'error'|'warning'|'info', line: N, text: '...' }
        this.parsed = {};       // parsed config tree for afterParse checks
        this.pinTracker = null;
    }

    error(line, text) {
        this.messages.push({ level: 'error', line, text });
    }
    warning(line, text) {
        this.messages.push({ level: 'warning', line, text });
    }
    info(line, text) {
        this.messages.push({ level: 'info', line, text });
    }

    get errors() { return this.messages.filter(m => m.level === 'error'); }
    get warnings() { return this.messages.filter(m => m.level === 'warning'); }
}

// ============================================================
// Value parsers - match firmware's Parser.cpp behavior
// ============================================================

function parseBool(value) {
    if (value === null || value === undefined) return false;
    return value.toString().toLowerCase() === 'true';
}

function parseInt32(value) {
    if (value === null || value === undefined) return NaN;
    const f = parseFloat(value);
    if (isNaN(f)) return NaN;
    return Math.round(f);  // firmware uses lroundf()
}

function parseUint32(value) {
    if (value === null || value === undefined) return NaN;
    const str = value.toString().trim();
    // Support hex format
    if (str.startsWith('0x') || str.startsWith('0X')) {
        const n = parseInt(str, 16);
        return isNaN(n) ? NaN : n;
    }
    const f = parseFloat(str);
    if (isNaN(f)) return NaN;
    return Math.round(f);
}

function parseFloat32(value) {
    if (value === null || value === undefined) return NaN;
    return parseFloat(value);
}

function parseUartMode(value) {
    // Format: 8N1, 7E2, etc.
    if (!value || value.length < 3) return { error: 'Invalid UART mode format (expected e.g. "8N1")' };
    const bits = parseInt(value[0], 10);
    if (isNaN(bits) || bits < 5 || bits > 8) return { error: `Invalid data bits "${value[0]}" (must be 5-8)` };
    const parity = value[1].toUpperCase();
    if (!['N', 'O', 'E'].includes(parity)) return { error: `Invalid parity "${value[1]}" (must be N, O, or E)` };
    const stopStr = value.substring(2);
    if (!['1', '1.5', '2'].includes(stopStr)) return { error: `Invalid stop bits "${stopStr}" (must be 1, 1.5, or 2)` };
    return { bits, parity, stop: stopStr };
}

function constrainWithMessage(value, min, max, name, lineNum, result) {
    if (value < min || value > max) {
        const clamped = Math.max(min, Math.min(max, value));
        result.warning(lineNum,
            `${name} value ${value} constrained to range (${min}, ${max})`);
        return clamped;
    }
    return value;
}

// ============================================================
// Phase 1: Parse - Recursive descent matching ParserHandler::enterSection()
// ============================================================

function parseSection(sectionName, schema, tokenizer, pinTracker, result, path) {
    const sectionPath = path ? `${path}/${sectionName}` : sectionName;
    const parsed = {};
    const seenKeys = new Set();

    const entryIndent = tokenizer.token.indent;

    // Advance to first child token
    if (!tokenizer.tokenize()) return parsed;

    const thisIndent = tokenizer.token.indent;

    // If no deeper indent, this section is empty
    if (thisIndent <= entryIndent) {
        tokenizer.token.state = TokenState.HELD;
        return parsed;
    }

    // Process tokens at this indent level
    while (tokenizer.token.state !== TokenState.EOF && tokenizer.token.indent >= thisIndent) {
        // Skip tokens deeper than our level (subsection content handled by recursion)
        if (tokenizer.token.indent > thisIndent) {
            if (!tokenizer.tokenize()) break;
            continue;
        }

        const key = tokenizer.token.key;
        const keyLower = key.toLowerCase();
        const value = tokenizer.token.value;
        const lineNum = tokenizer.token.lineNum;

        // Check for duplicate keys at same level
        if (seenKeys.has(keyLower)) {
            result.warning(lineNum, `Duplicate key "${key}" in ${sectionPath}`);
        }
        seenKeys.add(keyLower);

        // Try to match against schema
        let matched = false;

        // Check direct children
        for (const [schemaKey, schemaDef] of Object.entries(schema)) {
            if (schemaKey.startsWith('__')) continue; // skip factory markers
            if (schemaKey.toLowerCase() !== keyLower) continue;

            matched = true;
            tokenizer.token.state = TokenState.MATCHED;

            if (schemaDef.type === ItemType.SECTION) {
                // Recurse into section
                parsed[schemaKey] = parseSection(key, schemaDef.children, tokenizer, pinTracker, result, sectionPath);
            } else {
                // Parse value item
                parseItem(schemaKey, schemaDef, value, lineNum, pinTracker, result, sectionPath, parsed);
            }
            break;
        }

        // Check factory types if not matched
        if (!matched) {
            for (const [factoryKey, factoryDef] of Object.entries(schema)) {
                if (!factoryKey.startsWith('__')) continue;
                if (factoryDef.type !== ItemType.FACTORY) continue;

                for (const [typeName, typeDef] of Object.entries(factoryDef.types)) {
                    if (typeName.toLowerCase() !== keyLower) continue;

                    matched = true;
                    tokenizer.token.state = TokenState.MATCHED;

                    // Check for duplicate driver types in same section (e.g., tmc_2209 AND null_motor under motor0)
                    const factoryGroup = factoryKey;
                    if (parsed[`__factoryType_${factoryGroup}`]) {
                        result.error(lineNum,
                            `Conflicting type "${key}" - already have "${parsed[`__factoryType_${factoryGroup}`]}" in ${sectionPath}`);
                    }
                    parsed[`__factoryType_${factoryGroup}`] = typeName;

                    if (value === null && Object.keys(typeDef.children).length > 0) {
                        // Section-style factory entry
                        parsed[typeName] = parseSection(typeName, typeDef.children, tokenizer, pinTracker, result, sectionPath);
                    } else if (value === null && Object.keys(typeDef.children).length === 0) {
                        // Empty factory entry (e.g., null_motor:)
                        parsed[typeName] = {};
                        // Consume any deeper tokens
                        if (tokenizer.tokenize()) {
                            if (tokenizer.token.indent > thisIndent) {
                                // Unexpected children under empty type
                                result.warning(tokenizer.token.lineNum,
                                    `Unexpected content under "${key}" in ${sectionPath}`);
                                while (tokenizer.token.state !== TokenState.EOF && tokenizer.token.indent > thisIndent) {
                                    if (!tokenizer.tokenize()) break;
                                }
                            }
                            tokenizer.token.state = TokenState.HELD;
                        }
                    }
                    break;
                }
                if (matched) break;
            }
        }

        // Unmatched key
        if (!matched) {
            if (tokenizer.token.state === TokenState.MATCHING) {
                result.warning(lineNum, `Ignored key "${key}" in ${sectionPath}`);
            }
            // Skip any children of this unmatched section
            if (value === null) {
                // It's a section-style entry, skip its children
                if (tokenizer.tokenize()) {
                    while (tokenizer.token.state !== TokenState.EOF && tokenizer.token.indent > thisIndent) {
                        if (!tokenizer.tokenize()) break;
                    }
                    tokenizer.token.state = TokenState.HELD;
                }
            }
        }

        // Advance to next token
        if (!tokenizer.tokenize()) break;
    }

    // Hold the token that caused us to exit (it belongs to parent)
    if (tokenizer.token.state !== TokenState.EOF) {
        tokenizer.token.state = TokenState.HELD;
    }

    return parsed;
}

function parseItem(name, def, value, lineNum, pinTracker, result, path, parsed) {
    const fullPath = `${path}/${name}`;

    switch (def.type) {
        case ItemType.STRING:
            parsed[name] = value || '';
            break;

        case ItemType.BOOL:
            parsed[name] = parseBool(value);
            break;

        case ItemType.INT: {
            const n = parseInt32(value);
            if (isNaN(n)) {
                result.error(lineNum, `Invalid integer value "${value}" for ${fullPath}`);
            } else {
                parsed[name] = constrainWithMessage(n, def.min, def.max, fullPath, lineNum, result);
            }
            break;
        }

        case ItemType.UINT: {
            const n = parseUint32(value);
            if (isNaN(n) || n < 0) {
                result.error(lineNum, `Invalid unsigned integer value "${value}" for ${fullPath}`);
            } else if (def.min !== undefined && def.max !== undefined) {
                parsed[name] = constrainWithMessage(n, def.min, def.max, fullPath, lineNum, result);
            } else {
                parsed[name] = n;
            }
            break;
        }

        case ItemType.FLOAT: {
            const f = parseFloat32(value);
            if (isNaN(f)) {
                result.error(lineNum, `Invalid float value "${value}" for ${fullPath}`);
            } else if (def.min !== undefined && def.max !== undefined) {
                parsed[name] = constrainWithMessage(f, def.min, def.max, fullPath, lineNum, result);
            } else {
                parsed[name] = f;
            }
            break;
        }

        case ItemType.PIN:
            parsed[name] = value || '';
            parsed[`__${name}_line`] = lineNum;
            if (value && value.trim() !== '') {
                pinTracker.claimPin(value, fullPath, lineNum, name);
            }
            break;

        case ItemType.ENUM: {
            if (!value || value.trim() === '') {
                result.warning(lineNum, `Empty enum value for ${fullPath}`);
                break;
            }
            const matchIdx = def.values.findIndex(v => v.toLowerCase() === value.toLowerCase());
            if (matchIdx < 0) {
                result.error(lineNum,
                    `Invalid value "${value}" for ${fullPath}. Valid values: ${def.values.join(', ')}`);
            }
            parsed[name] = value;
            break;
        }

        case ItemType.UART_MODE: {
            if (!value) break;
            const uartResult = parseUartMode(value);
            if (uartResult.error) {
                result.error(lineNum, `${fullPath}: ${uartResult.error}`);
            }
            parsed[name] = value;
            break;
        }

        case ItemType.SPEED_MAP:
            parsed[name] = value;
            break;

        default:
            result.warning(lineNum, `Unknown item type for ${fullPath}`);
    }
}

// ============================================================
// Phase 2: AfterParse - Post-parse structural checks
// ============================================================

function runAfterParse(parsed, result) {
    // Get stepping config for rate calculations
    const stepping = parsed.stepping || {};
    const pulseUs = stepping.pulse_us !== undefined ? stepping.pulse_us : 4;
    const fStepperTimer = 20000000; // Default timer frequency
    const maxPulsesPerSec = fStepperTimer / (2 * Math.max(pulseUs, 1));

    // Check each axis stepping rate
    const axes = parsed.axes || {};
    for (const axisName of ['x', 'y', 'z', 'a', 'b', 'c']) {
        const axis = axes[axisName];
        if (!axis) continue;

        const stepsPerMm = axis.steps_per_mm;
        const maxRate = axis.max_rate_mm_per_min;
        if (stepsPerMm !== undefined && maxRate !== undefined) {
            const stepRate = (stepsPerMm * maxRate) / 60.0;
            if (stepRate > maxPulsesPerSec) {
                result.error(null,
                    `Axis ${axisName.toUpperCase()}: stepping rate ${Math.round(stepRate)} steps/sec ` +
                    `exceeds maximum ${Math.round(maxPulsesPerSec)} steps/sec ` +
                    `(steps_per_mm=${stepsPerMm} * max_rate=${maxRate} / 60)`);
            }
        }
    }

    // USB VID/PID cross-check
    const hasVid = parsed.usb_vid !== undefined;
    const hasPid = parsed.usb_pid !== undefined;
    if (hasVid !== hasPid) {
        result.warning(null, 'usb_vid and usb_pid should both be specified or neither');
    }
}

// ============================================================
// Phase 3: Validate - Cross-field consistency
// ============================================================

function runValidate(parsed, result) {
    // OLED i2c_num reference check
    const oled = parsed.oled;
    if (oled && oled.i2c_num !== undefined) {
        const i2cKey = `i2c${oled.i2c_num}`;
        if (!parsed[i2cKey]) {
            result.warning(null,
                `OLED references ${i2cKey} but it is not configured`);
        }
    }
}

// ============================================================
// Phase 4: Init checks - Structural validation
// ============================================================

function runInitChecks(parsed, result) {
    const axes = parsed.axes || {};

    for (const axisName of ['x', 'y', 'z', 'a', 'b', 'c']) {
        const axis = axes[axisName];
        if (!axis) continue;

        // motor1 without motor0 check (Axes.cpp:58)
        if (axis.motor1 && !axis.motor0) {
            result.error(null,
                `Axis ${axisName.toUpperCase()}: motor1 defined without motor0`);
        }
    }
}

// ============================================================
// Main validation entry point
// ============================================================

function validate(configText, boardType) {
    const result = new ValidationResult();
    const pinTracker = new PinTracker(boardType);
    result.pinTracker = pinTracker;

    try {
        // Phase 1: Tokenize and parse
        const tokenizer = new Tokenizer(configText);

        // Do NOT prime the tokenizer - parseSection will call tokenize()
        // Root token starts at indent -1, so children at indent 0 are correctly detected

        // Parse root section
        result.parsed = parseSection('config', ROOT_SCHEMA, tokenizer, pinTracker, result, '');

        // Phase 2: AfterParse checks
        runAfterParse(result.parsed, result);

        // Phase 3: Validate checks
        runValidate(result.parsed, result);

        // Phase 4: Init-time structural checks
        runInitChecks(result.parsed, result);

    } catch (e) {
        if (e instanceof ParseError) {
            result.error(e.lineNum, e.message);
        } else {
            result.error(null, `Unexpected error: ${e.message}`);
        }
    }

    // Collect pin tracker messages
    for (const msg of pinTracker.errors) {
        result.error(msg.line, msg.text);
    }
    for (const msg of pinTracker.warnings) {
        result.warning(msg.line, msg.text);
    }
    for (const msg of pinTracker.infos) {
        result.info(msg.line, msg.text);
    }

    // Sort messages by line number (nulls last)
    result.messages.sort((a, b) => {
        if (a.line === null && b.line === null) return 0;
        if (a.line === null) return 1;
        if (b.line === null) return -1;
        return a.line - b.line;
    });

    return result;
}

// Export
window.validate = validate;
window.ValidationResult = ValidationResult;
