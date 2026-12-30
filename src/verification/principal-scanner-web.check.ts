import { join } from 'node:path';
import type { Page } from 'playwright-core';

type Assertion = {
  title: string;
  status: 'passed' | 'failed';
  category: 'application' | 'driver';
  path?: string;
  request?: string;
  httpStatus?: number;
  detail?: string;
};

export async function verify({ origin, page, evidenceDirectory }: { origin: string; page: Page; evidenceDirectory: string }) {
  const assertions: Assertion[] = [];
  const visitedPaths: string[] = [];
  const artifacts: string[] = [];
  const timeout = 5000;
  const status = page.getByRole('status');
  const connect = page.getByRole('button', { name: 'Подключить', exact: true });
  const disconnect = page.getByRole('button', { name: 'Отключить', exact: true });
  const connected = status.filter({ hasText: 'Подключено: эмулятор' });
  let step = 'Автоматическое подключение в браузере';

  async function simulate(action: 'inject' | 'behavior', request: string, data: Record<string, unknown>) {
    const path = `/api/hardware/${action}`;
    const responseStatus = await page.evaluate(async ({ path, request, data }) => {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-naytron-verification-request': request },
        body: JSON.stringify({ device: 'scanner', ...data }),
        signal: AbortSignal.timeout(4500),
      });
      return response.status;
    }, { path, request, data });
    if (responseStatus !== 200) {
      assertions.push({ title: 'Подготовка эмулятора', status: 'failed', category: 'driver', path, request, httpStatus: responseStatus });
      return false;
    }
    return true;
  }

  async function exactCode(value: string) {
    await page.waitForFunction((text) => document.querySelector('output')?.textContent === text, value, { timeout });
  }

  const report = () => ({ authentication: 'not-required' as const, visitedPaths, assertions, artifacts });
  const pass = () => assertions.push({ title: step, status: 'passed', category: 'application' });

  try {
    await page.goto(new URL('/', origin).href, { waitUntil: 'domcontentloaded', timeout: 12000 });
    visitedPaths.push('/');
    await connected.waitFor({ timeout });
    await exactCode('Отсканируйте штрихкод');
    pass();

    step = 'Ошибка открытия и восстановление без вывода кода, полученного при отключении';
    await disconnect.click({ timeout });
    await status.filter({ hasText: 'Отключено — порт свободен' }).waitFor({ timeout });
    if (!await simulate('behavior', 'scanner-open-reject', { command: 'open', reply: { outcome: 'reject' } })) return report();
    await connect.click({ timeout });
    await status.filter({ hasText: 'Не удалось подключиться: порт занят или не существует' }).waitFor({ timeout });
    if (!await simulate('inject', 'scanner-while-off', { event: 'barcode', value: 'OFF-000' })) return report();
    await exactCode('Отсканируйте штрихкод');
    if (!await simulate('behavior', 'scanner-open-restore', { command: 'open', reply: { outcome: 'reply' } })) return report();
    await connect.click({ timeout });
    await connected.waitFor({ timeout });
    await exactCode('Отсканируйте штрихкод');
    pass();

    step = 'Код 4600123456789 и длинный код целиком на экране шириной 360 пикселей';
    await page.setViewportSize({ width: 360, height: 740 });
    if (!await simulate('inject', 'scanner-ean', { event: 'barcode', value: '4600123456789' })) return report();
    await exactCode('4600123456789');
    const longCode = ' 000ABcd-2026-0000000000000000000000000-XyЯ · 12345678901234567890123456789  ';
    if (!await simulate('inject', 'scanner-long', { event: 'barcode', value: longCode })) return report();
    await exactCode(longCode);
    const fit = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      Array.from(document.querySelectorAll('.display, .connection-state, .actions button')).every((element) => {
        const bounds = element.getBoundingClientRect();
        return bounds.top >= 0 && bounds.left >= 0 && bounds.bottom <= innerHeight && bounds.right <= innerWidth;
      }));
    if (!fit) throw new Error('Поле, состояние и кнопки вышли за границы экрана.');
    pass();
    await page.screenshot({ path: join(evidenceDirectory, 'scanner-360px.png'), timeout });
    artifacts.push('scanner-360px.png');
  } catch (error) {
    assertions.push({ title: step, status: 'failed', category: 'application', detail: String(error) });
    await page.screenshot({ path: join(evidenceDirectory, 'scanner-web-failure.png'), timeout }).then(
      () => artifacts.push('scanner-web-failure.png'), () => undefined,
    );
  }
  return report();
}
