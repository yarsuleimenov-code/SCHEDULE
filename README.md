# Schedule

## [Открыть Schedule онлайн](https://yarsuleimenov-code.github.io/SCHEDULE/)

Interstate и Local открываются в браузере без установки и скачивания файлов. Это демо: изменения остаются в текущем браузере и не синхронизируются между пользователями. Данные локального HTML не переносятся на сайт автоматически.

## Schedule: Interstate и Local

Для работы офлайн откройте [frontend/schedule-comparison.html](frontend/schedule-comparison.html) из локальной копии проекта. Переключатель RU/EN и BA Notes (ⓘ) находятся в шапке. GitHub Pages собирает главную страницу из этого же HTML при обновлении ветки `main`.

**Руководство пользователя:** [читать с иллюстрациями](docs/user-guide.md) · [версия для печати (PDF)](docs/user-guide.pdf)

| Раздел | Что проверить |
|---|---|
| Interstate | По тракам, рейсам и филиалам, реестр. Создание, копирование и серии, назначение, ETA, факт и отклонения |
| Local | План по машинам и зонам, поиск по ZIP и городу, карта обслуживания и цикл Interstate |
| Транспорт | Автопарк на дату, история VIN, замены, подрядчики и условия FTL/LTL |
| Настройки | Календарь складов, исключения, нормативы маршрутов и филиалы |

**Быстрая проверка на исходных данных:** откройте «Показатели» за ноябрь 2026. Завершено 8 рейсов: 4 в срок, 2 раньше и 2 с опозданием. Перейдите в декабрь → «По филиалам». За 5 декабря у CA две операции: прибытие NY-091 и отправление CA-191 на Truck 01.

- [Сценарий показа на 5–7 минут](docs/business-demo-script.md)
- [ТЗ для разработчиков платформы и критерии приёмки](docs/platform-schedule-spec.md)
- [Проверки Interstate и ручная приёмка](docs/uat-checklist.md)

Для автоматической проверки Interstate выполните `node tools/smoke_test_interstate.js` из корня проекта. Только для теста нужны Node.js, установленный Google Chrome и пакет `playwright` (при необходимости `npm install --no-save --package-lock=false playwright`). Тест открывает локальный HTML в отдельном профиле и не меняет ваши данные.

Демо использует встроенные примеры и изменения в `localStorage` текущего браузера. Для повторяемого показа используйте отдельный чистый профиль. Удаление данных браузера может уничтожить локальные изменения. Синхронизации с другими пользователями или SQLite нет.

## Модель Schedule

Целевая модель сервиса:

```text
routes / trips / trip_events / zones / schedule_rules / holidays / audit_log
        -> generated Calendar View
```

Горизонтальный календарь из `Schedule.xlsx` используется только как discovery-артефакт и пример текущего процесса. Источником данных будущего сервиса должны быть нормализованные события `trip_events`.

В автономном Interstate события задают план, а назначения, ETA, факты и календарные правила дополняют его. Все представления вычисляются из данных, не из ячеек. Погрузка и выезд происходят в один день. Это отдельный сценарий от генератора NJ1 → CA1.

## Компоненты репозитория

| Путь | Назначение |
|---|---|
| [frontend/schedule-comparison.html](frontend/schedule-comparison.html) | Действующий демо-прототип Interstate, включая встроенные CSS и JavaScript |
| [frontend/index.html](frontend/index.html) | Ранний Schedule MVP: генерация на три месяца, журнал изменений и обмен JSON |
| `mock-data/`, `frontend/js/`, `tools/` | Данные, модули и проверки раннего MVP. Встроенный код Interstate проверяет только `tools/smoke_test_interstate.js` |
| `backend/` | Отдельная техническая основа API на Node.js и SQLite. Подключение к Interstate отложено |

## Исходные артефакты

- `SCHEDULE_MICROSERVICE_PROJECT.md` - основная проектная инструкция.
- `Schedule.xlsx` - текущий горизонтальный schedule / discovery source.

Наблюдения по `Schedule.xlsx`:

- есть лист `NJ1-CA1` с горизонтальным календарем до сотен колонок;
- есть лист `Rules` с правилами: период 3 месяца, federal holidays, departure every 9 days, NJ -> CA transit 4 days, unloading on 5th day, total cycle 9 days;
- есть черновые заметки по зонам и SLA: fastest delivery 7 days, normal scenario up to 20 days, worst scenario up to 29 days;
- текущий формат смешивает даты, зоны, события и визуальное представление.

## Документы

- [Data Model](docs/data-model.md)
- [Business Rules](docs/business-rules.md)
- [API Contract](docs/api-contract.md)
- [Test Scenarios](docs/test-scenarios.md)
- [UAT Checklist](docs/uat-checklist.md)
- [Known Limitations](docs/known-limitations.md)

## Ранние этапы Schedule

Далее описаны исходный MVP и backend. Эти команды не нужны для запуска Interstate.

## Phase 1 Functional Wireframe

Локальный frontend-прототип находится в `frontend/`.

Запуск:

```text
Открыть frontend/index.html в браузере
```

Что доступно:

- генерация schedule на 3 месяца;
- хранение state в `localStorage`;
- normalized source of truth: `routes`, `trips`, `trip_events`, `zones`, `schedule_rules`, `holidays`, `audit_log`;
- Calendar View из `trip_events`;
- Trips List;
- Trip Details;
- manual override event date / status / zone / notes;
- audit log для генерации и override;
- Export / Import JSON;
- справочники rules, zones, holidays.

Проверка mock data:

```bash
node tools/validate_schedule_data.js
```

[Границы раннего MVP](docs/mvp-scope.md). Генерация, Change History и Export / Import относятся к `frontend/index.html`, а не к сценарию Interstate.

## Phase 1.1 Stabilization Before Backend

Status: completed.

Purpose:

- document frontend module responsibilities;
- document backend readiness;
- add smoke coverage for the schedule engine before backend work;
- keep Calendar View as generated output from `trip_events`.

Documents:

- [Frontend Architecture](docs/frontend-architecture.md)
- [Backend Readiness](docs/backend-readiness.md)

Smoke test:

```bash
node tools/smoke_test_schedule_engine.js
```

The smoke test verifies:

- 3-month generation creates trips;
- 3-month generation creates trip_events;
- calendar rows can be derived from trip_events;
- manual override sets `source = manual_override`;
- audit_log record is created;
- export JSON shape contains all normalized entities.

Recommended checks:

```bash
node tools/validate_schedule_data.js
node tools/smoke_test_schedule_engine.js
node --check frontend/js/app.js
node --check frontend/js/storage.js
node --check frontend/js/mockData.js
node --check frontend/js/scheduleEngine.js
node --check frontend/js/calendarView.js
node --check frontend/js/tripsView.js
node --check frontend/js/tripDetails.js
node --check frontend/js/rulesView.js
node --check frontend/js/zonesView.js
node --check frontend/js/holidaysView.js
node --check frontend/js/exportImport.js
node --check frontend/js/auditLog.js
node --check tools/validate_schedule_data.js
node --check tools/smoke_test_schedule_engine.js
```

Codex bundled Node on this Windows workspace:

```powershell
& 'C:\Users\YarSuleimenov\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' tools\validate_schedule_data.js
& 'C:\Users\YarSuleimenov\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' tools\smoke_test_schedule_engine.js
```

## Phase 2 Backend Skeleton

Status: implemented as minimal backend skeleton.

Backend stack:

- Node.js;
- Express;
- SQLite through built-in `node:sqlite`;
- plain JavaScript;
- SQL migrations;
- repository/service/router structure;
- no ORM;
- no auth;
- no CRM integration.

Note for this Codex Windows runtime:

```text
Bundled Node is available, but npm is not available in PATH.
The backend includes a small Express fallback adapter so smoke tests can run here.
In a normal developer environment, run npm install and the real Express package will be used.
```

Install backend dependencies:

```bash
cd backend
npm install
```

Run migration and seed:

```bash
cd backend
npm run migrate
npm run seed
```

Start backend:

```bash
cd backend
npm start
```

Default URL:

```text
http://localhost:3001
```

Check health:

```bash
curl http://localhost:3001/api/health
```

Expected response:

```json
{
  "status": "OK"
}
```

Run backend smoke test:

```bash
cd backend
npm run smoke
```

Codex bundled Node example:

```powershell
& 'C:\Users\YarSuleimenov\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' backend\tests\smoke_test_backend.js
```

Backend smoke test verifies:

- SQLite DB is created;
- migrations run;
- mock data seed works;
- health endpoint returns OK;
- schedule generation creates `trips` and `trip_events`;
- calendar endpoint returns events from DB;
- manual override via PATCH sets `source = manual_override`;
- PATCH creates `audit_log`;
- export endpoint returns normalized entities.
