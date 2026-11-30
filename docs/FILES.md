# Файлы проекта NULL

<!-- STAGE51 START -->
## Подэтап 5.1 — версия 0.5.1

Ниже изменения относительно полного исходного архива этапа 4. Рабочая ветка stage51-basics
сохраняет ранее подготовленную CLI и добавляет учебный контент. Установленная личная CLI,
workspace и private null-progress не изменяются; push/публикации нет.

### Добавлено

```text
content/sql/basics-lessons.ts
content/sql/basics.ts
content/sql/course.ts
docs/COURSE-MAP.md
docs/UPDATE-051.md
docs/course-desktop.png
docs/course-mobile.png
scripts/build-course-docs.mjs
src/components/CourseNavigator.tsx
tests/browser/course.spec.ts
tests/course.test.ts
tests/fixtures/legacy-assignments-v1.json
```

### Изменено

```text
AGENTS.md
README.md
ROADMAP.md
cli/commands.ts
cli/materials.ts
content/sql/assignments.ts
content/sql/guides.ts
docs/ARCHITECTURE.md
docs/COMPATIBILITY.md
docs/DATA-FORMATS.md
docs/FILES.md
docs/SYNC.md
docs/VERIFICATION.md
docs/VSCODE-ACCEPTANCE.md
docs/VSCODE.md
package-lock.json
package.json
scripts/build-cli.mjs
src/app/App.tsx
src/app/styles.css
src/components/TheoryGuide.tsx
src/validation/content.ts
tests/browser/app.spec.ts
tests/browser/pwa.spec.ts
tests/browser/restart.spec.ts
tests/browser/storage.spec.ts
tests/browser/sync.spec.ts
tests/cli.test.ts
tests/sqlite.test.ts
```

Не изменялись storage, sync codec/merge/GitHub transport, SQL.js/native execution,
datasets/workforce.ts, public и workflow Pages. Старые определения 10 заданий сохранены;
assignments.ts только подключает новые. Модульная навигация использует прежнюю тему.
В поставку не включаются личные SQL/SQLite, прогресс, токены, Git-кеш и backup.

Архив null-learning-stage51.zip содержит полные исходники (включая этап 4);
null-cli-stage51.zip — переносимую CLI с инструкцией UPDATE-051.md.
<!-- STAGE51 END -->

## Этап 4, версия 0.4.0

Рабочий Git-проект: outputs/null-learning-github, локальная ветка stage4-vscode-cli от origin/main (99950fc). Remote main и личный null-progress этой работой не изменяются. Старый outputs/null-learning остаётся прежним артефактом, правки этапа 4 находятся в Git-проекте.

Добавлены:

```text
cli/main.ts
cli/commands.ts
cli/files.ts
cli/native.ts
cli/engine.py
cli/git-store.ts
cli/sync.ts
cli/materials.ts
scripts/build-cli.mjs
tests/cli.test.ts
docs/VSCODE.md
docs/VSCODE-ACCEPTANCE.md
```

Изменены:

```text
.gitignore
AGENTS.md
package.json
package-lock.json
tsconfig.json
README.md
ROADMAP.md
docs/ARCHITECTURE.md
docs/DATA-FORMATS.md
docs/SYNC.md
docs/COMPATIBILITY.md
docs/VERIFICATION.md
docs/FILES.md
```

Учебный контент, src/, datasets/, public/, PWA/Actions и внешний вид не изменены. dist-cli — производная переносимая сборка; она не коммитится в исходники. Личный workspace, Git-кеш и снимки запрещены в публичном проекте. CLI дополнительно проверяет расположение workspace вне null-learning.

## История версии 0.3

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
