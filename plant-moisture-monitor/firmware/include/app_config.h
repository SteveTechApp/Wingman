/* Sprig application configuration.
 *
 * Timing, battery and moisture constants. The moisture calibration values are
 * placeholders from the design notes and MUST be replaced with measured values
 * from the built sensor assembly and substrate before any status claim is made.
 */
#ifndef APP_CONFIG_H
#define APP_CONFIG_H

#define WAKE_INTERVAL_SECONDS       900u   /* 15 minutes */
#define WAKES_PER_DAY               96u    /* 24 h / 15 min */
#define MIN_REFRESH_INTERVAL_WAKES  4u     /* 60 minutes */
#define MAINTENANCE_INTERVAL_WAKES  96u    /* 24 hours since last refresh */

/* Bench calibration mode. Build with -DBENCH_CALIBRATION=1 or env:sprig_bench.
 * It sends text on PA6 at 9600 8N1 and does not refresh the display.
 */
#ifndef BENCH_CALIBRATION
#define BENCH_CALIBRATION           0
#endif

#ifndef BENCH_REPORT_INTERVAL_MS
#define BENCH_REPORT_INTERVAL_MS    1000u
#endif

#define BATTERY_LOW_MV              2500u
#define BATTERY_RESUME_MV           2550u

#define SENSOR_SAMPLE_COUNT         3u
#define FDC_I2C_ADDR_7BIT           0x50u

/* Calibration placeholders, pF. Replace after stem characterisation.
 * Each assembly length has its own dry and wet profile.
 */
#define CAL_DRY_PF_10CM             3.0f
#define CAL_WET_PF_10CM             8.0f
#define CAL_DRY_PF_20CM             3.2f
#define CAL_WET_PF_20CM             8.2f
#define CAL_DRY_PF_30CM             3.4f
#define CAL_WET_PF_30CM             8.4f

/* Fitted assembly length for this build: 10, 20 or 30 cm.
 * Override with a build flag for a different assembly length.
 */
#ifndef STEM_LENGTH_CM
#define STEM_LENGTH_CM              10u
#endif

#if (STEM_LENGTH_CM != 10u) && (STEM_LENGTH_CM != 20u) && (STEM_LENGTH_CM != 30u)
#error "STEM_LENGTH_CM must be 10, 20 or 30"
#endif

/* Relative moisture index thresholds, 0 to 100. */
#define MOISTURE_DRY_INDEX          30.0f
#define MOISTURE_WET_INDEX          75.0f
#define MOISTURE_HYSTERESIS         5.0f

/* A drier state needs this many consecutive valid readings. */
#define DRY_CONFIRM_SAMPLES         2u

#define EPD_REFRESH_TIMEOUT_MS      8000u
#define EPD_POWER_TIMEOUT_MS        1000u
#define EPD_RESET_TIMEOUT_MS        200u
#define BOOST_STARTUP_MS            5u

#define STATE_UNKNOWN               0xFFu
#define APP_MAGIC                   0x53505247u  /* "SPRG" */

#endif
