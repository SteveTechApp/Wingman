#include "sensor_fdc1004.h"
#include "board.h"
#include "app_config.h"

#define FDC_REG_MEAS1_MSB   0x00u
#define FDC_REG_MEAS1_LSB   0x01u
#define FDC_REG_CONF_MEAS1  0x08u
#define FDC_REG_FDC_CONF    0x0Cu
#define FDC_REG_MANUF_ID    0xFEu
#define FDC_REG_DEVICE_ID   0xFFu

#define FDC_CONF_RESET      0x8000u
#define FDC_CONF_RATE_100   0x0400u   /* RATE = 01, 100 S/s */
#define FDC_CONF_TRIG_MEAS1 0x0080u   /* MEAS_1 trigger */
#define FDC_CONF_DONE_1     0x0008u
#define FDC_MEAS1_DIFF      0x0400u   /* CIN1 - CIN2, CHA = CIN1, CHB = CIN2 */

#define FDC_ADDR            ((uint16_t)(FDC_I2C_ADDR_7BIT << 1))
#define FDC_TIMEOUT_MS      20u

static bool fdc_write(uint8_t reg, uint16_t value)
{
    uint8_t data[2];
    data[0] = (uint8_t)(value >> 8);
    data[1] = (uint8_t)(value & 0xFFu);
    return HAL_I2C_Mem_Write(&hi2c1, FDC_ADDR, reg, I2C_MEMADD_SIZE_8BIT, data, 2u, FDC_TIMEOUT_MS) == HAL_OK;
}

static bool fdc_read(uint8_t reg, uint16_t *value)
{
    uint8_t data[2] = {0u, 0u};
    if (HAL_I2C_Mem_Read(&hi2c1, FDC_ADDR, reg, I2C_MEMADD_SIZE_8BIT, data, 2u, FDC_TIMEOUT_MS) != HAL_OK) {
        return false;
    }
    *value = (uint16_t)(((uint16_t)data[0] << 8) | data[1]);
    return true;
}

static bool fdc_measure_once(float *capacitance_pf)
{
    uint16_t conf = 0u;
    uint16_t msb = 0u;
    uint16_t lsb = 0u;
    uint32_t start;
    int32_t raw;
    float value;

    if (!fdc_write(FDC_REG_FDC_CONF, (uint16_t)(FDC_CONF_RATE_100 | FDC_CONF_TRIG_MEAS1))) {
        return false;
    }

    start = HAL_GetTick();
    for (;;) {
        if (!fdc_read(FDC_REG_FDC_CONF, &conf)) {
            return false;
        }
        if ((conf & FDC_CONF_DONE_1) != 0u) {
            break;
        }
        if ((HAL_GetTick() - start) > 100u) {
            return false;
        }
    }

    if (!fdc_read(FDC_REG_MEAS1_MSB, &msb) || !fdc_read(FDC_REG_MEAS1_LSB, &lsb)) {
        return false;
    }

    /* 24-bit two's complement, left aligned in the two registers. */
    raw = (int32_t)(((uint32_t)msb << 8) | ((uint32_t)lsb >> 8));
    if ((raw & 0x800000) != 0) {
        raw |= (int32_t)0xFF000000u;
    }

    value = (float)raw / 524288.0f;   /* 2^19 counts per pF */
    if ((value < -14.5f) || (value > 14.5f)) {
        return false;
    }
    *capacitance_pf = value;
    return true;
}

bool sensor_fdc1004_read_pf(float *capacitance_pf)
{
    uint16_t id = 0u;
    float samples[SENSOR_SAMPLE_COUNT];
    float temp;
    uint32_t i;

    if (capacitance_pf == 0) {
        return false;
    }

    if (!fdc_read(FDC_REG_MANUF_ID, &id) || (id != 0x5449u)) {
        return false;
    }
    if (!fdc_read(FDC_REG_DEVICE_ID, &id) || (id != 0x1004u)) {
        return false;
    }

    if (!fdc_write(FDC_REG_FDC_CONF, FDC_CONF_RESET)) {
        return false;
    }
    HAL_Delay(5u);

    if (!fdc_write(FDC_REG_CONF_MEAS1, FDC_MEAS1_DIFF)) {
        return false;
    }

    for (i = 0u; i < SENSOR_SAMPLE_COUNT; i++) {
        if (!fdc_measure_once(&samples[i])) {
            return false;
        }
    }

    /* Median of three. */
    if (samples[0] > samples[1]) {
        temp = samples[0]; samples[0] = samples[1]; samples[1] = temp;
    }
    if (samples[1] > samples[2]) {
        temp = samples[1]; samples[1] = samples[2]; samples[2] = temp;
    }
    if (samples[0] > samples[1]) {
        temp = samples[0]; samples[0] = samples[1]; samples[1] = temp;
    }

    *capacitance_pf = samples[1];
    return true;
}
