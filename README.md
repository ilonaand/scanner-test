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
