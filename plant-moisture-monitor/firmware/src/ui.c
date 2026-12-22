#include "ui.h"
#include "ui_bitmaps.h"

const uint8_t *ui_bitmap_for_state(moisture_state_t state)
{
    switch (state) {
    case MOISTURE_GOOD:
        return ui_bitmap_good;
    case MOISTURE_WET:
        return ui_bitmap_wet;
    case MOISTURE_DRY:
    default:
        return ui_bitmap_dry;
    }
}
