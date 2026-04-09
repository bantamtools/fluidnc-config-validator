// pin-tracker.js - GPIO claim tracking and conflict detection
// Replicates GPIOPinDetail::_claimed[] and ProtectedPinTracker

class PinParseResult {
    constructor() {
        this.type = null;      // 'gpio', 'i2so', 'pinext', 'no_pin', 'void', null
        this.num = -1;         // pin number
        this.extenderIdx = -1; // for pinext: extender index
        this.attrs = [];       // ['pu', 'pd', 'low', 'high']
        this.raw = '';         // original string
        this.isUndefined = true;
    }
}

function parsePin(pinStr) {
    const result = new PinParseResult();
    if (!pinStr) return result;

    result.raw = pinStr;
    const trimmed = pinStr.trim();

    if (trimmed === '' || trimmed.toLowerCase() === 'no_pin' || trimmed.toLowerCase() === 'void') {
        result.type = trimmed === '' ? null : trimmed.toLowerCase();
        return result;
    }

    result.isUndefined = false;

    // Split on colons for attributes
    const parts = trimmed.split(':');
    const pinPart = parts[0];

    // Parse attributes
    for (let i = 1; i < parts.length; i++) {
        const attr = parts[i].toLowerCase();
        if (['pu', 'pd', 'low', 'high'].includes(attr)) {
            result.attrs.push(attr);
        } else {
            return { error: `Unknown pin attribute "${parts[i]}"`, raw: trimmed };
        }
    }

    // Parse prefix.number
    const dotIdx = pinPart.indexOf('.');
    if (dotIdx < 0) {
        // Could be bare "no_pin" or "void" (already handled above)
        return { error: `Invalid pin format "${trimmed}" - expected prefix.number`, raw: trimmed };
    }

    const prefix = pinPart.substring(0, dotIdx).toLowerCase();
    const numStr = pinPart.substring(dotIdx + 1);
    const num = parseInt(numStr, 10);

    if (isNaN(num) || num < 0) {
        return { error: `Invalid pin number "${numStr}" in "${trimmed}"`, raw: trimmed };
    }

    if (prefix === 'gpio') {
        result.type = 'gpio';
        result.num = num;
    } else if (prefix === 'i2so') {
        result.type = 'i2so';
        result.num = num;
    } else if (/^pinext\d$/.test(prefix)) {
        result.type = 'pinext';
        result.extenderIdx = parseInt(prefix.charAt(6), 10);
        result.num = num;
    } else {
        return { error: `Unknown pin prefix "${prefix}" in "${trimmed}"`, raw: trimmed };
    }

    return result;
}

class PinTracker {
    constructor(boardType) {
        this.board = BOARDS[boardType] || BOARDS.Hen;
        this.claims = new Map();     // gpioNum -> { claimant, lineNum, pinFunction }
        this.allPins = [];           // all parsed pins for summary
        this.errors = [];
        this.warnings = [];
        this.infos = [];
    }

    claimPin(pinStr, claimantPath, lineNum, configKeyName) {
        const parsed = parsePin(pinStr);

        if (parsed.error) {
            this.errors.push({ line: lineNum, text: parsed.error });
            return parsed;
        }

        if (parsed.isUndefined) {
            return parsed;
        }

        // Determine pin function from config key name
        const pinFunction = CRITICAL_PIN_NAMES[configKeyName] || PinFunction.OTHER;

        // Track all pins for summary
        this.allPins.push({
            type: parsed.type,
            num: parsed.num,
            claimant: claimantPath,
            lineNum: lineNum,
            pinFunction: pinFunction,
            raw: parsed.raw,
        });

        // Only GPIO pins participate in conflict detection
        if (parsed.type !== 'gpio') {
            return parsed;
        }

        const gpioNum = parsed.num;

        // Check GPIO capabilities
        const cap = this.board.getCapabilities(gpioNum);
        if (cap === PinCapability.NONE) {
            this.errors.push({
                line: lineNum,
                text: `GPIO${gpioNum} is not available on this hardware`,
            });
            return parsed;
        }
        if (cap === PinCapability.RESERVED) {
            this.errors.push({
                line: lineNum,
                text: `GPIO${gpioNum} is hardware reserved (SPI flash) and cannot be used`,
            });
            return parsed;
        }

        // Check max GPIO
        if (gpioNum >= this.board.maxGPIO) {
            this.errors.push({
                line: lineNum,
                text: `Pin number ${gpioNum} exceeds maximum ${this.board.maxGPIO - 1}`,
            });
            return parsed;
        }

        // Check pin attribute support
        for (const attr of parsed.attrs) {
            if (attr === 'pu' && !(cap & PinCapability.PULL_UP)) {
                this.warnings.push({
                    line: lineNum,
                    text: `GPIO${gpioNum} does not support :pu attribute`,
                });
            }
            if (attr === 'pd' && !(cap & PinCapability.PULL_DOWN)) {
                this.warnings.push({
                    line: lineNum,
                    text: `GPIO${gpioNum} does not support :pd attribute`,
                });
            }
        }

        // Check protected pin violations (GPIOPinDetail.cpp:161-191)
        const protectedEntry = this.board.protectedPins[gpioNum];
        if (protectedEntry) {
            if (pinFunction === PinFunction.OTHER || pinFunction !== protectedEntry.function) {
                if (pinFunction === PinFunction.OTHER) {
                    this.errors.push({
                        line: lineNum,
                        text: `GPIO${gpioNum} is reserved for ${protectedEntry.description}`,
                    });
                } else {
                    this.errors.push({
                        line: lineNum,
                        text: `GPIO${gpioNum} reserved for ${protectedEntry.description}, requested for ${pinFunction}`,
                    });
                }
                return parsed;
            } else {
                // Same function - info, skip claiming
                this.infos.push({
                    line: lineNum,
                    text: `GPIO${gpioNum} already configured for ${protectedEntry.description}`,
                });
                return parsed;
            }
        }

        // Check duplicate claims (GPIOPinDetail.cpp:193)
        const existing = this.claims.get(gpioNum);
        if (existing) {
            this.errors.push({
                line: lineNum,
                text: `GPIO${gpioNum} is already in use by ${existing.claimant} (line ${existing.lineNum})`,
            });
            return parsed;
        }

        // Claim the pin
        this.claims.set(gpioNum, {
            claimant: claimantPath,
            lineNum: lineNum,
            pinFunction: pinFunction,
        });

        return parsed;
    }

    getSummary() {
        // Build sorted list of all GPIO claims
        const gpioList = [];
        for (const [gpioNum, claim] of this.claims) {
            gpioList.push({
                gpio: gpioNum,
                claimant: claim.claimant,
                lineNum: claim.lineNum,
                function: claim.pinFunction,
                conflict: false,
            });
        }

        // Add protected pins not explicitly claimed
        for (const [gpioStr, entry] of Object.entries(this.board.protectedPins)) {
            const gpioNum = parseInt(gpioStr, 10);
            if (!this.claims.has(gpioNum)) {
                gpioList.push({
                    gpio: gpioNum,
                    claimant: `[Board: ${entry.description}]`,
                    lineNum: null,
                    function: entry.function,
                    conflict: false,
                    isProtected: true,
                });
            }
        }

        // Mark conflicts
        for (const err of this.errors) {
            const match = err.text.match(/GPIO(\d+) is already in use/);
            if (match) {
                const num = parseInt(match[1], 10);
                gpioList.forEach(p => { if (p.gpio === num) p.conflict = true; });
            }
        }

        gpioList.sort((a, b) => a.gpio - b.gpio);
        return gpioList;
    }
}

// Export
window.PinTracker = PinTracker;
window.parsePin = parsePin;
