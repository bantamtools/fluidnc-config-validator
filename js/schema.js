// schema.js - Data-driven config schema for FluidNC
// Encodes all group() methods from the C++ codebase as declarative data.
// When firmware changes, update this file to match.

const ItemType = Object.freeze({
    STRING: 'string',
    BOOL: 'bool',
    INT: 'int',
    UINT: 'uint',
    FLOAT: 'float',
    PIN: 'pin',
    ENUM: 'enum',
    UART_MODE: 'uart_mode',
    SPEED_MAP: 'speed_map',
    SECTION: 'section',
    FACTORY: 'factory',
});

// Helper to define schema nodes concisely
function str() { return { type: ItemType.STRING }; }
function bool() { return { type: ItemType.BOOL }; }
function int(min, max) { return { type: ItemType.INT, min, max }; }
function uint(min, max) { return { type: ItemType.UINT, min, max }; }
function float(min, max) { return { type: ItemType.FLOAT, min, max }; }
function pin() { return { type: ItemType.PIN }; }
function enumType(values) { return { type: ItemType.ENUM, values }; }
function uartMode() { return { type: ItemType.UART_MODE }; }
function section(children) { return { type: ItemType.SECTION, children }; }
function factory(types) { return { type: ItemType.FACTORY, types }; }

// ============================================================
// Trinamic mode enum values
// ============================================================
const TRINAMIC_MODES = ['StealthChop', 'CoolStep', 'StallGuard'];

// Stepping engine enum values
const STEP_TYPES = ['TIMED', 'RMT', 'I2S_static', 'I2S_stream'];

// Parking axis enum
const AXIS_NAMES = ['X', 'Y', 'Z', 'A', 'B', 'C'];

// ============================================================
// Motor driver schemas (inheritance chains flattened)
// ============================================================

// StandardStepper::group() - base for all stepper drivers
const STANDARD_STEPPER_ITEMS = {
    step_pin: pin(),
    direction_pin: pin(),
    disable_pin: pin(),
};

// TrinamicBase::group() = StandardStepper + trinamic-specific
const TRINAMIC_BASE_ITEMS = {
    ...STANDARD_STEPPER_ITEMS,
    r_sense_ohms: float(0, 1.0),
    run_amps: float(0.05, 10.0),
    hold_amps: float(0.05, 10.0),
    microsteps: int(1, 256),
    toff_disable: int(0, 15),
    toff_stealthchop: int(2, 15),
    use_enable: bool(),
};

// TrinamicUartDriver::group() = TrinamicBase + uart address
const TRINAMIC_UART_ITEMS = {
    ...TRINAMIC_BASE_ITEMS,
    addr: int(0, 3),
    uart_num: int(0, 2),
};

// TrinamicSpiDriver::group() = TrinamicBase + SPI pins
const TRINAMIC_SPI_ITEMS = {
    ...TRINAMIC_BASE_ITEMS,
    cs_pin: pin(),
    spi_index: int(-1, 3),
};

// Motor driver factory types
const MOTOR_DRIVER_TYPES = {
    null_motor: {
        children: {},
    },
    standard_stepper: {
        children: { ...STANDARD_STEPPER_ITEMS },
    },
    stepstick: {
        children: {
            ...STANDARD_STEPPER_ITEMS,
            ms1_pin: pin(),
            ms2_pin: pin(),
            ms3_pin: pin(),
            reset_pin: pin(),
        },
    },
    tmc_2209: {
        children: {
            ...TRINAMIC_UART_ITEMS,
            run_mode: enumType(TRINAMIC_MODES),
            homing_mode: enumType(TRINAMIC_MODES),
            stallguard: int(0, 255),
            stallguard_debug: bool(),
            toff_coolstep: int(2, 15),
        },
    },
    tmc_2208: {
        children: {
            ...TRINAMIC_UART_ITEMS,
            run_mode: enumType(TRINAMIC_MODES),
            homing_mode: enumType(TRINAMIC_MODES),
            stallguard: int(-64, 63),
            stallguard_debug: bool(),
            toff_coolstep: int(2, 15),
        },
    },
    tmc_2130: {
        children: {
            ...TRINAMIC_SPI_ITEMS,
            run_mode: enumType(TRINAMIC_MODES),
            homing_mode: enumType(TRINAMIC_MODES),
            stallguard: int(-64, 63),
            stallguard_debug: bool(),
            toff_coolstep: int(2, 15),
        },
    },
    tmc_5160: {
        children: {
            ...TRINAMIC_SPI_ITEMS,
            run_mode: enumType(TRINAMIC_MODES),
            homing_mode: enumType(TRINAMIC_MODES),
            stallguard: int(-64, 63),
            stallguard_debug: bool(),
            toff_coolstep: int(2, 15),
            tpfd: int(0, 15),
        },
    },
    tmc_5160Pro: {
        children: {
            ...STANDARD_STEPPER_ITEMS,
            r_sense_ohms: float(0, 1.0),
            run_amps: float(0.05, 10.0),
            hold_amps: float(0.05, 10.0),
            microsteps: int(1, 256),
            toff_disable: int(0, 15),
            toff_stealthchop: int(2, 15),
            use_enable: bool(),
            run_mode: enumType(TRINAMIC_MODES),
            homing_mode: enumType(TRINAMIC_MODES),
            stallguard: int(-64, 63),
            stallguard_debug: bool(),
            toff_coolstep: int(2, 15),
            tpfd: int(0, 15),
        },
    },
    tmc_2160Pro: {
        children: {
            ...STANDARD_STEPPER_ITEMS,
            r_sense_ohms: float(0, 1.0),
            run_amps: float(0.05, 10.0),
            hold_amps: float(0.05, 10.0),
            microsteps: int(1, 256),
            toff_disable: int(0, 15),
            toff_stealthchop: int(2, 15),
            use_enable: bool(),
            run_mode: enumType(TRINAMIC_MODES),
            homing_mode: enumType(TRINAMIC_MODES),
            stallguard: int(-64, 63),
            stallguard_debug: bool(),
            toff_coolstep: int(2, 15),
        },
    },
    rc_servo: {
        children: {
            output_pin: pin(),
            pwm_hz: int(1, 500),
            min_pulse_us: float(0, 10000),
            max_pulse_us: float(0, 10000),
            timer_ms: int(0, 10000),
            initial_position_mm: float(-1e6, 1e6),
        },
    },
    solenoid: {
        children: {
            output_pin: pin(),
            pwm_hz: int(1000, 100000),
            off_percent: float(0, 100),
            pull_percent: float(0, 100),
            hold_percent: float(0, 100),
            pull_ms: int(0, 3000),
            direction_invert: bool(),
            timer_ms: int(0, 10000),
        },
    },
    dynamixel2: {
        children: {
            uart_num: int(0, 2),
            id: int(0, 255),
            count_min: int(0, 65535),
            count_max: int(0, 65535),
            timer_ms: int(0, 10000),
        },
    },
    unipolar: {
        children: {
            phase0_pin: pin(),
            phase1_pin: pin(),
            phase2_pin: pin(),
            phase3_pin: pin(),
            half_step: bool(),
        },
    },
};

// ============================================================
// Homing section
// ============================================================
const HOMING_SCHEMA = {
    cycle: int(-1, 6),
    allow_single_axis: bool(),
    positive_direction: bool(),
    mpos_mm: float(-1e6, 1e6),
    feed_mm_per_min: float(1.0, 100000.0),
    seek_mm_per_min: float(1.0, 100000.0),
    settle_ms: int(0, 1000),
    seek_scaler: float(1.0, 100.0),
    feed_scaler: float(1.0, 100.0),
};

// ============================================================
// Motor section
// ============================================================
const MOTOR_SCHEMA = {
    limit_neg_pin: pin(),
    limit_pos_pin: pin(),
    limit_all_pin: pin(),
    hard_limits: bool(),
    pulloff_mm: float(0.1, 100000),
    // Motor driver resolved via factory pattern
    __factory: { type: ItemType.FACTORY, types: MOTOR_DRIVER_TYPES },
};

// ============================================================
// Axis section (x, y, z, a, b, c)
// ============================================================
const AXIS_SCHEMA = {
    steps_per_mm: float(0.001, 100000),
    max_rate_mm_per_min: float(0.001, 100000),
    acceleration_mm_per_sec2: float(0.001, 100000),
    rapid_acceleration_mm_per_sec2: float(0.001, 100000),
    max_travel_mm: float(0.1, 10000000),
    soft_limits: bool(),
    unwind_g0: float(-1, 10000000),
    homing: section(HOMING_SCHEMA),
    motor0: section(MOTOR_SCHEMA),
    motor1: section(MOTOR_SCHEMA),
};

// ============================================================
// Axes section
// ============================================================
const AXES_SCHEMA = {
    shared_stepper_disable_pin: pin(),
    shared_stepper_reset_pin: pin(),
    // Dynamic axis entries
    x: section(AXIS_SCHEMA),
    y: section(AXIS_SCHEMA),
    z: section(AXIS_SCHEMA),
    a: section(AXIS_SCHEMA),
    b: section(AXIS_SCHEMA),
    c: section(AXIS_SCHEMA),
};

// ============================================================
// Stepping section
// ============================================================
const STEPPING_SCHEMA = {
    engine: enumType(STEP_TYPES),
    idle_ms: int(0, 10000000),
    pulse_us: int(0, 30),
    dir_delay_us: int(0, 10),
    disable_delay_us: int(0, 10),
    segments: int(6, 100),
};

// ============================================================
// Parking section
// ============================================================
const PARKING_SCHEMA = {
    enable: bool(),
    axis: enumType(AXIS_NAMES),
    target_mpos_mm: float(-1e6, 1e6),
    rate_mm_per_min: float(0, 1e6),
    pullout_distance_mm: float(0, 1e6),
    pullout_rate_mm_per_min: float(0, 1e6),
    park_on_feedhold: bool(),
};

// ============================================================
// Control section
// ============================================================
const CONTROL_SCHEMA = {
    safety_door_pin: pin(),
    enter_pin: pin(),
    reset_pin: pin(),
    feed_hold_pin: pin(),
    cycle_start_pin: pin(),
    macro0_pin: pin(),
    macro1_pin: pin(),
    macro2_pin: pin(),
    macro3_pin: pin(),
    long_press_ms: int(0, 10000),
};

// ============================================================
// UART section
// ============================================================
const UART_SCHEMA = {
    txd_pin: pin(),
    rxd_pin: pin(),
    rts_pin: pin(),
    cts_pin: pin(),
    baud: int(2400, 4000000),
    mode: uartMode(),
};

// ============================================================
// I2C section
// ============================================================
const I2C_SCHEMA = {
    sda_pin: pin(),
    scl_pin: pin(),
    frequency: int(100000, 4000000),
};

// ============================================================
// SPI section
// ============================================================
const SPI_SCHEMA = {
    miso_pin: pin(),
    mosi_pin: pin(),
    sck_pin: pin(),
};

// ============================================================
// SD Card section (SDMMC mode - Serama boards)
// ============================================================
const SDCARD_SCHEMA = {
    width: int(1, 4),
    clk_pin: pin(),
    cmd_pin: pin(),
    d0_pin: pin(),
    d1_pin: pin(),
    d2_pin: pin(),
    d3_pin: pin(),
    cd_pin: pin(),
    frequency_hz: int(400000, 50000000),
    // SPI mode alternative
    cs_pin: pin(),
    card_detect_pin: pin(),
};

// ============================================================
// OLED section
// ============================================================
const OLED_SCHEMA = {
    i2c_num: int(0, 1),
    i2c_address: int(0, 127),
    width: int(0, 256),
    height: int(0, 128),
    radio_delay_ms: int(0, 60000),
};

// ============================================================
// Encoder section
// ============================================================
const ENCODER_SCHEMA = {
    a_pin: pin(),
    b_pin: pin(),
    old_scroll_behavior: bool(),
};

// ============================================================
// Macros section
// ============================================================
const MACROS_SCHEMA = {
    startup_line0: str(),
    startup_line1: str(),
    macro0: str(),
    macro1: str(),
    macro2: str(),
    macro3: str(),
};

// ============================================================
// Start section
// ============================================================
const START_SCHEMA = {
    must_home: bool(),
    deactivate_parking: bool(),
    check_limits: bool(),
};

// ============================================================
// Coolant section
// ============================================================
const COOLANT_SCHEMA = {
    flood_pin: pin(),
    mist_pin: pin(),
    delay_ms: int(0, 10000),
};

// ============================================================
// Probe section
// ============================================================
const PROBE_SCHEMA = {
    pin: pin(),
    toolsetter_pin: pin(),
    check_mode_start: bool(),
};

// ============================================================
// User Outputs section
// ============================================================
const USER_OUTPUTS_SCHEMA = {
    analog0_pin: pin(),
    analog1_pin: pin(),
    analog2_pin: pin(),
    analog3_pin: pin(),
    analog0_hz: int(1, 20000000),
    analog1_hz: int(1, 20000000),
    analog2_hz: int(1, 20000000),
    analog3_hz: int(1, 20000000),
    digital0_pin: pin(),
    digital1_pin: pin(),
    digital2_pin: pin(),
    digital3_pin: pin(),
    digital4_pin: pin(),
    digital5_pin: pin(),
    digital6_pin: pin(),
    digital7_pin: pin(),
};

// ============================================================
// Spindle base fields (common to all spindles)
// ============================================================
const SPINDLE_BASE_ITEMS = {
    spinup_ms: int(0, 60000),
    spindown_ms: int(0, 60000),
    tool_num: int(0, 255),
    speed_map: { type: ItemType.SPEED_MAP },
    off_on_alarm: bool(),
};

// OnOff spindle
const ONOFF_SPINDLE_ITEMS = {
    ...SPINDLE_BASE_ITEMS,
    output_pin: pin(),
    enable_pin: pin(),
    direction_pin: pin(),
    disable_with_s0: bool(),
    s0_with_disable: bool(),
};

// Spindle factory types
const SPINDLE_TYPES = {
    NoSpindle: { children: { ...SPINDLE_BASE_ITEMS } },
    OnOff: { children: { ...ONOFF_SPINDLE_ITEMS } },
    Relay: { children: { ...ONOFF_SPINDLE_ITEMS } },
    PWM: {
        children: {
            ...ONOFF_SPINDLE_ITEMS,
            pwm_hz: int(1, 20000000),
        },
    },
    Laser: {
        children: {
            ...SPINDLE_BASE_ITEMS,
            output_pin: pin(),
            enable_pin: pin(),
            disable_with_s0: bool(),
            s0_with_disable: bool(),
            pwm_hz: int(1000, 100000),
        },
    },
    DAC: { children: { ...ONOFF_SPINDLE_ITEMS } },
    '10V': {
        children: {
            ...SPINDLE_BASE_ITEMS,
            forward_pin: pin(),
            reverse_pin: pin(),
            enable_pin: pin(),
            pwm_hz: int(1, 20000000),
            disable_with_s0: bool(),
            s0_with_disable: bool(),
        },
    },
    HBridge: {
        children: {
            ...SPINDLE_BASE_ITEMS,
            output_cw_pin: pin(),
            output_ccw_pin: pin(),
            enable_pin: pin(),
            pwm_hz: int(1, 20000000),
            disable_with_s0: bool(),
        },
    },
    Huanyang: {
        children: {
            ...SPINDLE_BASE_ITEMS,
            uart_num: int(0, 2),
            modbus_id: int(1, 247),
        },
    },
    YL620: {
        children: {
            ...SPINDLE_BASE_ITEMS,
            uart_num: int(0, 2),
            modbus_id: int(1, 247),
        },
    },
    H100: {
        children: {
            ...SPINDLE_BASE_ITEMS,
            uart_num: int(0, 2),
            modbus_id: int(1, 247),
        },
    },
    H2A: {
        children: {
            ...SPINDLE_BASE_ITEMS,
            uart_num: int(0, 2),
            modbus_id: int(1, 247),
        },
    },
    NowForever: {
        children: {
            ...SPINDLE_BASE_ITEMS,
            uart_num: int(0, 2),
            modbus_id: int(1, 247),
        },
    },
    BESC: {
        children: {
            ...SPINDLE_BASE_ITEMS,
            output_pin: pin(),
            enable_pin: pin(),
            direction_pin: pin(),
            disable_with_s0: bool(),
            pwm_hz: int(1, 20000000),
            min_pulse_us: int(500, 3000),
            max_pulse_us: int(500, 3000),
        },
    },
};

// ============================================================
// I2C Extender (for extenders section)
// ============================================================
const I2C_EXTENDER_SCHEMA = {
    device: enumType(['tca6408', 'pca9539']),
    device_id: int(0, 7),
    interrupt: pin(),
};

const PIN_EXTENDER_SCHEMA = {
    i2c_extender: section(I2C_EXTENDER_SCHEMA),
};

const EXTENDERS_SCHEMA = {
    i2c_num: int(0, 1),
    pinextender0: section(PIN_EXTENDER_SCHEMA),
    pinextender1: section(PIN_EXTENDER_SCHEMA),
    pinextender2: section(PIN_EXTENDER_SCHEMA),
    pinextender3: section(PIN_EXTENDER_SCHEMA),
};

// ============================================================
// UART Channel section
// ============================================================
const UART_CHANNEL_SCHEMA = {
    uart_num: int(0, 2),
    report_interval_ms: int(0, 60000),
};

// ============================================================
// I2SO section
// ============================================================
const I2SO_SCHEMA = {
    bck_pin: pin(),
    data_pin: pin(),
    ws_pin: pin(),
};

// ============================================================
// Kinematics factory types
// ============================================================
const KINEMATICS_TYPES = {
    Cartesian: { children: {} },
    CoreXY: { children: {} },
    midtbot: { children: {} },
    WallPlotter: {
        children: {
            segment_length: float(0.1, 100),
            left_anchor_x: float(-10000, 10000),
            left_anchor_y: float(-10000, 10000),
            right_anchor_x: float(-10000, 10000),
            right_anchor_y: float(-10000, 10000),
        },
    },
};

// ============================================================
// Ultrasonic section
// ============================================================
const ULTRASONIC_SCHEMA = {
    trig_pin: pin(),
    echo_pin: pin(),
};

// ============================================================
// ROOT SCHEMA - MachineConfig::group()
// ============================================================
const ROOT_SCHEMA = {
    board: str(),
    name: str(),
    meta: str(),
    arc_tolerance_mm: float(0.001, 1.0),
    junction_deviation_mm: float(0.001, 1.0),
    verbose_errors: bool(),
    report_inches: bool(),
    enable_parking_override_control: bool(),
    use_line_numbers: bool(),
    planner_blocks: int(10, 120),
    wifi_mode: int(-1, 3),
    usb_vid: uint(0, 0xFFFF),
    usb_pid: uint(0, 0xFFFF),

    // Sections
    stepping: section(STEPPING_SCHEMA),
    uart1: section(UART_SCHEMA),
    uart2: section(UART_SCHEMA),
    uart_channel1: section(UART_CHANNEL_SCHEMA),
    uart_channel2: section(UART_CHANNEL_SCHEMA),
    i2so: section(I2SO_SCHEMA),
    i2c0: section(I2C_SCHEMA),
    i2c1: section(I2C_SCHEMA),
    spi: section(SPI_SCHEMA),
    sdcard: section(SDCARD_SCHEMA),
    kinematics: section({ __factory: { type: ItemType.FACTORY, types: KINEMATICS_TYPES } }),
    axes: section(AXES_SCHEMA),
    control: section(CONTROL_SCHEMA),
    coolant: section(COOLANT_SCHEMA),
    probe: section(PROBE_SCHEMA),
    macros: section(MACROS_SCHEMA),
    start: section(START_SCHEMA),
    extenders: section(EXTENDERS_SCHEMA),
    parking: section(PARKING_SCHEMA),
    user_outputs: section(USER_OUTPUTS_SCHEMA),
    oled: section(OLED_SCHEMA),
    encoder: section(ENCODER_SCHEMA),
    ultrasonic: section(ULTRASONIC_SCHEMA),

    // Spindle factory - these appear as top-level sections with type name as key
    __spindle_factory: { type: ItemType.FACTORY, types: SPINDLE_TYPES, multiple: true },
};

// Export
window.ROOT_SCHEMA = ROOT_SCHEMA;
window.ItemType = ItemType;
window.MOTOR_DRIVER_TYPES = MOTOR_DRIVER_TYPES;
window.SPINDLE_TYPES = SPINDLE_TYPES;
window.TRINAMIC_MODES = TRINAMIC_MODES;
window.STEP_TYPES = STEP_TYPES;
window.AXIS_NAMES = AXIS_NAMES;
