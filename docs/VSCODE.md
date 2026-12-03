# NULL: VS Code и локальный CLI 0.5.1

Этап 4 принят владельцем. В 5.1 доступны 56 заданий и карта COURSE.md; первые три модуля содержат 50 задач. Перед использованием новых ID обновите PWA и CLI согласованно по [UPDATE-051.md](UPDATE-051.md). Установленная личная папка null-progress сохраняется.

CLI этапа 4 использует Node.js 22.12+/24 (как приложение) и Python 3.11+ со стандартным sqlite3 (SQLite 3.38+). Сторонние pip-пакеты и платные расширения не нужны. Node-часть переиспользует **те же** assignments, codec, merge, equalTable и feedback, что и PWA. Python — только изолированный исполнитель SQL в памяти. Полноценный Python-курс пока не подключён.

## Первая настройка Windows

1. Установите бесплатные [VS Code](https://code.visualstudio.com/Download), [Node.js LTS](https://nodejs.org/en/download), [Python для Windows](https://www.python.org/downloads/windows/) и [Git for Windows](https://gitforwindows.org/). В установке Git оставьте Git Credential Manager. Для Python включите добавление python.exe в PATH. Если они уже установлены, повторная установка не нужна.
2. Откройте новое окно PowerShell. Проверьте `node --version`, `python --version`, `python -c "import sqlite3; print(sqlite3.sqlite_version)"`, `git --version`, `git credential-manager --version`. Нужны Python 3.11+ и SQLite 3.38+, Node из поддерживаемой ветки 22.12+/24/26+. Если команда python открывает Microsoft Store, используйте установленный python.exe: `$env:NULL_PYTHON = 'C:\полный\путь\python.exe'`. Не устанавливайте pip-пакеты ради этого CLI.
3. Распакуйте готовую папку CLI целиком, например в `C:\Tools\NULL`: рядом должны остаться null-cli.mjs, engine.py, null.cmd и README.md. В готовой поставке npm install не нужен. После перемещения CLI повторите open: задачи VS Code запоминают полный путь инструмента.
4. Выберите **отдельную** папку личных данных, например `C:\Users\user\Documents\NULL\null-progress`. Не выбирайте папку публичного проекта null-learning. Существующий Git clone не обязателен: CLI сам создаёт технический кеш. Если используете прежний clone, сначала сохраните внешний backup и закройте обычные операции Git в нём.
5. На Android сделайте экспорт резервной копии NULL и отправьте актуальный черновик в свой уже существующий private null-progress. Войдите в GitHub на ПК по инструкции ниже, затем выполните pull. Не начинайте с нового пустого репозитория.
6. Выполните `open` **без ID**, чтобы подготовить последнее задание с телефона. Откройте созданный NULL.code-workspace через VS Code → Файл → Открыть рабочую область из файла. В доверенной папке разрешите выполнение задач, если VS Code спросит.
7. Откройте solutions/sql/ID.sql. Условие и теория лежат в .null-local/lessons/ID; Markdown можно смотреть через Ctrl+Shift+V. После изменения нажимайте Ctrl+S, затем Терминал → Выполнить задачу → NULL: Выполнить SQL / Проверить решение.

Настройка и загрузка ресурсов требуют сети; list/open/run/check/reset/backup/restore после установки работают без интернета. Сеть нужна для pull/push.

Соберите инструмент из исходников: `npm.cmd ci`, затем `npm.cmd run build:cli`. В dist-cli находятся null-cli.mjs, engine.py, null.cmd и инструкция. Держите эту папку отдельно от личного workspace. Готовая поставка CLI не требует node_modules или npm install.

Пример в PowerShell (замените пути на свои):

```powershell
node 'C:\Tools\NULL\null-cli.mjs' --workspace 'C:\Users\user\Documents\NULL\null-progress' list
node 'C:\Tools\NULL\null-cli.mjs' --workspace 'C:\Users\user\Documents\NULL\null-progress' open sql-001
```

Откройте созданный NULL.code-workspace в VS Code. Условие, полная теория, schema.md, CSV и спецификация лежат в .null-local/lessons/sql-001/. Запрос редактируется в solutions/sql/sql-001.sql, заметки — notes/sql-001.md. Оригинальная SQLite только для чтения: .null-local/original/workforce-v1.sqlite. Рабочая: .null-local/work/sql-001.sqlite.

В меню **Терминал → Выполнить задачу → NULL:** доступны open, run, check, status, pull, push, reset, backup и restore. Сохраняйте SQL через Ctrl+S перед выполнением. CLI не видит несохранённый буфер редактора. Для новой .vscode/settings.json задан task.saveBeforeRun=always; существующие настройки не перезаписываются.

```powershell
node 'C:\Tools\NULL\null-cli.mjs' --workspace 'C:\Users\user\Documents\NULL\null-progress' run
node 'C:\Tools\NULL\null-cli.mjs' --workspace 'C:\Users\user\Documents\NULL\null-progress' check
node 'C:\Tools\NULL\null-cli.mjs' --workspace 'C:\Users\user\Documents\NULL\null-progress' run --schema
```

run выполняет SQL в отдельном процессе, показывает таблицы и сохраняет изменённую рабочую копию. Она не является эталоном. Изменённая база до 2 МБ добавляется в общий формат immutable databases/<id>/<sha>.sqlite; суммарно версии до 6 МБ. Более крупная база остаётся только локальной. check использует три свежих исходных набора, не рабочую базу, и обновляет тот же progress/history и passed/codeHash, которые читает Android. Код завершения check: 0 — верно, 2 — результат неверен, 1 — ошибка выполнения.

reset восстанавливает только рабочую базу и сохраняет прежний .sqlite в .null-local/database-snapshots. SQL и заметки остаются. `open ID --saved` / `reset ID --saved` используют явно выбранную сохранённую SQLite-версию; обычный open не затирает уже существующую рабочую базу.

## GitHub

Войдите через стандартный Git Credential Manager:

```powershell
git credential-manager github login --username YOUR_LOGIN --device
```

Затем получите существующий private null-progress:

```powershell
node 'C:\Tools\NULL\null-cli.mjs' --workspace 'C:\Users\user\Documents\NULL\null-progress' pull --repo https://github.com/YOUR_LOGIN/null-progress.git
node 'C:\Tools\NULL\null-cli.mjs' --workspace 'C:\Users\user\Documents\NULL\null-progress' open
```

Ветка по умолчанию main, можно указать --branch. Дальше достаточно pull/push без URL. CLI не создаёт GitHub-репозитории и не использует force push. Перед передачей проверяется private:true и visibility:private. Git Credential Manager выдаёт API-учётные данные только в память; они не записываются в файлы и не передаются Python. Не вставляйте PAT в URL или командную строку. GCM может использовать собственную стандартную OAuth-авторизацию Git; PAT PWA остаётся отдельным.

Git используется как транспорт с изолированным bare-кешем .null-local/git. Пользовательские SQL-файлы не подвергаются git reset/rebase/checkout. В VS Code используйте задачи NULL pull/push, а не обычную кнопку Git Sync. Общее состояние находится в progress/, solutions/, notes/, assignments/ и databases/, а не в отдельной системе прогресса CLI. Технический checkpoint только запоминает общий base для слияния.

Делайте pull до редактирования и push после check. При конфликте сохраняются обе версии с теми же ID/правилами, что в PWA. status показывает число конфликтов; open материализует варианты в .null-local/conflicts/. Для выбора: `resolve COPY_ID`, затем push. История объединяется по UUID, SQL не сравнивается с эталоном как текст. Данные PWA формата v1 совместимы: обновление опубликованного браузерного приложения для CLI не требуется.

В GCM подтвердите вход в браузере по выданному коду. Это авторизация Git на ПК, отдельная от PAT в приложении Android. Если доступа нет, CLI завершится с понятной ошибкой и сохранит локальные файлы; повторите вход после проверки аккаунта и прав на null-progress. Новый репозиторий и токен для публичного null-learning не нужны. Не присылайте токены в чат.

Для обычной работы: на телефоне дождаться локального сохранения и синхронизации → на ПК NULL: Получить с GitHub → open без ID → редактировать/Ctrl+S → Выполнить SQL → Проверить решение → Отправить в GitHub → на телефоне запустить синхронизацию и проверить текст/статус. Последний ID задания переносится вместе с прогрессом. Одно выполнение run не означает успешную сдачу: статус выставляет check. Повторный push без изменений не создаёт лишний коммит.

## Резервные копии и сбои

backup создаёт совместимый с PWA JSON; `--output ПОЛНЫЙ_ПУТЬ` задаёт место. restore ФАЙЛ объединяет копию, не заменяя отличающиеся черновики молча. Перед записью сохраняется снимок в .null-local/backups; промежуточные обновления защищены journal. Если процесс был прерван: `restore --recover`. Предыдущие и текущие варианты сохраняются. Не удаляйте журнал, пока не восстановили/экспортировали данные.

Резервные снимки остаются локально и могут занимать место; переносите их на резервный носитель по необходимости. Встроенный backup включает общие сохранённые SQLite-версии, но не весь Git-кеш, рабочие копии больше лимита и не произвольные личные файлы. Большие рабочие .sqlite копируйте отдельно. Никогда не кладите workspace внутрь публичного null-learning.

## Ограничения и приёмка

Версии SQLite различаются: status выводит локальную, в истории check записываются engineVersion, codeHash, runner/assignment/datasetVersion (строка NULL_CHECK_V1). Совпадение на текущих заданиях проверяется автоматически. Возможны различия новых SQLite-функций; расширять курс без проверки совместимости нельзя.

Лимиты: 50 КБ SQL, 100 команд, 500 строк суммарно, 2000 символов/байт на ячейку, около 16 МБ основной базы, около 5 секунд на процесс. Это защита от случайных тяжёлых запросов, без жёсткой квоты всей промежуточной памяти. ATTACH/DETACH, файловые расширения и опасные PRAGMA отключены. Транзакцию записи завершайте COMMIT или ROLLBACK; незавершённая запись не сохраняется и не принимается проверкой. INTEGER/REAL отображаются как JS number, как в PWA; точность целых больше 2^53 не гарантируется.

При ошибке SQL рабочая база остаётся прежней; исходное сообщение SQLite сохраняется в истории, известные ошибки получают русское пояснение. CLI исполняет сохранённый файл, не буфер VS Code. Экспорт содержит общие сохранённые базы и прогресс; рабочие базы, ещё не включённые в общий формат, и внешние файлы следует резервировать отдельно. Автоматического удаления версий и снимков нет.

Этап 4 принят владельцем; для новых заданий 5.1 повторите ручной сценарий: на телефоне сохранить/отправить черновик, на ПК pull/open/run/check/push, затем получить на телефоне код и статус. Проверить также offline-конфликт и обе версии. Автотесты с локальным Git не заменяют физический телефон и реальный private репозиторий.

Подробный протокол: [VSCODE-ACCEPTANCE.md](VSCODE-ACCEPTANCE.md) в документации исходного проекта. Источники: [VS Code tasks](https://code.visualstudio.com/docs/debugtest/tasks), [стандартный sqlite3](https://docs.python.org/3.14/library/sqlite3.html), [Git credential protocol](https://git-scm.com/docs/git-credential). Возможности установленного GCM проверяются командой `git credential-manager github login --help`.

Будущий локальный Python может использовать solutions/python/, .venv, CSV/JSON/sqlite3; Pandas/NumPy/Matplotlib не устанавливаются этим этапом. Браузерный Python не реализован.


## SQL-песочница 0.5.4

Обновите все PWA и CLI до 0.5.4+ перед синхронизацией новых пространств. Старый клиент остановится на неизвестных файлах, личные данные не удаляются.

В VS Code доступны задачи «NULL: Песочница создать/список/открыть/выполнить/структура/импорт SQLite/экспорт SQLite/импорт CSV». Сохраняйте solutions/sandbox/ID/current.sql перед выполнением. Команды sandbox-new ИМЯ, sandbox-list, sandbox-open ID, sandbox-run ID, sandbox-import ID --file SQLITE, sandbox-export ID --output SQLITE, sandbox-csv ID --file CSV --table ИМЯ. --schema показывает структуру; --nulls при CSV понимает маркер \N как NULL. Экспорт не перезаписывает существующий файл.

Успешный пакет продолжает текущую базу. Ошибка не заменяет предыдущую сохранённую версию. Учебные базы независимы. Данные передаются обычными pull/push; JSON-backup включает пространства. Конфликтные версии сохранены, бинарные SQLite не сливаются автоматически. Временная копия по хешу в .null-local/sandbox служит для просмотра; прямые изменения импортируются явно.

Лимиты: 2 МБ на SQLite-версию, 6 МБ на все версии, 16 пространств; CSV UTF-8 с запятой до 40 КБ/500 строк. Крупные материалы экспортируйте отдельно. Подробности: https://github.com/karlozsan0896/null-learning/blob/main/docs/UPDATE-054.md

## Python 0.6.1

Доступны py-list, py-open [ID], py-run [ID], py-check [ID] и четыре задачи VS Code. Последнее Python-задание хранится отдельно от SQL. Сначала Ctrl+S. Код запускается только по явному действию с обычными правами ОС; pip-пакеты для первых девяти тем не нужны. История, решения и заметки общие с PWA. Подробности: PYTHON-061.md в публичной документации.

## SQL + Python 0.7.1

Новые задачи/команды sandbox-py-new, sandbox-py-open, sandbox-py-run, sandbox-py-save. Общая data.sqlite — выбранное SQL-пространство; current.py рядом с current.sql. Run готовит результат в уникальной .null-local/python-results/ID/RUN; save явно применяет его после проверки head/quick_check. До save общая база не меняется. При гонке оба снимка сохраняются. Дополнительные pip-пакеты не нужны; нативный код имеет обычные права ОС. Подробности: SQL-PYTHON-071.md в публичной документации.
