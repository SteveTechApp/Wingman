/* Pure status and refresh policy. No HAL calls; host-testable. */
#ifndef APP_POLICY_H
#define APP_POLICY_H

#include <stdint.h>

typedef enum {
    MOISTURE_DRY = 0,
    MOISTURE_GOOD = 1,
    MOISTURE_WET = 2,
    MOISTURE_UNKNOWN = 255
} moisture_state_t;

typedef enum {
    STEM_LENGTH_10CM = 10,
    STEM_LENGTH_20CM = 20,
    STEM_LENGTH_30CM = 30
} stem_length_t;

typedef struct {
    float dry_pf;
    float wet_pf;
} calibration_profile_t;

typedef struct {
    moisture_state_t displayed;
    moisture_state_t pending;
    moisture_state_t candidate;
    uint8_t dry_streak;
    uint8_t low_battery;
    uint32_t wake_count;
    uint32_t last_refresh_wake;
    uint32_t last_maint_wake;
} app_state_t;

typedef struct {
    uint8_t should_refresh;
    moisture_state_t state_to_draw;
} app_action_t;

void app_state_init(app_state_t *state);
const calibration_profile_t *app_calibration_profile(stem_length_t length);
float app_capacitance_to_index(float capacitance_pf, stem_length_t length);
moisture_state_t app_classify(float moisture_index, moisture_state_t displayed);
app_action_t app_cycle(app_state_t *state, float moisture_index, uint8_t sensor_ok);

#endif
