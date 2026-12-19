import { createRequire } from 'node:module'
import fs from 'node:fs/promises'
const { chromium, expect } = createRequire(new URL('../frontend/package.json', import.meta.url))(
  '@playwright/test',
)
process.loadEnvFile('backend/.env')
await fs.mkdir('.local', { recursive: true })
if (
  process.env.APP_ORIGIN !== 'http://127.0.0.1:3000' ||
  process.env.MAIL_MODE !== 'local' ||
  process.env.STORAGE !== 'local' ||
  (process.env.AI_PROVIDER || 'off') !== 'off' ||
  process.env.BEDROCK_MODEL
)
  throw Error('Local demo only')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (error) => console.error(error.name))
  await page.goto(process.env.APP_ORIGIN)
  await page.locator('[name=email]').fill(process.env.ADMIN_EMAIL)
  await page.locator('[name=password]').fill(process.env.ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByText('Aarav Mehta', { exact: true }).waitFor()
  await expect(page.locator('.live')).toHaveText('Live', { timeout: 15000 })
  const applicants = page.locator('.applicants')
  const aarav = applicants.locator('tbody tr').filter({ hasText: 'Aarav Mehta' })
  await expect(applicants.locator('thead button')).toHaveText([
    'Candidate',
    'Applied position',
    'Education',
    'Pass-out year',
    'Skills',
    'Experience',
    'Received',
    'Status',
  ])
  await expect(aarav.locator('[data-column="passoutYear"]')).toHaveText(/^(?:\d{4}|—)$/)
  const stages = ['New', 'Reviewing', 'Shortlisted', 'Interview', 'Hired', 'Rejected']
  const stage = aarav.getByRole('combobox', { name: 'Status for Aarav Mehta' })
  await expect(stage.locator('option')).toHaveText(stages)
  await expect(page.getByLabel('Status', { exact: true }).locator('option')).toHaveText([
    'All statuses',
    ...stages,
  ])
  await expect(aarav.locator('.chip:visible')).toHaveText(['React', 'TypeScript', /^\+\d+$/])
  await expect(aarav).toHaveCSS('height', '68px')
  await page.screenshot({ path: '.local/dashboard.png', fullPage: true })
  const position = page.getByLabel('Position', { exact: true })
  await position.selectOption({ label: 'Frontend Developer' })
  await expect(applicants.locator('tbody tr', { hasNotText: 'Frontend Developer' })).toHaveCount(0)
  await expect(aarav).toBeVisible()
  await expect(aarav).toHaveCSS('height', '68px')
  await expect(page.getByText('Edit skills', { exact: true })).toHaveCount(0)
  await position.selectOption('')
  await expect(applicants.getByText('Priya Sharma', { exact: true })).toBeVisible()
  await page.getByText('Aarav Mehta', { exact: true }).click()
  const drawer = page.getByRole('dialog')
  for (const skill of ['React', 'TypeScript']) {
    await expect(drawer.getByText(skill, { exact: true })).toBeVisible()
  }
  await drawer.getByRole('button', { name: 'View resume' }).click()
  await expect(drawer.getByLabel(/Resume preview for/)).toContainText('Education')
  await drawer.getByRole('button', { name: 'Hide resume' }).click()
  await expect(drawer.getByLabel(/Resume preview for/)).toHaveCount(0)
  // Follow-ups appear first. Check the original seeded message.
  await drawer.getByRole('button', { name: 'View email' }).last().click()
  await expect(drawer.getByLabel('Original email', { exact: true })).toContainText('Please find')
  await drawer.getByRole('tab', { name: 'Activity' }).click()
  await expect(drawer.getByRole('heading', { name: 'Processing & edit history' })).toBeVisible()
  await drawer.getByRole('tab', { name: 'Overview' }).click()
  await drawer.getByRole('button', { name: 'Edit', exact: true }).click()
  await drawer.getByRole('button', { name: 'Cancel' }).click()
  await page.screenshot({ path: '.local/profile.png' })
  await page.keyboard.press('Escape')
  await page.getByLabel('Search', { exact: true }).fill('priya')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.getByLabel('Search', { exact: true }).fill('')
  await page.getByRole('button', { name: /Processed emails/ }).click()
  await page.locator('.jobs').waitFor()
  await page.locator('nav').getByText('Applications', { exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('tbody .person').first().waitFor()
  await expect(aarav.locator('td').nth(2)).toBeHidden()
  await expect(aarav.locator('td').nth(3)).toBeHidden()
  await expect(stage).toBeVisible()
  await expect(aarav.locator('[data-column="skills"]')).toBeHidden()
  await page.screenshot({ path: '.local/mobile.png' })
  await aarav.locator('.person').click()
  await expect(drawer.getByRole('tab', { selected: true })).toHaveText('Overview')
  await drawer.getByRole('tab', { name: /Emails & resumes/ }).click()
  await expect(drawer.getByRole('link', { name: 'Download attachment' }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  if (process.argv.includes('--delivery')) {
    const uid = Math.max(...(await fs.readdir('backend/.local/inbox')).map((x) => parseInt(x) || 0)) + 1
    const data = (await fs.readFile('backend/samples/3.eml', 'utf8'))
      .replaceAll('Kabir Rao', 'Kavya Anand')
      .replaceAll('kabir.rao@', 'kavya.anand@')
      .replace('Application for Data Analyst', 'Application for Data Analyst ' + uid)
    await fs.writeFile('backend/.local/inbox/' + uid + '.eml', data, { flag: 'wx' })
    await expect(page.locator('tbody tr').first()).toContainText('Data Analyst ' + uid, {
      timeout: 20000,
    })
    console.log('Live delivery appeared')
  }
  console.log('Browser checks passed')
} finally {
  await browser.close()
}
