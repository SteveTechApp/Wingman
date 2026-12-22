#include "board.h"
#include "app_config.h"

I2C_HandleTypeDef hi2c1;
SPI_HandleTypeDef hspi1;
ADC_HandleTypeDef hadc;

#define VREFINT_CAL_ADDR  ((uint16_t *)0x1FF80078UL)

void board_error_handler(void)
{
    board_boost_disable();
    __disable_irq();
    while (1) {
        __NOP();
    }
}

static void board_clock_restore(void)
{
    RCC_OscInitTypeDef osc = {0};
    RCC_ClkInitTypeDef clk = {0};

    osc.OscillatorType = RCC_OSCILLATORTYPE_MSI;
    osc.MSIState = RCC_MSI_ON;
    osc.MSIClockRange = RCC_MSIRANGE_6;   /* 4.194 MHz */
    osc.MSICalibrationValue = 0u;
    osc.PLL.PLLState = RCC_PLL_NONE;
    if (HAL_RCC_OscConfig(&osc) != HAL_OK) {
        board_error_handler();
    }

    clk.ClockType = RCC_CLOCKTYPE_SYSCLK | RCC_CLOCKTYPE_HCLK | RCC_CLOCKTYPE_PCLK1 | RCC_CLOCKTYPE_PCLK2;
    clk.SYSCLKSource = RCC_SYSCLKSOURCE_MSI;
    clk.AHBCLKDivider = RCC_SYSCLK_DIV1;
    clk.APB1CLKDivider = RCC_HCLK_DIV1;
    clk.APB2CLKDivider = RCC_HCLK_DIV1;
    if (HAL_RCC_ClockConfig(&clk, FLASH_LATENCY_0) != HAL_OK) {
        board_error_handler();
    }
}

void board_clock_init(void)
{
    RCC_OscInitTypeDef osc = {0};
    RCC_ClkInitTypeDef clk = {0};
    RCC_PeriphCLKInitTypeDef periph = {0};

    __HAL_RCC_PWR_CLK_ENABLE();
    __HAL_RCC_SYSCFG_CLK_ENABLE();
    HAL_PWR_EnableBkUpAccess();
    __HAL_PWR_VOLTAGESCALING_CONFIG(PWR_REGULATOR_VOLTAGE_SCALE3);

    /* MSI 4.194 MHz is the run clock. LSE 32.768 kHz drives the RTC. */
    osc.OscillatorType = RCC_OSCILLATORTYPE_MSI | RCC_OSCILLATORTYPE_LSE;
    osc.MSIState = RCC_MSI_ON;
    osc.MSIClockRange = RCC_MSIRANGE_6;
    osc.MSICalibrationValue = 0u;
    osc.LSEState = RCC_LSE_ON;
    osc.PLL.PLLState = RCC_PLL_NONE;
    if (HAL_RCC_OscConfig(&osc) != HAL_OK) {
        board_error_handler();
    }

    clk.ClockType = RCC_CLOCKTYPE_SYSCLK | RCC_CLOCKTYPE_HCLK | RCC_CLOCKTYPE_PCLK1 | RCC_CLOCKTYPE_PCLK2;
    clk.SYSCLKSource = RCC_SYSCLKSOURCE_MSI;
    clk.AHBCLKDivider = RCC_SYSCLK_DIV1;
    clk.APB1CLKDivider = RCC_HCLK_DIV1;
    clk.APB2CLKDivider = RCC_HCLK_DIV1;
    if (HAL_RCC_ClockConfig(&clk, FLASH_LATENCY_0) != HAL_OK) {
        board_error_handler();
    }

    periph.PeriphClockSelection = RCC_PERIPHCLK_RTC;
    periph.RTCClockSelection = RCC_RTCCLKSOURCE_LSE;
    if (HAL_RCCEx_PeriphCLKConfig(&periph) != HAL_OK) {
        board_error_handler();
    }
    __HAL_RCC_RTC_ENABLE();
}

void board_rtc_init(RTC_HandleTypeDef *hrtc)
{
    hrtc->Instance = RTC;
    hrtc->Init.HourFormat = RTC_HOURFORMAT_24;
    hrtc->Init.AsynchPrediv = 127u;
    hrtc->Init.SynchPrediv = 255u;
    hrtc->Init.OutPut = RTC_OUTPUT_DISABLE;
    hrtc->Init.OutPutPolarity = RTC_OUTPUT_POLARITY_HIGH;
    hrtc->Init.OutPutType = RTC_OUTPUT_TYPE_OPENDRAIN;
    if (HAL_RTC_Init(hrtc) != HAL_OK) {
        board_error_handler();
    }

    HAL_NVIC_SetPriority(RTC_IRQn, 0u, 0u);
    HAL_NVIC_ClearPendingIRQ(RTC_IRQn);
    HAL_NVIC_EnableIRQ(RTC_IRQn);

    if (HAL_RTCEx_SetWakeUpTimer_IT(hrtc, WAKE_INTERVAL_SECONDS - 1u, RTC_WAKEUPCLOCK_CK_SPRE_16BITS) != HAL_OK) {
        board_error_handler();
    }
}

static void board_gpio_init(void)
{
    GPIO_InitTypeDef gpio = {0};

    __HAL_RCC_GPIOA_CLK_ENABLE();
    __HAL_RCC_GPIOB_CLK_ENABLE();
    __HAL_RCC_GPIOC_CLK_ENABLE();

    /* E-paper control outputs, idle low. */
    HAL_GPIO_WritePin(GPIOA, EPD_CS_Pin | EPD_RST_Pin | EPD_DC_Pin, GPIO_PIN_RESET);
    gpio.Pin = EPD_CS_Pin | EPD_RST_Pin | EPD_DC_Pin;
    gpio.Mode = GPIO_MODE_OUTPUT_PP;
    gpio.Pull = GPIO_NOPULL;
    gpio.Speed = GPIO_SPEED_FREQ_LOW;
    HAL_GPIO_Init(GPIOA, &gpio);

    /* Boost enable, off. */
    HAL_GPIO_WritePin(BOOST_EN_GPIO_Port, BOOST_EN_Pin, GPIO_PIN_RESET);
    gpio.Pin = BOOST_EN_Pin;
    gpio.Mode = GPIO_MODE_OUTPUT_PP;
    gpio.Pull = GPIO_NOPULL;
    gpio.Speed = GPIO_SPEED_FREQ_LOW;
    HAL_GPIO_Init(BOOST_EN_GPIO_Port, &gpio);

    /* Panel busy input. */
    gpio.Pin = EPD_BUSY_Pin;
    gpio.Mode = GPIO_MODE_INPUT;
    gpio.Pull = GPIO_NOPULL;
    HAL_GPIO_Init(EPD_BUSY_GPIO_Port, &gpio);

    /* Unused analog pins: PA0 spare, PA6 service. */
    gpio.Pin = GPIO_PIN_0 | GPIO_PIN_6;
    gpio.Mode = GPIO_MODE_ANALOG;
    gpio.Pull = GPIO_NOPULL;
    HAL_GPIO_Init(GPIOA, &gpio);

    /* I2C1 on PA9/PA10, alternate function 1, open drain. */
    gpio.Pin = GPIO_PIN_9 | GPIO_PIN_10;
    gpio.Mode = GPIO_MODE_AF_OD;
    gpio.Pull = GPIO_NOPULL;
    gpio.Speed = GPIO_SPEED_FREQ_LOW;
    gpio.Alternate = GPIO_AF1_I2C1;
    HAL_GPIO_Init(GPIOA, &gpio);

    /* SPI1 on PA5/PA7, alternate function 0, push-pull. */
    gpio.Pin = GPIO_PIN_5 | GPIO_PIN_7;
    gpio.Mode = GPIO_MODE_AF_PP;
    gpio.Pull = GPIO_NOPULL;
    gpio.Speed = GPIO_SPEED_FREQ_HIGH;
    gpio.Alternate = GPIO_AF0_SPI1;
    HAL_GPIO_Init(GPIOA, &gpio);
}

static void board_i2c_init(void)
{
    __HAL_RCC_I2C1_CLK_ENABLE();
    hi2c1.Instance = I2C1;
    hi2c1.Init.Timing = 0x00421115u;   /* 100 kHz at 4.194 MHz PCLK. */
    hi2c1.Init.OwnAddress1 = 0u;
    hi2c1.Init.AddressingMode = I2C_ADDRESSINGMODE_7BIT;
    hi2c1.Init.DualAddressMode = I2C_DUALADDRESS_DISABLE;
    hi2c1.Init.OwnAddress2 = 0u;
    hi2c1.Init.OwnAddress2Masks = I2C_OA2_NOMASK;
    hi2c1.Init.GeneralCallMode = I2C_GENERALCALL_DISABLE;
    hi2c1.Init.NoStretchMode = I2C_NOSTRETCH_DISABLE;
    if (HAL_I2C_Init(&hi2c1) != HAL_OK) {
        board_error_handler();
    }
    (void)HAL_I2CEx_ConfigAnalogFilter(&hi2c1, I2C_ANALOGFILTER_ENABLE);
    (void)HAL_I2CEx_ConfigDigitalFilter(&hi2c1, 0u);
}

static void board_spi_init(void)
{
    __HAL_RCC_SPI1_CLK_ENABLE();
    hspi1.Instance = SPI1;
    hspi1.Init.Mode = SPI_MODE_MASTER;
    hspi1.Init.Direction = SPI_DIRECTION_2LINES;
    hspi1.Init.DataSize = SPI_DATASIZE_8BIT;
    hspi1.Init.CLKPolarity = SPI_POLARITY_LOW;
    hspi1.Init.CLKPhase = SPI_PHASE_1EDGE;
    hspi1.Init.NSS = SPI_NSS_SOFT;
    hspi1.Init.BaudRatePrescaler = SPI_BAUDRATEPRESCALER_2;
    hspi1.Init.FirstBit = SPI_FIRSTBIT_MSB;
    hspi1.Init.TIMode = SPI_TIMODE_DISABLE;
    hspi1.Init.CRCCalculation = SPI_CRCCALCULATION_DISABLE;
    hspi1.Init.CRCPolynomial = 7u;
    if (HAL_SPI_Init(&hspi1) != HAL_OK) {
        board_error_handler();
    }
}

static void board_wait_vrefint_ready(void)
{
    uint32_t start = HAL_GetTick();

    while ((PWR->CSR & PWR_CSR_VREFINTRDYF) == 0u) {
        if ((HAL_GetTick() - start) > 10u) {
            board_error_handler();
        }
    }
}

static void board_adc_init(void)
{
    ADC_ChannelConfTypeDef channel = {0};

    /* ULP turns VREFINT off in Stop. Wait for it to start after wake. */
    board_wait_vrefint_ready();
    if (HAL_ADCEx_EnableVREFINT() != HAL_OK) {
        board_error_handler();
    }

    __HAL_RCC_ADC1_CLK_ENABLE();
    hadc.Instance = ADC1;
    hadc.Init.ClockPrescaler = ADC_CLOCK_SYNC_PCLK_DIV2;
    hadc.Init.Resolution = ADC_RESOLUTION_12B;
    hadc.Init.DataAlign = ADC_DATAALIGN_RIGHT;
    hadc.Init.ScanConvMode = ADC_SCAN_DIRECTION_FORWARD;
    hadc.Init.EOCSelection = ADC_EOC_SINGLE_CONV;
    hadc.Init.LowPowerAutoWait = DISABLE;
    hadc.Init.LowPowerAutoPowerOff = DISABLE;
    hadc.Init.ContinuousConvMode = DISABLE;
    hadc.Init.DiscontinuousConvMode = DISABLE;
    hadc.Init.ExternalTrigConv = ADC_SOFTWARE_START;
    hadc.Init.ExternalTrigConvEdge = ADC_EXTERNALTRIGCONVEDGE_NONE;
    hadc.Init.DMAContinuousRequests = DISABLE;
    hadc.Init.Overrun = ADC_OVR_DATA_OVERWRITTEN;
    hadc.Init.LowPowerFrequencyMode = ENABLE;   /* ADC clock is below 2.8 MHz. */
    hadc.Init.SamplingTime = ADC_SAMPLETIME_160CYCLES_5;
    hadc.Init.OversamplingMode = DISABLE;
    if (HAL_ADC_Init(&hadc) != HAL_OK) {
        board_error_handler();
    }
    if (HAL_ADCEx_Calibration_Start(&hadc, ADC_SINGLE_ENDED) != HAL_OK) {
        board_error_handler();
    }

    channel.Channel = ADC_CHANNEL_VREFINT;
    channel.Rank = ADC_RANK_CHANNEL_NUMBER;
    if (HAL_ADC_ConfigChannel(&hadc, &channel) != HAL_OK) {
        board_error_handler();
    }
}

void board_peripherals_init(void)
{
    board_gpio_init();
    board_i2c_init();
    board_spi_init();
    board_adc_init();
}

void board_boost_enable(void)
{
    HAL_GPIO_WritePin(BOOST_EN_GPIO_Port, BOOST_EN_Pin, GPIO_PIN_SET);
    HAL_Delay(BOOST_STARTUP_MS);
}

void board_boost_disable(void)
{
    /* Drive panel control lines low before the 3.3 V rail falls. */
    HAL_GPIO_WritePin(GPIOA, EPD_CS_Pin | EPD_RST_Pin | EPD_DC_Pin, GPIO_PIN_RESET);
    HAL_GPIO_WritePin(BOOST_EN_GPIO_Port, BOOST_EN_Pin, GPIO_PIN_RESET);
    HAL_Delay(1u);
}

uint32_t board_battery_mv(void)
{
    uint32_t sum = 0u;
    uint32_t raw;
    uint32_t i;
    const uint16_t cal = *VREFINT_CAL_ADDR;

    for (i = 0u; i < 3u; i++) {
        if (HAL_ADC_Start(&hadc) != HAL_OK) {
            return 0u;
        }
        if (HAL_ADC_PollForConversion(&hadc, 10u) != HAL_OK) {
            (void)HAL_ADC_Stop(&hadc);
            return 0u;
        }
        sum += HAL_ADC_GetValue(&hadc);
        (void)HAL_ADC_Stop(&hadc);
    }

    raw = sum / 3u;
    if ((raw == 0u) || (cal == 0u) || (cal == 0xFFFFu)) {
        return 0u;
    }
    /* VREFINT is calibrated at 3.0 V. */
    return (3000u * (uint32_t)cal) / raw;
}

void board_prepare_stop(void)
{
    GPIO_InitTypeDef gpio = {0};

    (void)HAL_ADC_Stop(&hadc);
    CLEAR_BIT(ADC->CCR, ADC_CCR_VREFEN);
    HAL_ADCEx_DisableVREFINT();
    __HAL_ADC_DISABLE(&hadc);
    __HAL_RCC_ADC1_CLK_DISABLE();

    /* Release the I2C pins before the switched rail falls. */
    gpio.Pin = GPIO_PIN_9 | GPIO_PIN_10;
    gpio.Mode = GPIO_MODE_ANALOG;
    gpio.Pull = GPIO_NOPULL;
    gpio.Speed = GPIO_SPEED_FREQ_LOW;
    HAL_GPIO_Init(GPIOA, &gpio);
    __HAL_I2C_DISABLE(&hi2c1);
    __HAL_RCC_I2C1_CLK_DISABLE();

    /* Stop SPI and hold its pins low while the rail is still on. */
    __HAL_SPI_DISABLE(&hspi1);
    __HAL_RCC_SPI1_CLK_DISABLE();
    HAL_GPIO_WritePin(GPIOA, EPD_CS_Pin | EPD_RST_Pin | EPD_DC_Pin, GPIO_PIN_RESET);
    gpio.Pin = EPD_SCK_Pin | EPD_MOSI_Pin;
    gpio.Mode = GPIO_MODE_OUTPUT_PP;
    gpio.Pull = GPIO_NOPULL;
    gpio.Speed = GPIO_SPEED_FREQ_LOW;
    HAL_GPIO_Init(GPIOA, &gpio);
    HAL_GPIO_WritePin(GPIOA, EPD_SCK_Pin | EPD_MOSI_Pin, GPIO_PIN_RESET);

    board_boost_disable();

    /* High impedance on all switched-rail signal pins. SWD and LSE stay as set. */
    gpio.Pin = GPIO_PIN_0 | GPIO_PIN_1 | GPIO_PIN_2 | GPIO_PIN_3 | GPIO_PIN_4 |
               GPIO_PIN_5 | GPIO_PIN_6 | GPIO_PIN_7 | GPIO_PIN_9 | GPIO_PIN_10;
    gpio.Mode = GPIO_MODE_ANALOG;
    gpio.Pull = GPIO_NOPULL;
    gpio.Speed = GPIO_SPEED_FREQ_LOW;
    HAL_GPIO_Init(GPIOA, &gpio);
}

void board_enter_stop(void)
{
    HAL_PWREx_EnableUltraLowPower();
    HAL_PWREx_EnableFastWakeUp();
    __HAL_PWR_CLEAR_FLAG(PWR_FLAG_WU);

    HAL_SuspendTick();
    HAL_PWR_EnterSTOPMode(PWR_LOWPOWERREGULATOR_ON, PWR_STOPENTRY_WFI);
    HAL_ResumeTick();

    /* MSI must be restored before any peripheral is used after Stop. */
    board_clock_restore();
}
