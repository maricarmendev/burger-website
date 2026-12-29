import { test, expect, Page } from '@playwright/test'

test.describe('Frontend', () => {
  let page: Page

  test.beforeAll(async ({ browser }, testInfo) => {
    const context = await browser.newContext()
    page = await context.newPage()
  })

  test('can go on homepage', async ({ page }) => {
    await page.goto('http://localhost:3000')

    await expect(page).toHaveTitle('Burguesía')

    await expect(page.getByRole('heading', { level: 1, name: 'Burguesía' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Reservar mesa' }).first()).toHaveAttribute(
      'href',
      '/#reservar',
    )
  })

  test('advances one phrase per scroll gesture', async ({ page }) => {
    await page.goto('http://localhost:3000')
    await expect(page.locator('#inicio canvas')).toBeVisible()

    await page.mouse.move(600, 400)
    await page.mouse.wheel(0, 100)
    await expect(page.getByRole('button', { name: 'Frase 2 de 7' })).toHaveAttribute(
      'aria-current',
      'step',
    )
    await expect(page.getByText('Porque el lujo también se come con las manos')).toHaveCSS(
      'opacity',
      '1',
    )

    await page.getByRole('button', { name: 'Frase 7 de 7' }).click()
    await expect(page.locator('div:not([inert]) > p')).toHaveText('Porque te mereces una cena así')
  })
})
