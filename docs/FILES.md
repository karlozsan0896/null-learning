# Файлы версии 0.3

Проект остаётся в outputs/null-learning. GitHub-репозитории и публикация не создавались. Локальной .git на начало этапа не было; автоматический git init не выполнялся. Архив исходников этапа 3 — outputs/null-learning-stage3.zip.

## Добавлено

```text
src/sync/types.ts
src/sync/codec.ts
src/sync/merge.ts
src/sync/github.ts
src/sync/service.ts
src/sync/useSync.ts
src/components/SyncPanel.tsx
src/components/DatabaseVersions.tsx
tests/helpers/fake-github.ts
tests/sync.test.ts
tests/browser/sync.spec.ts
tests/pages/pages.spec.ts
playwright.pages.config.ts
scripts/build-pages.mjs
scripts/serve-pages.mjs
.github/workflows/pages.yml
docs/GITHUB-SETUP.md
docs/PUBLISHING.md
docs/TWO-DEVICE-CHECK.md
docs/sync-settings-desktop.png
docs/sync-settings-mobile.png
```

## Изменено

```text
src/storage/model.ts
src/storage/repository.ts
src/storage/useLearning.ts
src/engines/types.ts
src/engines/sqlite-core.ts
src/engines/sqlite-client.ts
src/engines/sql.worker.ts
src/components/LocalDataPanel.tsx
src/app/App.tsx
src/app/styles.css
tests/browser/storage.spec.ts
scripts/build-sw.mjs
vite.config.ts
package.json
package-lock.json
.gitignore
AGENTS.md
README.md
ROADMAP.md
docs/ARCHITECTURE.md
docs/DATA-FORMATS.md
docs/SYNC.md
docs/COMPATIBILITY.md
docs/VERIFICATION.md
docs/FILES.md
docs/prototype-desktop.png
docs/prototype-mobile.png
```

content/sql/guides.ts, content/sql/assignments.ts, content/types.ts и все десять условий/ID/объяснений не сокращались и не заменялись. Датасет и панель исходной базы сохранены. Python-модуль и CLI не добавлены.

node_modules, dist, dist-pages, test-results, резервные копии и личные workspace-каталоги исключены из Git и исходного ZIP. Публичный репозиторий должен содержать только приложение; реальные .sql/.sqlite/JSON пользователя относятся к отдельному private null-progress. Сгенерированные static-сборки восстанавливаются npm run build / npm run build:pages.
