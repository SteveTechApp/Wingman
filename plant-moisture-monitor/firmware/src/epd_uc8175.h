#ifndef EPD_UC8175_H
#define EPD_UC8175_H

#include <stdbool.h>
#include <stdint.h>

/* Full refresh of the 80 x 128 portrait panel.
 * bitmap is 1280 bytes, 1 bit per pixel, bit 1 = white, 0 = black.
 * The caller must enable the 3.3 V rail before calling this function.
 * The panel is left in deep sleep. Returns false on timeout or SPI error. */
bool epd_refresh(const uint8_t *bitmap);

#endif
