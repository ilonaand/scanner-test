# Standalone application

This is an independent Next.js application with no database or sign-in dependency.

```powershell
pnpm install --frozen-lockfile
pnpm check
pnpm dev
```

For production use `pnpm build` then `pnpm start`. `pnpm env:init` restores local environment
defaults without adding database credentials. Application code belongs in `src/`; the manifest
records its identity, language and selected runtime services.

Это самостоятельное приложение Next.js без базы данных и входа в систему. Установите зависимости
командой `pnpm install --frozen-lockfile`, проверьте код (`pnpm check`) и запустите приложение
(`pnpm dev`). Для рабочего запуска используйте `pnpm build`, затем `pnpm start`.

Builder can export this saved source with **Build and Run → Desktop app → Build installer**. The Windows installer includes
the application and its runtime. Offline operation depends on whether your application uses online services.

## Сканер DBS-3208

Для подключения по USB используйте режим **USB-COM** (стр. 5 руководства сканера).
Для разделения штрихкодов выберите **Set Terminal CR** или **Set Terminal CR+LF** (стр. 41).
В Windows выберите COM-порт через «Режим оборудования» → «Список портов». В каталоге
заданы начальные параметры 9600 · 8N1; в служебном окне укажите параметры своего устройства.
Перед сменой порта отключите сканер кнопкой «Отключить». После сохранения привязки нажмите
«Подключить», если оболочка не открыла приложение заново. Веб-версия и учебный режим
используют эмулятор; в Builder можно отправить штрихкод через вкладку «Оборудование».

