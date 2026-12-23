#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>

#include "bench.h"
#include "app_config.h"
#include "board.h"
#include "sensor_fdc1004.h"

#if BENCH_CALIBRATION

#define BENCH_UART_BIT_TICKS 437u   /* 4.194 MHz / 9600 baud = 436.9 */
#define BENCH_SERVICE_PIN    GPIO_PIN_6
#define BENCH_SERVICE_PORT   GPIOA

static void bench_uart_init(void)
{
    GPIO_InitTypeDef gpio = {0};

    __HAL_RCC_TIM2_CLK_ENABLE();
    TIM2->CR1 = 0u;
    TIM2->PSC = 0u;
    TIM2->ARR = 0xFFFFu;
    TIM2->CNT = 0u;
    TIM2->CR1 = TIM_CR1_CEN;

    HAL_GPIO_WritePin(BENCH_SERVICE_PORT, BENCH_SERVICE_PIN, GPIO_PIN_SET);
    gpio.Pin = BENCH_SERVICE_PIN;
    gpio.Mode = GPIO_MODE_OUTPUT_PP;
    gpio.Pull = GPIO_NOPULL;
    gpio.Speed = GPIO_SPEED_FREQ_HIGH;
    HAL_GPIO_Init(BENCH_SERVICE_PORT, &gpio);
    HAL_GPIO_WritePin(BENCH_SERVICE_PORT, BENCH_SERVICE_PIN, GPIO_PIN_SET);
}

static void bench_uart_wait_until(uint16_t target)
{
    while ((int16_t)((uint16_t)TIM2->CNT - target) < 0) {
    }
}

static void bench_uart_send_byte(uint8_t value)
{
    uint16_t target = (uint16_t)TIM2->CNT;
    uint8_t bit;

    HAL_GPIO_WritePin(BENCH_SERVICE_PORT, BENCH_SERVICE_PIN, GPIO_PIN_RESET);
    target = (uint16_t)(target + BENCH_UART_BIT_TICKS);
    bench_uart_wait_until(target);

    for (bit = 0u; bit < 8u; bit++) {
        if ((value & (uint8_t)(1u << bit)) != 0u) {
            HAL_GPIO_WritePin(BENCH_SERVICE_PORT, BENCH_SERVICE_PIN, GPIO_PIN_SET);
        } else {
            HAL_GPIO_WritePin(BENCH_SERVICE_PORT, BENCH_SERVICE_PIN, GPIO_PIN_RESET);
        }
        target = (uint16_t)(target + BENCH_UART_BIT_TICKS);
        bench_uart_wait_until(target);
    }

    HAL_GPIO_WritePin(BENCH_SERVICE_PORT, BENCH_SERVICE_PIN, GPIO_PIN_SET);
    target = (uint16_t)(target + BENCH_UART_BIT_TICKS);
    bench_uart_wait_until(target);
}

static void bench_uart_send_string(const char *text)
{
    while (*text != '\0') {
        bench_uart_send_byte((uint8_t)*text);
        text++;
    }
}

static int32_t bench_milli_pf(float capacitance_pf)
{
    if (capacitance_pf >= 0.0f) {
        return (int32_t)(capacitance_pf * 1000.0f + 0.5f);
    }
    return (int32_t)(capacitance_pf * 1000.0f - 0.5f);
}

static void bench_send_report(uint32_t vbat_mv, bool sensor_ok, float cap_pf)
{
    char line[80];
    int length;

    if (sensor_ok) {
        int32_t milli = bench_milli_pf(cap_pf);
        uint32_t magnitude;
        const char *sign = "";

        if (milli < 0) {
            sign = "-";
            magnitude = (uint32_t)(-milli);
        } else {
            magnitude = (uint32_t)milli;
        }

        length = snprintf(line, sizeof(line), "VBAT_MV=%lu CAP_PF=%s%lu.%03lu STEM_CM=%u\r\n",
                          (unsigned long)vbat_mv, sign,
                          (unsigned long)(magnitude / 1000u),
                          (unsigned long)(magnitude % 1000u),
                          (unsigned)STEM_LENGTH_CM);
    } else {
        length = snprintf(line, sizeof(line), "VBAT_MV=%lu CAP_PF=ERR STEM_CM=%u\r\n",
                          (unsigned long)vbat_mv, (unsigned)STEM_LENGTH_CM);
    }

    if (length > 0) {
        bench_uart_send_string(line);
    }
}

void bench_run(void)
{
    uint32_t vbat_mv;
    float cap_pf = 0.0f;
    bool sensor_ok;

    board_peripherals_init();
    bench_uart_init();
    bench_uart_send_string("SPRIG BENCH CAL 9600 8N1\r\n");

    for (;;) {
        vbat_mv = board_battery_mv();
        board_boost_enable();
        sensor_ok = sensor_fdc1004_read_pf(&cap_pf);
        board_boost_disable();
        bench_send_report(vbat_mv, sensor_ok, cap_pf);
        HAL_Delay(BENCH_REPORT_INTERVAL_MS);
    }
}

#endif
