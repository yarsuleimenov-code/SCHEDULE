# UAT Checklist

## Interstate 7.7: стабилизация и приёмка

Объект проверки: [локальный HTML](../frontend/schedule-comparison.html). Автоматический прогон в Chrome пройден. Ручная приёмка логистом ещё не проведена. Результат Phase 1 ниже относится к другому приложению.

**Повторяемая проверка:** `node tools/smoke_test_interstate.js` ([условия запуска](../README.md)).

- Ноябрь 2026: 8 завершённых = 4 в срок + 2 раньше + 2 позже. В декабре у CA в день оборота две операции.
- NY → CA: выезд 1 декабря даёт прибытие 5 декабря. План до 3 декабря вызывает ошибку. Если второй выезд приходится на закрытое 6 декабря, серия не записывается даже частично.
- Выезды 1, 8 и 15 декабря: после перезагрузки доступны три рейса, сохранено девять событий.
- При повреждении списка подрядчиков показано предупреждение, демо открывается, исходная запись не заменяется. Это не восстановление повреждённых данных.
- Дополнительно к демо: 50 траков × 10 рейсов. После фильтра QA на квартальном графике траков, квартальном и годовом графиках рейсов и в реестре по 500 рейсов. Проверялась полнота отображения, не время отклика или многопользовательская нагрузка.

**Ручная приёмка:** использовать отдельный чистый профиль и [сценарий показа](business-demo-script.md).

- [ ] Сверить план, ETA и факт TX-301 с реестром после обновления страницы.
- [ ] На 5 декабря проверить оборот Truck 01 в CA: NY-091 и CA-191.
- [ ] Изменить один рейс серии и убедиться, что соседние даты не изменились.
- [ ] Проверить VIN Truck 02 на 11 и 12 ноября и запрет замены внутри рейса.
- [ ] Проверить исключение склада на воскресенье и отсутствие запрета на транзит.
- [ ] На рабочем мониторе логиста подтвердить читаемость графиков и фильтров в RU и EN.

## Вывод

UAT должен подтвердить, что Schedule пригоден для operations, а не просто повторяет Excel.

## Participants

- Operations Manager
- Dispatcher / Broker
- BA / Product owner
- Developer observer

## Pre-UAT Data

- Confirm route `NJ1_CA1`.
- Confirm zones discovered from workbook: `N`, `S`, `NY`, `LI`, `DC`, `TR`, `SF`.
- Confirm active schedule rule.
- Load federal holidays for tested period.
- Prepare at least 10 real or representative trips.

## Checklist

| Check | Expected Result | Status |
|---|---|---|
| Generate 3-month schedule | Trips and trip_events are created | TODO |
| View calendar | Calendar renders from trip_events | TODO |
| Filter by route | Only selected route events are visible | TODO |
| Filter by zone | Only selected zone events are visible | TODO |
| Open trip | Trip details show dates and events | TODO |
| Open event | Event details show date, type, zone, status, source | TODO |
| Move event date | Manual override is saved with reason | TODO |
| Audit override | audit_log records old/new values | TODO |
| Holiday conflict | Event is marked and warning appears | TODO |
| Export JSON | All normalized entities are included | TODO |
| Import JSON | Data restores and calendar renders | TODO |
| Regenerate period | Manual overrides are not overwritten silently | TODO |
| Compare with current Excel | Differences are documented | TODO |

## Acceptance Criteria

- Operations can understand pickup, departure, delivery, unloading dates without editing cells.
- At least 10 trips match expected operational logic or have documented exceptions.
- Holiday behavior is accepted.
- Manual override behavior is accepted.
- JSON export is accepted by BA/developer as backend-ready.
- Open issues are documented before MVP implementation.

## UAT Exit Criteria

UAT can pass with known limitations only if:

- limitation does not break normalized data model;
- limitation does not make calendar a source of truth;
- workaround is documented;
- owner and follow-up phase are assigned.

## Phase 1 UAT Result

Status: accepted.

Manual UAT result:

| Check | Result |
|---|---|
| `frontend/index.html` opens locally | Passed |
| Schedule generation works | Passed |
| `trips` are created from rules | Passed |
| `trip_events` are created from rules | Passed |
| Calendar View is built from `trip_events` | Passed |
| Trip Details works | Passed |
| Manual Override works | Passed |
| Override reason is required | Passed |
| Calendar View updates after override | Passed |
| Holidays are displayed | Passed |
| Export / Import works | Passed |
| Validation errors | 0 |
| Holiday warnings | Accepted as expected warnings |
| Phase 1 Functional Wireframe | Accepted |

Decision:

```text
Phase 1 Functional Wireframe accepted.
Proceed to Phase 1.1 Stabilization before backend.
```

