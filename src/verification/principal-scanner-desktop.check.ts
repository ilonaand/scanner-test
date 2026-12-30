import { join } from 'node:path';
import type { Page } from 'playwright-core';

type Assertion = { title: string; status: 'passed' | 'failed' | 'unavailable'; category: 'application' | 'driver' | 'environment'; detail?: string };

export function desktopCommand({ deviceId, commandId }: { deviceId: string; commandId: string; value: unknown }) {
  if (deviceId !== 'scanner' || commandId !== 'open') {
    throw new Error(`Неожиданная команда транспорта: ${deviceId}/${commandId}`);
  }
  return null;
}

export async function verify({ origin, page, evidenceDirectory, desktop }: {
  origin: string;
  page: Page;
  evidenceDirectory: string;
  desktop?: { receive(deviceId: string, bytes: number[]): Promise<unknown> };
}) {
  const assertions: Assertion[] = [];
  const artifacts: string[] = [];
  const visitedPaths: string[] = [];
  const timeout = 5000;
  const code = page.locator('output');
  const connect = page.getByRole('button', { name: 'Подключить', exact: true });
  const disconnect = page.getByRole('button', { name: 'Отключить', exact: true });
  const connected = page.getByRole('status').filter({ hasText: /^Подключено: порт \S.* · \d+ · \d[NOEMS][\d.]+$/ });
  let step = 'Открытие приложения без входа';

  async function exactCode(value: string) {
    await page.waitForFunction((text) => document.querySelector('output')?.textContent === text, value, { timeout });
  }

  function pass() {
    assertions.push({ title: step, status: 'passed', category: 'application' });
  }

  function send(value: string) {
    return desktop!.receive('scanner', [...Buffer.from(value, 'utf8')]);
  }

  try {
    if (!desktop) {
      assertions.push({ title: 'Запуск с программным последовательным транспортом', status: 'unavailable', category: 'environment' });
      return { authentication: 'not-required', visitedPaths, assertions, artifacts };
    }
    await page.goto(new URL('/', origin).href, { waitUntil: 'domcontentloaded', timeout: 12000 });
    visitedPaths.push('/');
    step = 'Автоматическое подключение в настольном режиме и подсказка';
    await connected.waitFor({ timeout });
    await disconnect.waitFor({ timeout });
    await exactCode('Отсканируйте штрихкод');
    await page.getByRole('link', { name: 'Режим оборудования' }).waitFor({ timeout });
    const fit = await page.evaluate(() => Array.from(document.querySelectorAll('.display, .connection-state, .actions button')).every((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.top >= 0 && bounds.left >= 0 && bounds.bottom <= innerHeight && bounds.right <= innerWidth;
    }));
    if (!fit) throw new Error('Поле, состояние и кнопки должны быть видны без прокрутки.');
    pass();

    step = 'В интерфейсе и метаданных экрана нет названия модели сканера';
    const modelInPage = await page.evaluate(() => {
      const description = document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
      return /DBS-3208/i.test([document.body.innerText, document.title, description].join('\n'));
    });
    if (modelInPage || await page.locator('.scanner-model').count() > 0) {
      throw new Error('Обнаружено название модели или бейдж.');
    }
    pass();

    step = 'Приём 4600123456789 из нескольких частей и замена следующим кодом';
    await send('4600123');
    await exactCode('Отсканируйте штрихкод');
    await send('456789\r');
    await exactCode('4600123456789');
    await send('\nA01\r 00Бx  \r\n');
    await exactCode(' 00Бx  ');
    pass();
    await page.screenshot({ path: join(evidenceDirectory, 'scanner-desktop.png'), timeout });
    artifacts.push('scanner-desktop.png');

    step = 'Отключение, игнорирование ввода и повторное подключение с чистым буфером';
    await send('неполный');
    await disconnect.click({ timeout });
    await page.getByText('Отключено — порт свободен', { exact: true }).waitFor({ timeout });
    try {
      await send('не должен появиться\r');
    } catch {
      // Адаптер стенда может отказаться передавать байты в закрытый вход.
    }
    if (await code.textContent({ timeout }) !== ' 00Бx  ') throw new Error('Код изменился при закрытом входе.');
    await connect.click({ timeout });
    await connected.waitFor({ timeout });
    await exactCode(' 00Бx  ');
    await send('000A\r');
    await exactCode('000A');
    pass();
  } catch (error) {
    assertions.push({ title: step, status: 'failed', category: 'application', detail: String(error) });
    await page.screenshot({ path: join(evidenceDirectory, 'scanner-desktop-failure.png'), timeout }).then(
      () => artifacts.push('scanner-desktop-failure.png'), () => undefined,
    );
  }
  return { authentication: 'not-required', visitedPaths, assertions, artifacts };
}
