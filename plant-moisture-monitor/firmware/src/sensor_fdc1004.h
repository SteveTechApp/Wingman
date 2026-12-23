#ifndef SENSOR_FDC1004_H
#define SENSOR_FDC1004_H

#include <stdbool.h>

/* Read the sensor electrode pair as a differential capacitance in pF.
 * The caller must enable the 3.3 V rail before calling this function.
 * Returns false on I2C error, timeout, bad device ID or out-of-range value. */
bool sensor_fdc1004_read_pf(float *capacitance_pf);

#endif
