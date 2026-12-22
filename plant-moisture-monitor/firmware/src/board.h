#ifndef BOARD_H
#define BOARD_H

#include <stdint.h>
#include "stm32l0xx_hal.h"

/* E-paper control pins (see hardware/PINOUT.md). */
#define EPD_BUSY_Pin        GPIO_PIN_1
#define EPD_BUSY_GPIO_Port  GPIOA
#define EPD_RST_Pin         GPIO_PIN_2
#define EPD_RST_GPIO_Port   GPIOA
#define EPD_DC_Pin          GPIO_PIN_3
#define EPD_DC_GPIO_Port    GPIOA
#define EPD_CS_Pin          GPIO_PIN_4
#define EPD_CS_GPIO_Port    GPIOA
#define EPD_SCK_Pin         GPIO_PIN_5
#define EPD_SCK_GPIO_Port   GPIOA
#define EPD_MOSI_Pin        GPIO_PIN_7
#define EPD_MOSI_GPIO_Port  GPIOA

/* TPS610994 boost enable. */
#define BOOST_EN_Pin        GPIO_PIN_1
#define BOOST_EN_GPIO_Port  GPIOB

extern I2C_HandleTypeDef hi2c1;
extern SPI_HandleTypeDef hspi1;
extern ADC_HandleTypeDef hadc;

void board_clock_init(void);
void board_rtc_init(RTC_HandleTypeDef *hrtc);
void board_peripherals_init(void);
void board_boost_enable(void);
void board_boost_disable(void);
uint32_t board_battery_mv(void);
void board_prepare_stop(void);
void board_enter_stop(void);
void board_error_handler(void);

#endif
