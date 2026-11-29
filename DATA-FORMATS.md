# Форматы данных

## Задания — уже реализованы

content/types.ts содержит Assignment; content/sql/assignments.ts — декларативный типизированный массив, сериализуемый в JSON без функций. TypeScript выбран вместо отдельного JSON, чтобы не добавлять JSON-schema библиотеку на этапе 1. Контент не зависит от компонентов. Добавление задания не требует изменения движка: используется тот же dataset и декларативный validation. Новый dataset потребует реестра загрузчиков на следующем расширении; сейчас dataset id/version валидируются явно.

| Поле | Значение |
|---|---|
| id / version | Постоянный ID sql-NNN, версия задания от 1 |
| title / description | Название, полное проверяемое условие |
| language / dialect | Сейчас sql / sqlite |
| topic / difficulty / prerequisites | Тема, 1–3, массив ID предыдущих заданий |
| kind | practice / repair / independent / control |
| dataset | id workforce, version 1 |
| theory / example / starter | Теория, аналогичный пример, начальный код |
| validation | mode result/state, ordered, tolerance, stateQueries для state |
| hints | Четыре ступени без автоматической выдачи эталона |
| solution / explanation / reviewTopics | Эталон, объяснение, повторение |

validateContent проверяет ID, уникальность, основные поля, режим, диапазоны, dataset и ссылки. TypeScript дополнительно проверяет структуру при сборке. Для импорта внешнего недоверенного JSON нужна полная runtime-схема и ограничения размера: текущая валидация не является универсальным JSON-import валидатором.

## Датасет — уже реализован

workforce v1: departments(id, name), employees(id, name, department_id, salary, active), shifts(id, employee_id, started_at, ended_at, tasks). SQL генерируется детерминированно по варианту 0–2, без случайности. Варианты добавляют сотрудников, NULL, смены и меняют зарплаты. Исходную базу можно восстановить по id/version/variant; хранить её в будущем репозитории прогресса не требуется.

## Протокол Worker — уже реализован

Запрос `{kind: 'run'|'check', code: string, assignmentId?: string}`. Ответ `{ok:true,value:Execution|Verdict}` либо `{ok:false,error:string}`. Один запрос на Worker. Execution: tables, schema, elapsed в мс, limited. TableResult: columns:string[], values:Cell[][]. Cell: number|string|null|Uint8Array. Verdict: passed:boolean, message:string, cases:number. Кандидат с усечённым результатом проверку не проходит.

## Постоянное хранение и перенос — спецификация следующих этапов

Ниже проектные форматы, а не работающая функция импорта/экспорта. Версия схемы резервной копии не равна версии приложения или задания.

```json
{
  "schemaVersion": 1,
  "deviceId": "uuid",
  "records": [{
    "id": "solution:sql-001",
    "recordVersion": 3,
    "baseRevision": "sha256-of-prior-content",
    "revision": "sha256-of-current-content",
    "updatedAt": "2026-11-28T18:00:00Z",
    "assignmentId": "sql-001",
    "assignmentVersion": 1,
    "dataset": {"id":"workforce","version":1},
    "codePath": "solutions/sql/sql-001.sql",
    "language": "sql",
    "hintsUsed": 0,
    "solutionViewed": false,
    "check": {
      "passed": true,
      "runnerVersion": "1",
      "engine": "sqlite",
      "engineVersion": "actual-runtime-version",
      "codeHash": "sha256-of-checked-code",
      "datasetVersion": 1,
      "assignmentVersion": 1,
      "caseCount": 3,
      "assisted": false
    }
  }]
}
```

Фактические SQLite-версии и хеши заполняет runner. Git push файла сам по себе не означает сдачу задания: check относится только к codeHash + assignmentVersion + datasetVersion + runnerVersion. При изменении кода успешный статус становится устаревшим. Не доверять присланному флагу без проверки; PWA и CLI должны повторно запускать общий набор спецификаций.

Будущая структура null-progress:

```text
progress/records.json
solutions/sql/sql-001.sql
solutions/python/...
assignments/sql-001.json
databases/<workspace-id>/<revision>.sqlite
datasets/<user-imports-only>
notes/sql-001.md
workspace.json
conflicts/<record-id>/<revision>/...
```

Токенов здесь никогда нет. assignments содержит снимок условия/версии для VS Code. Исходные синтетические датасеты восстанавливаются, изменённые базы хранятся по ревизиям только при необходимости. Бинарные файлы включать с лимитами размера и подтверждённой необходимостью.

IndexedDB на этапе 2: stores records, drafts, attempts, workspaces, files, outbox, metadata, conflicts. Сохранение записи и outbox — одна транзакция. Миграция сначала создаёт резервную копию и проверяет версию; при ошибке открывает восстановление, без очистки старых данных. Импорт валидирует схему/хеши/пути/размеры и сохраняет обе версии конфликтов. Нельзя выполнять SQL из резервной копии автоматически.
