# سام نيوز | SAM NEWS

React / Express / tRPC / Drizzle starter, adapted from the Sandbox web-db-user template.

- `pnpm dev`: development server; honors `PORT` (default 3000).
- `pnpm build` / `pnpm start`: build and serve `dist/index.js` and `dist/public/`.
- `pnpm db:migrate`: apply checked-in migrations. `pnpm db:push`: generate and apply new schema changes.
- `pnpm check` / `pnpm test`: types and application tests.

Start with the Webdev skill's default-template guide. Platform login, storage, payments and service contracts live in its shared references; read the relevant capability before extending its helper.

`server/_core/publicConfig.ts` exposes only named public runtime values. Private keys stay server-side. The platform serves managed `/manus-storage/` assets; the application does not register a second proxy.

Platform configuration is readable and editable through `webdev.config`. Default settings are initial values, not enforced constraints. The agent may modify the files, commands and configuration or follow the flexible guide for another stack.


## SAM NEWS Patch 03

The editorial form is Arabic-first. Arabic summary is optional; the server generates a short Arabic fallback for the existing non-null database columns and mirrors Arabic text into legacy English columns for backward compatibility. Image upload requires valid Manus storage credentials (`MANUS_API_URL`, `MANUS_API_KEY`). RSS feeds remain disabled until official publisher URLs and usage permissions are verified. See `FIXES_AND_DEPLOYMENT.md` before deployment.
