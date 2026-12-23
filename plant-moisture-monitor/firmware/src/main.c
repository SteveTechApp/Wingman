#include <stdbool.h>
#include <stdint.h>

#include "app_config.h"
#include "app_policy.h"
#include "board.h"
#include "epd_uc8175.h"
#include "sensor_fdc1004.h"
#include "ui.h"
#if BENCH_CALIBRATION
#include "bench.h"
#endif

RTC_HandleTypeDef hrtc;

#if !BENCH_CALIBRATION
static uint8_t valid_state(uint8_t value)
{
    if ((value <= (uint8_t)MOISTURE_WET) || (value == (uint8_t)MOISTURE_UNKNOWN)) {
        return value;
    }
    return (uint8_t)MOISTURE_UNKNOWN;
}

/* Returns true when a valid saved state was restored. */
static bool app_state_load(app_state_t *state)
{
    uint32_t packed_state;
    uint32_t packed;

    if (RTC->BKP0R != APP_MAGIC) {
        app_state_init(state);
        return false;
    }

    packed_state = RTC->BKP4R;
    state->displayed = (moisture_state_t)valid_state((uint8_t)(packed_state & 0xFFu));
    state->pending = (moisture_state_t)valid_state((uint8_t)((packed_state >> 8) & 0xFFu));
    state->candidate = (moisture_state_t)valid_state((uint8_t)((packed_state >> 16) & 0xFFu));
    packed = (packed_state >> 24) & 0xFFu;
    state->dry_streak = (uint8_t)(packed & 0x7Fu);
    state->low_battery = (uint8_t)((packed & 0x80u) ? 1u : 0u);
    state->wake_count = RTC->BKP1R;
    state->last_refresh_wake = RTC->BKP2R;
    state->last_maint_wake = RTC->BKP3R;

    if (state->displayed == MOISTURE_UNKNOWN) {
        app_state_init(state);
        return false;
    }
    return true;
}

static void app_state_save(const app_state_t *state)
{
    uint32_t packed;

    packed = ((uint32_t)state->displayed) & 0xFFu;
    packed |= (((uint32_t)state->pending) & 0xFFu) << 8;
    packed |= (((uint32_t)state->candidate) & 0xFFu) << 16;
    packed |= (((uint32_t)(state->dry_streak & 0x7Fu)) | ((state->low_battery != 0u) ? 0x80u : 0u)) << 24;

    /* Clear the magic first so a reset during the write cannot mix old and new state. */
    RTC->BKP0R = 0u;
    RTC->BKP1R = state->wake_count;
    RTC->BKP2R = state->last_refresh_wake;
    RTC->BKP3R = state->last_maint_wake;
    RTC->BKP4R = packed;
    if (state->displayed != MOISTURE_UNKNOWN) {
        RTC->BKP0R = APP_MAGIC;
    }
}
#endif

void RTC_IRQHandler(void)
{
    HAL_RTCEx_WakeUpTimerIRQHandler(&hrtc);
}

int main(void)
{
#if BENCH_CALIBRATION
    HAL_Init();
    board_clock_init();
    bench_run();
    return 0;
#else
    app_state_t state;
    bool restored;

    HAL_Init();
    board_clock_init();
    board_rtc_init(&hrtc);

    restored = app_state_load(&state);
    if (restored) {
        state.wake_count++;
    }

    for (;;) {
        uint32_t vbat;
        float cap_pf = 0.0f;
        float index = 0.0f;
        bool sensor_ok = false;
        app_state_t before;
        app_action_t action;

        board_peripherals_init();

        /* Measure the coin cell while the 3.3 V rail is still off. */
        vbat = board_battery_mv();
        if ((state.low_battery == 0u) && (vbat <= BATTERY_LOW_MV)) {
            state.low_battery = 1u;
        } else if ((state.low_battery != 0u) && (vbat > BATTERY_RESUME_MV)) {
            state.low_battery = 0u;
        }

        before = state;

        if (state.low_battery == 0u) {
            board_boost_enable();
            sensor_ok = sensor_fdc1004_read_pf(&cap_pf);
            if (sensor_ok) {
                index = app_capacitance_to_index(cap_pf, (stem_length_t)STEM_LENGTH_CM);
            }
        }

        action = app_cycle(&state, index, sensor_ok ? 1u : 0u);

        if (action.should_refresh != 0u) {
            if (!epd_refresh(ui_bitmap_for_state(action.state_to_draw))) {
                /* Keep the old displayed state and retry on the next wake. */
                state = before;
            }
        }

        app_state_save(&state);
        board_prepare_stop();
        board_enter_stop();
        state.wake_count++;
    }
#endif
}
