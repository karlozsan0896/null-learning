# Подготовленная публикация и установка PWA

Workflow подготовлен, но не запускался на GitHub. Репозиторий/сайт не созданы. Ниже действия, которые владелец выполняет после решения опубликовать исходники. GitHub Pages бесплатен для публичного null-learning по [документации Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). Приватный null-progress в публикации не участвует.

## 1. Создать публичный null-learning

На GitHub создайте **Public** репозиторий с именем null-learning. В него попадает только содержимое проекта outputs/null-learning: исходники, synthetic datasets, content, docs, тесты, package/lock и .github/workflows/pages.yml. Нельзя добавлять личные backup, .sqlite, progress/, solutions/, токены или содержимое null-progress. .gitignore дополнен защитными правилами.

Если переносите через GitHub Desktop, добавьте папку исходников, просмотрите список файлов и publish в публичный null-learning. Если используете Git в терминале, после создания **пустого** удалённого null-learning можно выполнить вручную:

```powershell
Set-Location 'C:\Users\user\Documents\Codex\2026-11-28\files-pasted-by-the-user-null\outputs\null-learning'
git init
git branch -M main
git add .
git status --short
# Проверьте список перед созданием коммита: никаких личных файлов.
git commit -m "NULL: SQL trainer with local storage and private progress sync"
# Замените YOUR_LOGIN своим логином; токен в URL не добавляйте.
git remote add origin https://github.com/YOUR_LOGIN/null-learning.git
git push -u origin main
```

Для Git используйте обычную авторизацию Git Credential Manager/браузера. PAT прогресса предназначен только null-progress и не нужен для публикации кода. Если удалённый null-learning уже содержит README/коммиты, сначала клонируйте его и перенесите исходники — не применяйте force push ради этой инструкции.

## 2. Включить Pages и запустить ручной workflow

1. null-learning → Settings → Pages → Build and deployment → Source: **GitHub Actions**.
2. Actions → Publish NULL to GitHub Pages → Run workflow → выберите ветку исходников → Run workflow.
3. Workflow устанавливает зависимости по lockfile, проверяет типы/автотесты, собирает с NULL_BASE_PATH=/null-learning/, загружает **только dist** и публикует Pages.
4. При необходимости подтвердите deployment environment github-pages в интерфейсе GitHub.
5. Откройте URL, выданный deployment, обычно https://YOUR_LOGIN.github.io/null-learning/. Не используйте адрес приватного репозитория.

Workflow запускается **только вручную**, автоматической публикации по каждому push нет. GitHub Actions закреплены полными commit SHA, проверенными по официальным tags 29.11.2026. Используется GITHUB_TOKEN workflow с минимальными permissions, не PAT прогресса. Реальный прогон на GitHub ещё не выполнен.

Путь настроен под имя null-learning. При переименовании репозитория нужно одновременно изменить NULL_BASE_PATH в workflow и тестовую конфигурацию; относительные manifest/start_url/scope/иконки и Service Worker уже поддерживают подкаталог. Для проверки локально:

```powershell
npm.cmd run build:pages
npm.cmd run test:pages
```

Эта проверка обслуживает dist-pages по /null-learning/ и проверяет manifest, WASM/Worker, перезагрузку offline и сохранение. dist-pages и тестовый сервер не являются облачным hosting/backend.

## 3. Перенести прежний локальный прогресс

127.0.0.1 и YOUR_LOGIN.github.io — разные origin, IndexedDB автоматически не переносится. Можно сначала отправить данные из локальной версии 0.3 в private null-progress, затем подключить Pages к тому же репозиторию. Запасной способ — экспорт JSON локально и импорт на Pages. Перед сменой адреса обязательно сохраните внешний backup. Не загружайте backup в публичный null-learning.

## 4. Android

1. На телефоне откройте HTTPS-адрес Pages в обычном Chrome, не в InPrivate/инкогнито.
2. Дождитесь «Офлайн-ресурсы готовы» и «Сохранено на этом устройстве».
3. В меню Chrome выберите «Установить приложение» / «Добавить на главный экран». При выдаче beforeinstallprompt появится и кнопка «Установить NULL» в настройках.
4. Запустите приложение с иконки, откройте задание, измените код, дождитесь сохранения, закройте и откройте снова.
5. Включите авиарежим: приложение и SQL должны работать после предварительного кеширования. Затем верните сеть и введите PAT для синхронизации.

Меню и доступность диалога зависят от браузера. HTTP по IP компьютера не подходит для Service Worker, localhost на телефоне обозначает телефон. Физическая установка здесь не проверялась; manifest/иконки, отсутствие ошибок устанавливаемости в Edge и офлайн-пути проверяются автоматизированно. См. [требования PWA](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).

## 5. Windows и обновления

Откройте тот же HTTPS-адрес в Edge/Chrome → значок/меню установки → «Установить». Для локального запуска по-прежнему работают npm run build / npm run preview на 127.0.0.1:5173.

После новой публикации откройте приложение с сетью и дождитесь кнопки «Обновить приложение». Нажимайте её после подтверждения локального сохранения; IndexedDB не очищается. Backup остаётся необходимым, особенно перед обновлением схемы/переходом на другой origin. Версия 0.3 мигрирует IDB v1/v2 → v3 с локальным снимком; закройте старые редактирующие вкладки.
