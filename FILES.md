# Созданные файлы

Исходная рабочая папка была пустой (кроме служебных outputs/work), Git-репозитория не было. Все перечисленные файлы созданы в outputs/null-learning; существующие пользовательские файлы не изменялись. GitHub-репозитории и публикация не создавались.

```text
null-learning/
  .gitignore
  AGENTS.md
  README.md
  ROADMAP.md
  index.html
  package.json
  package-lock.json
  tsconfig.json
  vite.config.ts
  playwright.config.ts
  playwright.production.config.ts
  content/
    types.ts
    sql/assignments.ts
  datasets/
    workforce.ts
  src/
    main.tsx
    app/App.tsx
    app/styles.css
    components/Editor.tsx
    components/ResultTable.tsx
    engines/types.ts
    engines/sqlite-core.ts
    engines/sqlite-client.ts
    engines/sql.worker.ts
    validation/content.ts
    validation/compare.ts
  tests/
    sqlite.test.ts
    browser/app.spec.ts
  docs/
    ARCHITECTURE.md
    DATA-FORMATS.md
    SYNC.md
    COMPATIBILITY.md
    VERIFICATION.md
    FILES.md
    prototype-desktop.png
    prototype-mobile.png
```

Генерируемые каталоги: node_modules (установленные зависимости), dist (готовая сборка), test-results (локальные результаты Playwright). Они исключены из Git. В ZIP включены исходники, документация, lockfile и скриншоты; зависимости и генерируемые каталоги восстанавливаются командами README.
