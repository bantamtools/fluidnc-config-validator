// boards.js - Board-specific pin tables and GPIO capabilities
// From FluidNC/src/Machine/BoardDetection_pins.inc and Pins/GPIOPinDetail.cpp

const PinCapability = Object.freeze({
    NONE: 0,
    RESERVED: 1,       // SPI flash pins - cannot use
    INPUT: 2,
    OUTPUT: 4,
    PULL_UP: 8,
    PULL_DOWN: 16,
    ADC: 32,
    PWM: 64,
    ISR: 128,
    UART: 256,
});

// Full capability with ADC
const FULL_ADC = PinCapability.INPUT | PinCapability.OUTPUT | PinCapability.PULL_UP |
    PinCapability.PULL_DOWN | PinCapability.ADC | PinCapability.PWM |
    PinCapability.ISR | PinCapability.UART;

// Full capability without ADC
const FULL_NO_ADC = PinCapability.INPUT | PinCapability.OUTPUT | PinCapability.PULL_UP |
    PinCapability.PULL_DOWN | PinCapability.PWM |
    PinCapability.ISR | PinCapability.UART;

// SERAMA GPIO capability map (from GPIOPinDetail.cpp:17-83)
function getSeramaCapabilities(pin) {
    // Full capability with ADC: 1-14, 17-20
    if ((pin >= 1 && pin <= 14) || (pin >= 17 && pin <= 20)) {
        return FULL_ADC;
    }
    // Full capability without ADC: 0, 15-16, 21, 26, 33-48
    if (pin === 0 || pin === 15 || pin === 16 || pin === 21 || pin === 26 ||
        (pin >= 33 && pin <= 48)) {
        return FULL_NO_ADC;
    }
    // Reserved (SPI flash): 22-25, 27-32
    if ((pin >= 22 && pin <= 25) || (pin >= 27 && pin <= 32)) {
        return PinCapability.RESERVED;
    }
    // Everything else: not available
    return PinCapability.NONE;
}

const PinFunction = Object.freeze({
    I2C_SDA: 'I2C_SDA',
    I2C_SCL: 'I2C_SCL',
    ENCODER_A: 'ENCODER_A',
    ENCODER_B: 'ENCODER_B',
    ENTER_BUTTON: 'ENTER_BUTTON',
    SD_CLK: 'SD_CLK',
    SD_CMD: 'SD_CMD',
    SD_D0: 'SD_D0',
    SD_D1: 'SD_D1',
    SD_D2: 'SD_D2',
    SD_D3: 'SD_D3',
    SD_CD: 'SD_CD',
    IO_EXPANDER_INT: 'IO_EXPANDER_INT',
    OTHER: 'OTHER',
});

// Config key name -> PinFunction mapping (from ParserHandler.h:144-181)
const CRITICAL_PIN_NAMES = {
    'a_pin': PinFunction.ENCODER_A,
    'b_pin': PinFunction.ENCODER_B,
    'enter_pin': PinFunction.ENTER_BUTTON,
    'sda_pin': PinFunction.I2C_SDA,
    'scl_pin': PinFunction.I2C_SCL,
    'clk_pin': PinFunction.SD_CLK,
    'cmd_pin': PinFunction.SD_CMD,
    'd0_pin': PinFunction.SD_D0,
    'd1_pin': PinFunction.SD_D1,
    'd2_pin': PinFunction.SD_D2,
    'd3_pin': PinFunction.SD_D3,
    'cd_pin': PinFunction.SD_CD,
};

// Board definitions from BoardDetection_pins.inc
const BOARDS = {
    Hen: {
        name: 'Bantam Tools Serama Hen',
        maxGPIO: 49,
        getCapabilities: getSeramaCapabilities,
        protectedPins: {
            35: { function: PinFunction.ENCODER_A, description: 'Encoder A' },
            48: { function: PinFunction.ENCODER_B, description: 'Encoder B' },
            36: { function: PinFunction.ENTER_BUTTON, description: 'Enter Button' },
            41: { function: PinFunction.I2C_SDA, description: 'I2C SDA' },
            40: { function: PinFunction.I2C_SCL, description: 'I2C SCL' },
            10: { function: PinFunction.SD_CLK, description: 'SD CLK' },
            9:  { function: PinFunction.SD_CMD, description: 'SD CMD' },
            8:  { function: PinFunction.SD_D0, description: 'SD D0' },
            7:  { function: PinFunction.SD_D1, description: 'SD D1' },
            13: { function: PinFunction.SD_D2, description: 'SD D2' },
            12: { function: PinFunction.SD_D3, description: 'SD D3' },
            14: { function: PinFunction.SD_CD, description: 'SD CD' },
        },
    },
    Rooster: {
        name: 'Bantam Tools Serama Rooster',
        maxGPIO: 49,
        getCapabilities: getSeramaCapabilities,
        protectedPins: {
            36: { function: PinFunction.ENCODER_A, description: 'Encoder A' },
            37: { function: PinFunction.ENCODER_B, description: 'Encoder B' },
            38: { function: PinFunction.ENTER_BUTTON, description: 'Enter Button' },
            40: { function: PinFunction.I2C_SDA, description: 'I2C SDA' },
            41: { function: PinFunction.I2C_SCL, description: 'I2C SCL' },
            5:  { function: PinFunction.SD_CLK, description: 'SD CLK' },
            6:  { function: PinFunction.SD_CMD, description: 'SD CMD' },
            2:  { function: PinFunction.SD_D0, description: 'SD D0' },
            1:  { function: PinFunction.SD_D1, description: 'SD D1' },
            11: { function: PinFunction.SD_D2, description: 'SD D2' },
            10: { function: PinFunction.SD_D3, description: 'SD D3' },
            12: { function: PinFunction.SD_CD, description: 'SD CD' },
            35: { function: PinFunction.IO_EXPANDER_INT, description: 'I/O Expander Interrupt' },
        },
    },
};

// Export
window.BOARDS = BOARDS;
window.PinFunction = PinFunction;
window.PinCapability = PinCapability;
window.CRITICAL_PIN_NAMES = CRITICAL_PIN_NAMES;
