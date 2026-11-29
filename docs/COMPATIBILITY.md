# Совместимость, 29.11.2026

Проверено: Windows, Node 24.18.0, npm 11.16.0, Edge/Playwright. Прямые версии закреплены без ^/~, полное дерево — package-lock.json. npm ci восстанавливает его. Установленные зависимости не требуют карты, подписки или внешнего сервера.

| Компонент | Версия |
|---|---|
| React / React DOM | 19.3.1 / 19.3.1 |
| Vite / React plugin | 8.4.0 / 6.3.0 |
| TypeScript | 7.0.2 |
| CodeMirror / SQL / one-dark / state | 6.0.2 / 6.10.0 / 6.1.3 / 6.7.6 |
| SQL.js / SQLite | 1.17.0 / 3.54.1 |
| Vitest / Playwright | 5.1.2 / 1.65.1 |

React DOM peer совпадает с React; plugin-react требует Vite 8, Vitest поддерживает Vite 8 и требует Node ^22.12 || ^24 || >=26. Поэтому engines проекта строже собственного минимума Vite. npm audit сообщил 0 уязвимостей на дату проверки. Основные библиотеки MIT; TypeScript/Playwright Apache-2.0.

На этапе 2 добавлена прямая ссылка на уже установленный @codemirror/state для ограничения размера кода и readOnly. Новых runtime-библиотек хранения/PWA не подключалось. Иконки PNG генерируются Node/zlib из кодового wordmark, без внешнего сервиса.

Этап 3 использует встроенные fetch/AbortController/Web Crypto и GitHub REST v2026-03-10. Новых npm-зависимостей нет. Для Pages подготовлены официальные checkout/setup-node/configure-pages/upload-pages-artifact/deploy-pages; commit SHA прочитаны из публичных GitHub refs и зафиксированы в workflow. Реальный workflow GitHub Actions ещё не запускался; подкаталог Pages проверяется локально.

Официальные источники: [Vite](https://vite.dev/guide/) и [локальные ресурсы/Worker](https://vite.dev/guide/assets.html), [SQL.js initialization/WASM](https://sql.js.org/documentation/), [IndexedDB и транзакции](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB), [Service Worker](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers), [установка PWA](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).

IndexedDB/Service Worker требуют возможностей браузера, установка PWA — secure context и поддерживаемый install flow. Android нуждается в HTTPS. Нельзя обещать одинаковое меню установки всех браузеров или гарантированное разрешение persistent storage. Физический Android не проверялся; его viewport имитируется в Edge. Pyodide/PGlite не установлены. GitHub REST проверен с имитацией; реальный private repo и два устройства ещё не проверены.

