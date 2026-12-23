#include "epd_uc8175.h"
#include "board.h"
#include "app_config.h"

#define EPD_WIDTH_BYTES   (80u / 8u)
#define EPD_HEIGHT        128u
#define EPD_FRAME_BYTES   (EPD_WIDTH_BYTES * EPD_HEIGHT)

#define EPD_CMD_PANEL_SETTING       0x00u
#define EPD_CMD_POWER_SETTING       0x01u
#define EPD_CMD_POWER_OFF           0x02u
#define EPD_CMD_POWER_ON            0x04u
#define EPD_CMD_BOOSTER_SOFT_START  0x06u
#define EPD_CMD_DEEP_SLEEP          0x07u
#define EPD_CMD_DISPLAY_REFRESH     0x12u
#define EPD_CMD_DATA_START          0x10u
#define EPD_CMD_DATA_START2         0x13u
#define EPD_CMD_VCOM_DC             0x2Au
#define EPD_CMD_PLL_CONTROL         0x30u
#define EPD_CMD_VCOM_INTERVAL       0x50u
#define EPD_CMD_TCON_SETTING        0x60u
#define EPD_CMD_RESOLUTION          0x61u
#define EPD_CMD_VCM_DC_SETTING      0x82u
#define EPD_CMD_POWER_OPTIMIZATION  0xE3u
#define EPD_CMD_VENDOR_D2           0xD2u

static bool epd_wait_ready(uint32_t timeout_ms)
{
    uint32_t start = HAL_GetTick();
    while (HAL_GPIO_ReadPin(EPD_BUSY_GPIO_Port, EPD_BUSY_Pin) == GPIO_PIN_RESET) {
        if ((HAL_GetTick() - start) > timeout_ms) {
            return false;
        }
    }
    return true;
}

static bool epd_cmd(uint8_t command)
{
    HAL_StatusTypeDef status;
    HAL_GPIO_WritePin(EPD_CS_GPIO_Port, EPD_CS_Pin, GPIO_PIN_RESET);
    HAL_GPIO_WritePin(EPD_DC_GPIO_Port, EPD_DC_Pin, GPIO_PIN_RESET);
    status = HAL_SPI_Transmit(&hspi1, &command, 1u, 10u);
    HAL_GPIO_WritePin(EPD_CS_GPIO_Port, EPD_CS_Pin, GPIO_PIN_SET);
    return status == HAL_OK;
}

static bool epd_data(uint8_t data)
{
    HAL_StatusTypeDef status;
    HAL_GPIO_WritePin(EPD_CS_GPIO_Port, EPD_CS_Pin, GPIO_PIN_RESET);
    HAL_GPIO_WritePin(EPD_DC_GPIO_Port, EPD_DC_Pin, GPIO_PIN_SET);
    status = HAL_SPI_Transmit(&hspi1, &data, 1u, 10u);
    HAL_GPIO_WritePin(EPD_CS_GPIO_Port, EPD_CS_Pin, GPIO_PIN_SET);
    return status == HAL_OK;
}

static bool epd_data_block(const uint8_t *data, uint16_t length)
{
    HAL_StatusTypeDef status;
    HAL_GPIO_WritePin(EPD_CS_GPIO_Port, EPD_CS_Pin, GPIO_PIN_RESET);
    HAL_GPIO_WritePin(EPD_DC_GPIO_Port, EPD_DC_Pin, GPIO_PIN_SET);
    status = HAL_SPI_Transmit(&hspi1, (uint8_t *)data, length, 1000u);
    HAL_GPIO_WritePin(EPD_CS_GPIO_Port, EPD_CS_Pin, GPIO_PIN_SET);
    return status == HAL_OK;
}

static bool epd_cmd_with_data(uint8_t command, const uint8_t *data, uint16_t length)
{
    if (!epd_cmd(command)) {
        return false;
    }
    return epd_data_block(data, length);
}

static bool epd_reset(void)
{
    HAL_GPIO_WritePin(EPD_RST_GPIO_Port, EPD_RST_Pin, GPIO_PIN_RESET);
    HAL_Delay(10u);
    HAL_GPIO_WritePin(EPD_RST_GPIO_Port, EPD_RST_Pin, GPIO_PIN_SET);
    HAL_Delay(10u);
    return epd_wait_ready(EPD_RESET_TIMEOUT_MS);
}

static void epd_shutdown(void)
{
    if (epd_cmd(EPD_CMD_POWER_OFF)) {
        (void)epd_wait_ready(EPD_POWER_TIMEOUT_MS);
    }
    if (epd_cmd(EPD_CMD_DEEP_SLEEP)) {
        (void)epd_data(0xA5u);
    }
    HAL_Delay(100u);
}

bool epd_refresh(const uint8_t *bitmap)
{
    static const uint8_t power_setting[] = {0x03u, 0x00u, 0x2Bu, 0x2Bu};
    static const uint8_t boost[] = {0x3Fu};
    static const uint8_t vcom_dc[] = {0x00u, 0x00u};
    static const uint8_t pll[] = {0x13u};
    static const uint8_t vcom_interval[] = {0x57u};
    static const uint8_t tcon[] = {0x22u};
    static const uint8_t resolution[] = {0x50u, 0x80u};
    static const uint8_t vcm_dc[] = {0x12u};
    static const uint8_t power_opt[] = {0x33u};
    static const uint8_t vendor_d2[] = {0x3Fu};
    static const uint8_t panel_setting[] = {0x4Fu};
    bool ok = true;

    if (bitmap == 0) {
        return false;
    }

    HAL_GPIO_WritePin(EPD_CS_GPIO_Port, EPD_CS_Pin, GPIO_PIN_SET);
    HAL_GPIO_WritePin(EPD_DC_GPIO_Port, EPD_DC_Pin, GPIO_PIN_RESET);
    if (!epd_reset()) {
        return false;
    }

    ok = ok && epd_cmd_with_data(EPD_CMD_VENDOR_D2, vendor_d2, sizeof(vendor_d2));
    ok = ok && epd_cmd_with_data(EPD_CMD_PANEL_SETTING, panel_setting, sizeof(panel_setting));
    ok = ok && epd_cmd_with_data(EPD_CMD_POWER_SETTING, power_setting, sizeof(power_setting));
    ok = ok && epd_cmd_with_data(EPD_CMD_BOOSTER_SOFT_START, boost, sizeof(boost));
    ok = ok && epd_cmd_with_data(EPD_CMD_VCOM_DC, vcom_dc, sizeof(vcom_dc));
    ok = ok && epd_cmd_with_data(EPD_CMD_PLL_CONTROL, pll, sizeof(pll));
    ok = ok && epd_cmd_with_data(EPD_CMD_VCOM_INTERVAL, vcom_interval, sizeof(vcom_interval));
    ok = ok && epd_cmd_with_data(EPD_CMD_TCON_SETTING, tcon, sizeof(tcon));
    ok = ok && epd_cmd_with_data(EPD_CMD_RESOLUTION, resolution, sizeof(resolution));
    ok = ok && epd_cmd_with_data(EPD_CMD_VCM_DC_SETTING, vcm_dc, sizeof(vcm_dc));
    ok = ok && epd_cmd_with_data(EPD_CMD_POWER_OPTIMIZATION, power_opt, sizeof(power_opt));
    if (!ok) {
        return false;
    }

    /* Full refresh: both RAM banks receive the same frame. */
    if (!epd_cmd(EPD_CMD_DATA_START) || !epd_data_block(bitmap, EPD_FRAME_BYTES)) {
        return false;
    }
    if (!epd_cmd(EPD_CMD_DATA_START2) || !epd_data_block(bitmap, EPD_FRAME_BYTES)) {
        return false;
    }

    if (!epd_cmd(EPD_CMD_POWER_ON) || !epd_wait_ready(EPD_POWER_TIMEOUT_MS)) {
        epd_shutdown();
        return false;
    }
    if (!epd_cmd(EPD_CMD_DISPLAY_REFRESH) || !epd_wait_ready(EPD_REFRESH_TIMEOUT_MS)) {
        epd_shutdown();
        return false;
    }
    epd_shutdown();
    return true;
}
