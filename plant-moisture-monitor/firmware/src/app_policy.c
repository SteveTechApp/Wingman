#include "app_policy.h"
#include "app_config.h"

static const calibration_profile_t calibration_profiles[] = {
    { CAL_DRY_PF_10CM, CAL_WET_PF_10CM },
    { CAL_DRY_PF_20CM, CAL_WET_PF_20CM },
    { CAL_DRY_PF_30CM, CAL_WET_PF_30CM }
};

const calibration_profile_t *app_calibration_profile(stem_length_t length)
{
    switch (length) {
    case STEM_LENGTH_10CM:
        return &calibration_profiles[0];
    case STEM_LENGTH_20CM:
        return &calibration_profiles[1];
    case STEM_LENGTH_30CM:
        return &calibration_profiles[2];
    default:
        return 0;
    }
}

static moisture_state_t classify_unknown(float index)
{
    if (index <= MOISTURE_DRY_INDEX) {
        return MOISTURE_DRY;
    }
    if (index >= MOISTURE_WET_INDEX) {
        return MOISTURE_WET;
    }
    return MOISTURE_GOOD;
}

void app_state_init(app_state_t *state)
{
    state->displayed = MOISTURE_UNKNOWN;
    state->pending = MOISTURE_UNKNOWN;
    state->candidate = MOISTURE_UNKNOWN;
    state->dry_streak = 0u;
    state->low_battery = 0u;
    state->wake_count = 0u;
    state->last_refresh_wake = 0u;
    state->last_maint_wake = 0u;
}

float app_capacitance_to_index(float capacitance_pf, stem_length_t length)
{
    const calibration_profile_t *profile = app_calibration_profile(length);
    float span;
    float index;

    if (profile == 0) {
        return 0.0f;
    }
    span = profile->wet_pf - profile->dry_pf;
    if (span < 0.1f) {
        return 0.0f;
    }
    index = (capacitance_pf - profile->dry_pf) * 100.0f / span;
    if (index < 0.0f) {
        index = 0.0f;
    } else if (index > 100.0f) {
        index = 100.0f;
    }
    return index;
}

moisture_state_t app_classify(float moisture_index, moisture_state_t displayed)
{
    switch (displayed) {
    case MOISTURE_DRY:
        if (moisture_index >= MOISTURE_WET_INDEX) {
            return MOISTURE_WET;
        }
        if (moisture_index >= MOISTURE_DRY_INDEX + MOISTURE_HYSTERESIS) {
            return MOISTURE_GOOD;
        }
        return MOISTURE_DRY;

    case MOISTURE_WET:
        if (moisture_index <= MOISTURE_DRY_INDEX) {
            return MOISTURE_DRY;
        }
        if (moisture_index <= MOISTURE_WET_INDEX - MOISTURE_HYSTERESIS) {
            return MOISTURE_GOOD;
        }
        return MOISTURE_WET;

    case MOISTURE_GOOD:
        if (moisture_index <= MOISTURE_DRY_INDEX - MOISTURE_HYSTERESIS) {
            return MOISTURE_DRY;
        }
        if (moisture_index >= MOISTURE_WET_INDEX + MOISTURE_HYSTERESIS) {
            return MOISTURE_WET;
        }
        return MOISTURE_GOOD;

    case MOISTURE_UNKNOWN:
    default:
        return classify_unknown(moisture_index);
    }
}

app_action_t app_cycle(app_state_t *state, float moisture_index, uint8_t sensor_ok)
{
    app_action_t action = {0u, MOISTURE_UNKNOWN};
    moisture_state_t target;
    uint8_t gap_ok;

    if (!sensor_ok) {
        /* A failed reading cancels a pending change and keeps the displayed state. */
        state->pending = state->displayed;
        state->candidate = state->displayed;
        state->dry_streak = 0u;
        return action;
    }

    if (state->displayed == MOISTURE_UNKNOWN) {
        target = app_classify(moisture_index, MOISTURE_UNKNOWN);
        action.should_refresh = 1u;
        action.state_to_draw = target;
        state->displayed = target;
        state->pending = target;
        state->candidate = target;
        state->dry_streak = 0u;
        state->last_refresh_wake = state->wake_count;
        state->last_maint_wake = state->wake_count;
        return action;
    }

    target = app_classify(moisture_index, state->displayed);

    if (target == state->displayed) {
        state->pending = state->displayed;
        state->dry_streak = 0u;
        state->candidate = state->displayed;
    } else if ((uint8_t)target > (uint8_t)state->displayed) {
        /* Toward wetter: apply at once, subject to the refresh gap. */
        state->pending = target;
        state->dry_streak = 0u;
        state->candidate = target;
    } else {
        /* Toward drier: require consecutive valid readings. */
        if (state->candidate == target) {
            if (state->dry_streak < 127u) {
                state->dry_streak++;
            }
        } else {
            state->candidate = target;
            state->dry_streak = 1u;
        }
        if (state->dry_streak >= DRY_CONFIRM_SAMPLES) {
            state->pending = target;
        }
    }

    gap_ok = ((state->wake_count - state->last_refresh_wake) >= MIN_REFRESH_INTERVAL_WAKES) ? 1u : 0u;

    if ((state->pending != state->displayed) && (state->pending != MOISTURE_UNKNOWN) && gap_ok) {
        action.should_refresh = 1u;
        action.state_to_draw = state->pending;
        state->displayed = state->pending;
        state->pending = state->displayed;
        state->candidate = state->displayed;
        state->dry_streak = 0u;
        state->last_refresh_wake = state->wake_count;
        state->last_maint_wake = state->wake_count;
        return action;
    }

    if (gap_ok && ((state->wake_count - state->last_maint_wake) >= MAINTENANCE_INTERVAL_WAKES)) {
        action.should_refresh = 1u;
        action.state_to_draw = state->displayed;
        state->last_refresh_wake = state->wake_count;
        state->last_maint_wake = state->wake_count;
    }

    return action;
}
