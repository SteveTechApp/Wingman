/* Host tests for app_policy.c. Compile with tools/run_policy_test.py. */
#include <stdio.h>
#include <stdlib.h>
#include "app_policy.h"
#include "app_config.h"

#define CHECK(condition)                                                        \
    do {                                                                        \
        if (!(condition)) {                                                     \
            fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #condition); \
            return 1;                                                           \
        }                                                                       \
    } while (0)

static int test_first_boot(void)
{
    app_state_t state;
    app_action_t action;

    app_state_init(&state);
    action = app_cycle(&state, 50.0f, 1u);

    CHECK(action.should_refresh == 1u);
    CHECK(action.state_to_draw == MOISTURE_GOOD);
    CHECK(state.displayed == MOISTURE_GOOD);
    CHECK(state.last_refresh_wake == 0u);
    CHECK(state.last_maint_wake == 0u);
    return 0;
}

static int test_wetting_is_immediate_after_gap(void)
{
    app_state_t state;
    app_action_t action;
    uint32_t wake;

    app_state_init(&state);
    (void)app_cycle(&state, 50.0f, 1u);

    for (wake = 1u; wake < 4u; wake++) {
        state.wake_count = wake;
        action = app_cycle(&state, 50.0f, 1u);
        CHECK(action.should_refresh == 0u);
    }

    state.wake_count = 4u;
    action = app_cycle(&state, 80.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(action.state_to_draw == MOISTURE_WET);
    CHECK(state.displayed == MOISTURE_WET);
    return 0;
}

static int test_minimum_gap_holds_pending_state(void)
{
    app_state_t state;
    app_action_t action;

    app_state_init(&state);
    (void)app_cycle(&state, 50.0f, 1u);

    state.wake_count = 1u;
    action = app_cycle(&state, 80.0f, 1u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.pending == MOISTURE_WET);
    CHECK(state.displayed == MOISTURE_GOOD);

    state.wake_count = 3u;
    action = app_cycle(&state, 80.0f, 1u);
    CHECK(action.should_refresh == 0u);

    state.wake_count = 4u;
    action = app_cycle(&state, 80.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(action.state_to_draw == MOISTURE_WET);
    return 0;
}

static int test_drying_needs_two_readings_and_gap(void)
{
    app_state_t state;
    app_action_t action;

    app_state_init(&state);
    action = app_cycle(&state, 90.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(action.state_to_draw == MOISTURE_WET);

    state.wake_count = 1u;
    action = app_cycle(&state, 60.0f, 1u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.dry_streak == 1u);

    state.wake_count = 3u;
    action = app_cycle(&state, 60.0f, 1u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.dry_streak == 2u);

    state.wake_count = 4u;
    action = app_cycle(&state, 60.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(action.state_to_draw == MOISTURE_GOOD);
    CHECK(state.displayed == MOISTURE_GOOD);
    return 0;
}

static int test_good_to_dry_needs_two_readings(void)
{
    app_state_t state;
    app_action_t action;

    app_state_init(&state);
    (void)app_cycle(&state, 50.0f, 1u);

    state.wake_count = 4u;
    action = app_cycle(&state, 10.0f, 1u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.displayed == MOISTURE_GOOD);
    CHECK(state.pending == MOISTURE_GOOD);

    state.wake_count = 5u;
    action = app_cycle(&state, 10.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(action.state_to_draw == MOISTURE_DRY);
    return 0;
}

static int test_hysteresis(void)
{
    CHECK(app_classify(27.0f, MOISTURE_GOOD) == MOISTURE_GOOD);
    CHECK(app_classify(24.0f, MOISTURE_GOOD) == MOISTURE_DRY);
    CHECK(app_classify(78.0f, MOISTURE_GOOD) == MOISTURE_GOOD);
    CHECK(app_classify(81.0f, MOISTURE_GOOD) == MOISTURE_WET);

    CHECK(app_classify(33.0f, MOISTURE_DRY) == MOISTURE_DRY);
    CHECK(app_classify(36.0f, MOISTURE_DRY) == MOISTURE_GOOD);
    CHECK(app_classify(76.0f, MOISTURE_DRY) == MOISTURE_WET);

    CHECK(app_classify(72.0f, MOISTURE_WET) == MOISTURE_WET);
    CHECK(app_classify(69.0f, MOISTURE_WET) == MOISTURE_GOOD);
    CHECK(app_classify(20.0f, MOISTURE_WET) == MOISTURE_DRY);

    CHECK(app_classify(20.0f, MOISTURE_UNKNOWN) == MOISTURE_DRY);
    CHECK(app_classify(50.0f, MOISTURE_UNKNOWN) == MOISTURE_GOOD);
    CHECK(app_classify(80.0f, MOISTURE_UNKNOWN) == MOISTURE_WET);
    return 0;
}

static int test_maintenance_refresh_after_24h(void)
{
    app_state_t state;
    app_action_t action;
    uint32_t wake;

    app_state_init(&state);
    (void)app_cycle(&state, 50.0f, 1u);

    for (wake = 1u; wake < 96u; wake++) {
        state.wake_count = wake;
        action = app_cycle(&state, 50.0f, 1u);
        CHECK(action.should_refresh == 0u);
    }

    state.wake_count = 96u;
    action = app_cycle(&state, 50.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(action.state_to_draw == MOISTURE_GOOD);
    CHECK(state.last_maint_wake == 96u);
    return 0;
}

static int test_state_refresh_resets_maintenance_clock(void)
{
    app_state_t state;
    app_action_t action;
    uint32_t wake;

    app_state_init(&state);
    (void)app_cycle(&state, 50.0f, 1u);

    state.wake_count = 4u;
    action = app_cycle(&state, 80.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(state.last_refresh_wake == 4u);
    CHECK(state.last_maint_wake == 4u);

    for (wake = 5u; wake < 100u; wake++) {
        state.wake_count = wake;
        action = app_cycle(&state, 80.0f, 1u);
        CHECK(action.should_refresh == 0u);
    }

    state.wake_count = 100u;
    action = app_cycle(&state, 80.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(state.last_maint_wake == 100u);
    return 0;
}

static int test_pending_change_cancels_when_reading_returns(void)
{
    app_state_t state;
    app_action_t action;

    app_state_init(&state);
    (void)app_cycle(&state, 50.0f, 1u);

    state.wake_count = 1u;
    action = app_cycle(&state, 80.0f, 1u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.pending == MOISTURE_WET);

    state.wake_count = 2u;
    action = app_cycle(&state, 50.0f, 1u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.pending == MOISTURE_GOOD);

    state.wake_count = 4u;
    action = app_cycle(&state, 50.0f, 1u);
    CHECK(action.should_refresh == 0u);
    return 0;
}

static int test_sensor_fault_keeps_state_and_breaks_streak(void)
{
    app_state_t state;
    app_action_t action;

    app_state_init(&state);
    action = app_cycle(&state, 90.0f, 1u);
    CHECK(action.should_refresh == 1u);

    state.wake_count = 1u;
    action = app_cycle(&state, 60.0f, 1u);
    CHECK(state.dry_streak == 1u);

    state.wake_count = 2u;
    action = app_cycle(&state, 60.0f, 0u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.displayed == MOISTURE_WET);
    CHECK(state.dry_streak == 0u);

    state.wake_count = 4u;
    action = app_cycle(&state, 60.0f, 1u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.dry_streak == 1u);

    state.wake_count = 5u;
    action = app_cycle(&state, 60.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(action.state_to_draw == MOISTURE_GOOD);
    return 0;
}

static int test_sensor_fault_clears_pending_change(void)
{
    app_state_t state;
    app_action_t action;

    app_state_init(&state);
    (void)app_cycle(&state, 50.0f, 1u);

    state.wake_count = 1u;
    action = app_cycle(&state, 80.0f, 1u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.pending == MOISTURE_WET);

    state.wake_count = 2u;
    action = app_cycle(&state, 0.0f, 0u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.displayed == MOISTURE_GOOD);
    CHECK(state.pending == MOISTURE_GOOD);

    state.wake_count = 4u;
    action = app_cycle(&state, 10.0f, 1u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.dry_streak == 1u);

    state.wake_count = 5u;
    action = app_cycle(&state, 10.0f, 1u);
    CHECK(action.should_refresh == 1u);
    CHECK(action.state_to_draw == MOISTURE_DRY);
    return 0;
}

static int test_first_boot_with_sensor_fault_does_not_refresh(void)
{
    app_state_t state;
    app_action_t action;

    app_state_init(&state);
    action = app_cycle(&state, 0.0f, 0u);
    CHECK(action.should_refresh == 0u);
    CHECK(state.displayed == MOISTURE_UNKNOWN);
    return 0;
}

static int test_capacitance_to_index(void)
{
    CHECK(app_capacitance_to_index(3.0f, STEM_LENGTH_10CM) < 0.01f);
    CHECK(app_capacitance_to_index(3.5f, STEM_LENGTH_10CM) > 9.9f);
    CHECK(app_capacitance_to_index(3.5f, STEM_LENGTH_10CM) < 10.1f);
    CHECK(app_capacitance_to_index(5.5f, STEM_LENGTH_10CM) > 49.9f);
    CHECK(app_capacitance_to_index(5.5f, STEM_LENGTH_10CM) < 50.1f);
    CHECK(app_capacitance_to_index(8.0f, STEM_LENGTH_10CM) > 99.9f);
    CHECK(app_capacitance_to_index(0.0f, STEM_LENGTH_10CM) < 0.01f);
    CHECK(app_capacitance_to_index(10.0f, STEM_LENGTH_10CM) > 99.9f);
    return 0;
}

static int test_calibration_profiles(void)
{
    const calibration_profile_t *p10 = app_calibration_profile(STEM_LENGTH_10CM);
    const calibration_profile_t *p20 = app_calibration_profile(STEM_LENGTH_20CM);
    const calibration_profile_t *p30 = app_calibration_profile(STEM_LENGTH_30CM);

    CHECK(p10 != 0);
    CHECK(p20 != 0);
    CHECK(p30 != 0);
    CHECK(p10->dry_pf == CAL_DRY_PF_10CM);
    CHECK(p10->wet_pf == CAL_WET_PF_10CM);
    CHECK(p20->dry_pf == CAL_DRY_PF_20CM);
    CHECK(p20->wet_pf == CAL_WET_PF_20CM);
    CHECK(p30->dry_pf == CAL_DRY_PF_30CM);
    CHECK(p30->wet_pf == CAL_WET_PF_30CM);
    CHECK(p10 != p20);
    CHECK(p20 != p30);
    CHECK(app_calibration_profile((stem_length_t)15) == 0);
    CHECK(app_capacitance_to_index(5.0f, (stem_length_t)15) < 0.01f);
    return 0;
}

static int test_each_stem_length_uses_its_own_profile(void)
{
    const stem_length_t lengths[] = { STEM_LENGTH_10CM, STEM_LENGTH_20CM, STEM_LENGTH_30CM };
    size_t i;

    for (i = 0u; i < (sizeof(lengths) / sizeof(lengths[0])); i++) {
        const calibration_profile_t *profile = app_calibration_profile(lengths[i]);
        float midpoint;

        CHECK(profile != 0);
        CHECK(app_capacitance_to_index(profile->dry_pf, lengths[i]) < 0.01f);
        CHECK(app_capacitance_to_index(profile->wet_pf, lengths[i]) > 99.99f);
        midpoint = (profile->dry_pf + profile->wet_pf) / 2.0f;
        CHECK(app_capacitance_to_index(midpoint, lengths[i]) > 49.99f);
        CHECK(app_capacitance_to_index(midpoint, lengths[i]) < 50.01f);
    }
    return 0;
}

typedef int (*test_fn)(void);

int main(void)
{
    static const test_fn tests[] = {
        test_first_boot,
        test_wetting_is_immediate_after_gap,
        test_minimum_gap_holds_pending_state,
        test_drying_needs_two_readings_and_gap,
        test_good_to_dry_needs_two_readings,
        test_hysteresis,
        test_maintenance_refresh_after_24h,
        test_state_refresh_resets_maintenance_clock,
        test_pending_change_cancels_when_reading_returns,
        test_sensor_fault_keeps_state_and_breaks_streak,
        test_sensor_fault_clears_pending_change,
        test_first_boot_with_sensor_fault_does_not_refresh,
        test_capacitance_to_index,
        test_calibration_profiles,
        test_each_stem_length_uses_its_own_profile,
    };
    size_t count = sizeof(tests) / sizeof(tests[0]);
    size_t i;
    int failures = 0;

    for (i = 0; i < count; i++) {
        int result = tests[i]();
        if (result != 0) {
            failures++;
        }
    }

    if (failures == 0) {
        printf("PASS %zu policy tests\n", count);
        return 0;
    }
    fprintf(stderr, "FAILED %d of %zu policy tests\n", failures, count);
    return 1;
}
