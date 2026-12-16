'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const key = 'interstate-comparison.trips.v1';
const url = pathToFileURL(path.resolve(__dirname, '../frontend/schedule-comparison.html')).href;

function fleet() {
  const data = { units: [], vin_history: [], trips: [], trip_events: [] };
  const date = day => new Date(Date.UTC(2026, 9, day)).toISOString().slice(0, 10);
  for (let i = 1; i <= 50; i++) {
    const truck_id = 'QA-' + i;
    data.units.push({ id: truck_id, name: 'QA ' + i, owner: 'own' });
    data.vin_history.push({ truck_id, owner: 'own', since: '2026-01-01',
      vin: '1TEST' + String(i).padStart(12, '0'), lessor: '' });
    for (let j = 0; j < 10; j++) {
      const trip_id = truck_id + '-' + j;
      data.trips.push({ id: trip_id, truck_id, route_id: j % 2 ? 'CA-NY' : 'NY-CA' });
      for (const event_type of ['truck_loading', 'departure', 'arrival']) {
        const event_date = date(5 + 7 * j + (event_type === 'arrival' ? 4 : 0));
        data.trip_events.push({ trip_id, event_type, event_date });
      }
    }
  }
  return data;
}

async function smoke(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const asOf = day => page.clock.setFixedTime(new Date(Date.UTC(2026, 11, day, 12)));
  await asOf(15);
  await page.goto(url);
  assert.ok(await page.isHidden('#attention'));
  const read = () => page.evaluate(k => localStorage.getItem(k), key);
  async function replace(data) {
    await page.evaluate(([k, value]) => localStorage.setItem(k, JSON.stringify(value)), [key, data]);
    await page.reload();
  }

  await page.click('#branch-stats');
  assert.deepEqual(await page.locator('#month-summary b').allTextContents(), ['8', '4', '2', '2', '75%']);
  await page.click('[data-quick=notLate]');
  await page.click('#registry-tab');
  assert.equal(await page.locator('#registry-rows [data-trip]').count(), 6);
  await page.click('[data-quick=notLate]');
  await page.click('#next-period');
  assert.equal(await page.textContent('#notLate-count'), '—');
  await page.click('#branches-tab');
  await page.click('.op-cell[data-site=CA]:has(.op-in):has(.op-out)');
  assert.equal(await page.locator('#branch-details tr').count(), 2);
  await page.click('#registry-tab');
  await page.click('#add-trip');
  const field = name => page.locator('#add-trip-form [name=' + name + ']');
  await field('origin').fill('NY');
  await field('destination').fill('CA');
  await field('departure').fill('2026-12-01');
  assert.equal(await field('arrival').inputValue(), '2026-12-05');
  await field('arrival').fill('2026-12-03');
  assert.ok(await page.isVisible('#form-error'));
  await page.click('#use-duration');
  await field('repeat').check();
  const before = await read();
  await field('interval').fill('5');
  await field('until').fill('2026-12-06');
  await page.click('#add-trip-form [type=submit]');
  assert.match(await page.innerText('#plan-alert'), /06\.12\.2026.*Запрет/);
  assert.equal(await read(), before, 'Closed Sunday must block the whole series');
  await field('interval').fill('7');
  await field('until').fill('2026-12-15');
  await page.click('#add-trip-form [type=submit]');
  await page.reload();
  const saved = JSON.parse(await read());
  assert.equal(saved.trips.length, 3);
  assert.equal(saved.trip_events.length, 9);
  await page.click('#next-period');
  await page.click('#registry-tab');
  for (const trip of saved.trips) {
    assert.equal(await page.locator('#registry-rows [data-trip="' + trip.id + '"]').count(), 1);
  }
  console.log('PASS: totals, turnaround, duration, recurring trips and reload');

  await replace({ trips: [], trip_events: [] });
  await page.click('#next-period');
  const count = id => page.textContent('#' + id + '-count');
  assert.equal(await count('departureMissing'), '8');
  assert.equal(await count('delayed'), '0');
  for (const id of ['inTransit', 'outToday', 'inToday', 'delayed', 'departureMissing', 'arrivalMissing']) {
    assert.ok(await page.isVisible('#' + id + '-count'), id);
  }
  assert.equal(await count('unassigned'), '1');
  assert.equal(await count('awaitingUnit'), '1');
  await page.click('#attention summary');
  const alert = page.locator('.attention-row[data-trip="FL-401"]');
  assert.equal(await alert.count(), 1);
  assert.match(await alert.innerText(), /Запрет[\s\S]*Без транспорта[\s\S]*Проверить график склада/);
  await alert.click();
  assert.match(await page.innerText('#detail-title'), /FL-401/);
  await page.keyboard.press('Escape');
  await page.click('[data-quick=awaitingUnit]');
  await page.click('#registry-tab');
  assert.equal(await count('attention'), '1');
  assert.equal(await page.locator('.attention-row').getAttribute('data-trip'), 'NY-102');
  assert.equal(await page.locator('#registry-rows [data-trip]').count(), 1);
  assert.ok(await page.isVisible('#registry-rows [data-trip=NY-102]'));
  await page.click('[data-quick=dispatchWeek]');
  assert.ok(await page.isVisible('#registry-rows [data-trip=FL-401]'));
  for (const [day, priority] of [[12,'dispatchLater'], [13,'dispatchWeek'], [17,'dispatchWeek'],
    [18,'dispatchSoon'], [19,'dispatchSoon'], [20,'dispatchToday'], [21,null]]) {
    await asOf(day);
    await page.reload();
    await page.click('#next-period');
    assert.equal(await count('unassigned'), priority ? '1' : '0');
    if (priority) assert.equal(await count(priority), '1');
    if (day === 20) assert.equal(await page.locator('.attention-row:first-child .urgent').count(), 1);
    assert.equal(await count('awaitingUnit'), day <= 19 ? '1' : '0');
  }
  console.log('PASS: upcoming departures, priority boundaries and carrier-only assignments');
  await asOf(15);
  await page.reload();
  await page.click('#next-period');
  await page.click('[data-quick=departureMissing]');
  await page.click('#trips-tab');
  assert.equal(await page.locator('.trip-gantt').count(), 8);
  assert.equal(await page.locator('.trip-gantt.unconfirmed').count(), 1);
  await page.click('[data-quick=all]');
  for (const [tab,bar] of [['trucks','fleet-bar'],['trips','trip-gantt']]) {
    await page.click('#' + tab + '-tab');
    const dashed = await page.locator('.' + bar + '.unconfirmed').evaluateAll(items => items.map(el => el.dataset.trip));
    assert.deepEqual(dashed.sort(), ['FL-391','FL-401','NY-102']);
    assert.match(await page.innerText('#legend'), /Трак не указан/);
  }
  await page.click('#registry-tab');
  const open = () => page.click('#registry-rows [data-trip=TX-301]');
  const change = async (key, date) => {
    await page.click('[data-action=' + key + ']');
    await page.fill('#detail-date-field input', date);
    if (await page.isVisible('#detail-reason-field input')) await page.fill('#detail-reason-field input', 'Test');
    await page.click('#detail-action-form [type=submit]');
    assert.ok(!await page.isVisible('#detail-error'));
  };
  await open();
  assert.equal(await page.innerText('#detail-route'), 'Ожидается выезд');
  await change('actual_departure', '2026-12-15');
  assert.equal(await page.innerText('#detail-route'), 'В пути');
  await change('expected_arrival', '2026-12-19');
  assert.equal(await count('delayed'), '1');
  const txAlert = page.locator('.attention-row[data-trip="TX-301"]');
  assert.match(await txAlert.textContent(), /Уточнить ETA/);
  for (const day of [19, 20]) {
    await asOf(day);
    await page.reload();
    await page.click('#next-period');
    await page.click('#registry-tab');
    assert.equal(await count('delayed'), day === 19 ? '1' : '0');
    assert.equal(await count('arrivalMissing'), day === 19 ? '0' : '1');
  }
  await open();
  await change('actual_arrival', '2026-12-19');
  assert.equal(await txAlert.count(), 0);
  assert.equal(await count('arrivalMissing'), '0');
  assert.equal(await count('late'), '1');
  assert.equal(await count('notLate'), '0%');
  console.log('PASS: missing departure, ETA, missing arrival and actual delay');

  for (const carriers of [{}, [null]]) {
    const bad = { ...saved, carriers };
    await replace(bad);
    assert.match(await page.innerText('#save-status'), /недоступны/);
    await page.click('[data-section=fleet]');
    await page.click('#contractors-tab');
    await page.click('[data-expand="pacific line"]');
    assert.equal(await page.locator('#contract-trips tr').count(), 6);
    assert.deepEqual(JSON.parse(await read()), bad);
  }
  console.log('PASS: damaged carrier data retained');

  await replace(fleet());
  await page.click('#toggle-filters');
  await page.fill('#unit-filter', 'QA');
  await page.selectOption('#window-size', 'quarter');
  assert.equal(await page.locator('.fleet-bar').count(), 500);
  await page.click('#trips-tab');
  assert.equal(await page.locator('.trip-gantt').count(), 500);
  await page.selectOption('#window-size', 'year');
  assert.equal(await page.locator('.trip-gantt').count(), 500);
  await page.click('#registry-tab');
  assert.equal(await page.locator('#registry-rows [data-trip]').count(), 500);
  assert.deepEqual(errors, []);
  console.log('PASS: 50 trucks, 500 trips, quarter/year and registry');
}

async function smokeLocal(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.goto(url);
  const job = (unit, day) => page.locator('#local-chart [data-unit="' + unit + '"][data-date="2026-12-' + day + '"]');
  const input = name => page.locator('#local-form [name=' + name + ']');
  const save = () => page.click('#local-save');
  await page.click('#local-tab');
  assert.equal(await page.locator('.lc-job').count(), 93);
  await page.locator('.lc-out').first().click();
  assert.match(await page.innerText('#local-fields'), /NY-091/);
  await page.click('#local-cancel');
  await job('03',14).click();
  assert.match(await page.innerText('#local-warning'), /Interstate/);
  await input('job').selectOption('NYC');
  assert.ok(await input('second').isHidden());
  await page.click('#local-extra summary');
  await input('second').selectOption('direct');
  await input('until').fill('2026-12-21');
  await save();
  assert.match(await page.innerText('#local-error'), /21.12.2026/);
  assert.equal(await job('03',14).textContent(), '');
  await input('until').fill('');
  await save();
  assert.equal(await job('03',14).locator('span').count(), 2);
  await job('03',14).click();
  await input('duplicate').check();
  await input('vehicle').selectOption('06');
  await input('from').fill('2026-12-15');
  await input('until').fill('2026-12-29');
  await save();
  assert.match(await page.innerText('#local-error'), /22.12.2026/);
  await input('vehicle').selectOption('04');
  await save();
  await page.reload();
  await page.click('#local-tab');
  for (const day of [15,22,29]) assert.equal(await job('04',day).locator('span').count(), 2);
  const cycles = page.locator('#local-chart .lc-cycle');
  assert.ok((await cycles.allTextContents()).some(text => text.includes('14 дек.')));
  await page.click('[data-section=planning]');
  await page.click('#next-period');
  await page.click('#registry-tab');
  await page.click('#registry-rows [data-trip=NY-101]');
  await page.click('#other-actions summary');
  await page.click('#edit-plan');
  await page.fill('#add-trip-form [name=departure]', '2026-12-15');
  await page.fill('#add-trip-form [name=arrival]', '2026-12-18');
  await page.click('#add-trip-form [type=submit]');
  await page.click('#local-tab');
  assert.ok((await cycles.allTextContents()).some(text => text.includes('15 дек.')));
  assert.equal(await job('03',14).locator('span').count(), 2);
  await job('03',13).click();
  await input('job').selectOption('DC');
  await save();
  assert.match(await page.innerText('#local-error'), /закрыт/);
  await page.click('#local-cancel');
  await page.click('#local-rent');
  await input('vehicle').fill('Rental 01');
  await input('lessor').fill('Demo Rental');
  await input('reason').fill('Direct');
  await input('until').fill('2026-12-03');
  await save();
  const rental = page.locator('#local-chart tr:has(.lc-rental) .lc-job');
  assert.equal(await rental.count(), 3);
  await rental.first().click();
  await input('job').selectOption('direct');
  await save();
  assert.equal(await rental.first().textContent(), 'Direct');
  await page.selectOption('#local-site', 'CA1');
  assert.equal(await page.locator('.lc-job').count(), 62);
  await page.click('[data-language=en]');
  await page.setViewportSize({width:375,height:810});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
  await page.click('#local-next');
  assert.equal(await page.inputValue('#local-month'), '2027-01');
  await page.click('[data-section=planning]');
  assert.ok(await page.isVisible('#registry-panel'));
  assert.deepEqual(errors, []);
  console.log('PASS: Local cycles, assignments, copies, repeats, closure, rental, branches, mobile');
}

async function smokeResources(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(3000);
  await page.goto(url);
  const click = selector => page.click(selector);
  const field = (form, name) => page.locator('#' + form + '-form [name=' + name + ']');
  const vehicle = name => field('vehicle', name);
  const local = name => field('local', name);
  const cell = (unit, day) => '#local-chart [data-unit="' + unit + '"][data-date="2026-12-' + day + '"]';
  await click('[data-section=fleet]');
  await click('#drivers-tab');
  await click('#new-driver');
  await field('driver','person').fill('Test Driver');
  await click('#driver-form .primary');
  await click('#transport-tab');
  await click('#new-truck');
  await vehicle('unit').fill('Truck 08');
  await vehicle('purpose').selectOption('shared');
  await vehicle('driver').selectOption({label:'Test Driver'});
  await vehicle('since').fill('2026-12-10');
  await vehicle('vin').fill('1DEMA000000000008');
  await vehicle('payload').fill('2500');
  await click('#vehicle-form .primary');
  assert.ok(!await page.isVisible('#vehicle-dialog'));
  await click('[data-profile="UNIT-1"]');
  assert.equal(await vehicle('payload').inputValue(), '2500');
  await click('#vehicle-cancel');
  await click('#local-tab');
  assert.equal(await page.locator('[data-unit="UNIT-1"]').count(), 22);
  await click(cell('UNIT-1',16));
  assert.equal(await local('driver').locator(':checked').innerText(), 'Test Driver');
  await local('job').selectOption('NYC');
  await local('driver').selectOption('D03');
  await click('#local-save');
  assert.match(await page.innerText('#local-error'), /Водитель занят/);
  await local('driver').selectOption({label:'Test Driver'});
  await click('#local-save');
  await click(cell('UNIT-1',17));
  await local('job').selectOption('service');
  await local('until').fill('2026-12-19');
  await click('#local-save');
  await page.reload();
  await click('#local-tab');
  for (const day of [17,18,19]) assert.equal(await page.innerText(cell('UNIT-1',day)), 'Сервис');
  await click('[data-section=planning]');
  await click('#next-period');
  await click('#add-trip');
  const plan = name => field('add-trip',name);
  await plan('origin').fill('NY');
  await plan('destination').fill('CA');
  await plan('departure').fill('2026-12-14');
  await plan('assignment').selectOption('UNIT-1');
  await click('#add-trip-form [type=submit]');
  assert.match(await page.innerText('#form-error'), /Local/);
  await plan('departure').fill('2026-12-22');
  await plan('arrival').fill('2026-12-26');
  await click('#add-trip-form [type=submit]');
  assert.ok(!await page.isVisible('#add-trip-dialog'));
  await click('#local-tab');
  assert.equal(await page.locator('#local-chart .lc-interstate').count(), 5);
  assert.deepEqual(errors, []);
  console.log('PASS: driver directory, shared vehicle, driver conflict, service and Interstate');
}

async function smokeZones(page) {
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,15,12)));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4000);
  await page.goto(url);
  const click = selector => page.click(selector);
  await click('#local-tab');
  const zoneDays = await page.locator('.lc-job .zone').evaluateAll(items =>
    new Set(items.map(item => item.textContent + ':' + item.closest('button').dataset.date)).size);
  await click('#local-zones');
  assert.equal(await page.locator('.zone-name').count(), 6);
  assert.equal(await page.locator('.zone-day').count(), zoneDays);
  await page.selectOption('#zone-select','NYC');
  await page.fill('#zone-from','2026-12-15');
  const result = () => page.innerText('#zone-result');
  assert.match(await result(), /16\.12\.2026.*Truck 03/);
  await page.locator('.lc-in').first().click();
  await click('#local-fields button');
  assert.equal(await page.inputValue('#zone-from'),'2026-12-09');
  assert.match(await result(), /16\.12\.2026.*Truck 03/);
  await click('#local-machines');
  await click('[data-unit="04"][data-date="2026-12-16"]');
  await click('#local-extra summary');
  await page.selectOption('#local-fields [name=second]','NYC');
  await click('#local-save');
  await click('#local-zones');
  await page.fill('#zone-from','2026-12-16');
  assert.match(await result(), /Truck 03.*Truck 04/);
  await click('.zone-match');
  assert.match(await page.innerText('#local-fields'), /Выезд №2/);
  assert.ok(await page.isHidden('#local-save'));
  await click('#local-cancel');
  await page.fill('#zone-from','2026-12-29');
  assert.match(await result(), /выездов в плане нет/);
  await click('#local-machines');
  await click('#local-next');
  await click('[data-unit="03"][data-date="2027-01-04"]');
  await page.selectOption('#local-fields [name=job]','NYC');
  await click('#local-save');
  await click('#local-prev');
  await click('#local-zones');
  assert.match(await result(), /04\.01\.2027/);
  await click('#zone-result button');
  assert.equal(await page.inputValue('#local-month'),'2027-01');
  assert.ok(await page.isVisible('.zone-match'));
  await page.selectOption('#local-site','CA1');
  assert.equal(await page.locator('.zone-name').count(), 4);
  assert.equal(await page.inputValue('#zone-select'),'');
  await click('[data-language=en]');
  await page.selectOption('#zone-select','LA');
  assert.match(await result(), /No runs planned/);
  await page.setViewportSize({width:375,height:800});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),375);
  assert.deepEqual(errors,[]);
  console.log('PASS: zone projection, Interstate arrival, multiple runs, cross-year search and branch reset');
}

async function openPolicy(page) {
  await page.click('[data-section=settings]');
  await page.click('#references-tab');
  await page.click('#zone-rules');
}

async function smokeRestrictions(page) {
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,15,12)));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(3500);
  await page.goto(url);
  const click = selector => page.click(selector);
  const select = (selector, value) => page.selectOption(selector, value);
  const job = day => click('#local-chart [data-unit="03"][data-date="2026-12-' + day + '"]');
  const input = name => page.locator('#local-fields [name=' + name + ']');
  const cycle = '.lc-cycle button:has-text("14 дек. → 19")';
  const policy = async zone => {
    await openPolicy(page);
    await select('#policy-zone', zone);
  };
  const exception = async (day, mode) => {
    await page.fill('#policy-date', '2026-12-' + day);
    await select('#exception-mode', mode);
    await page.fill('#policy-reason','Dispatch test');
    await click('#policy-form .primary');
    await click('#local-tab');
  };
  await click('#local-tab');
  assert.ok(await page.isHidden('#local-control'));
  await click(cycle);
  await click('#cycle-items [value=NORTH]');
  await click('#cycle-form .primary');
  assert.match(await page.innerText('#local-control'), /NORTH/);
  await policy('NORTH');
  await click('#policy-week [value="4"]');
  await select('#policy-mode','block');
  await click('#policy-form .primary');
  await click('#local-tab');
  await job(17);
  await input('job').selectOption('direct');
  await click('#local-extra summary');
  await input('second').selectOption('NORTH');
  await click('#local-save');
  assert.match(await page.innerText('#local-error'), /NORTH.*Запрет/);
  await click('#local-cancel');
  await policy('NORTH');
  await exception(17,'open');
  await job(17);
  await input('job').selectOption('NORTH');
  await click('#local-extra summary');
  await input('until').fill('2026-12-24');
  await click('#local-save');
  assert.match(await page.innerText('#local-error'), /24.12.2026/);
  await click('#local-cancel');
  assert.match(await page.innerText('#local-control'), /NORTH/);
  await job(17);
  await input('job').selectOption('NORTH');
  await click('#local-save');
  assert.ok(await page.isVisible('.lc-cycle .covered'));
  await page.reload();
  await click('#local-tab');
  assert.ok(await page.isVisible('.lc-cycle .covered'));
  await policy('NORTH');
  await click('#policy-exceptions button');
  await click('#policy-form .primary');
  await click('#local-tab');
  assert.match(await page.innerText('#local-control'), /NORTH/);
  assert.ok(await page.isVisible('.lc-job.lc-invalid[data-date="2026-12-17"]'));
  await click('#local-zones');
  await select('#zone-select','NORTH');
  await page.fill('#zone-from','2026-12-17');
  assert.match(await page.innerText('#zone-result'), /21.12.2026/);
  await click('#local-machines');
  await job(19);
  await input('job').selectOption('NYC');
  await input('memo').fill('Existing note');
  await click('#local-save');
  assert.match(await page.innerText('#local-error'), /обоснование/);
  await input('justification').fill('Approved');
  await click('#local-save');
  assert.ok(await page.isHidden('#local-dialog'));
  await policy('NYC');
  await exception(13,'open');
  await job(13);
  await input('job').selectOption('NYC');
  await click('#local-save');
  assert.match(await page.innerText('#local-error'), /закрыт/);
  await click('#local-cancel');
  await page.selectOption('#local-site','CA1');
  assert.ok(await page.isHidden('#local-control'));
  await click('[data-language=en]');
  await page.setViewportSize({width:375,height:810});
  await openPolicy(page);
  assert.equal(await page.inputValue('#policy-site'),'CA1');
  assert.ok(await page.locator('#zone-policy').evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.deepEqual(errors, []);
  console.log('PASS: zone rules, exceptions, multi-run validation, cycles and broker search');
}

async function smokeExecution(page) {
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,17,12)));
  await page.goto(url);
  const history = {rentals:[],runs:[
    {site:'NJ1',unit:'03',date:'2026-12-16',sequence:1,code:'NYC',result:{outcome:'missed',reason:'Cancelled'}},
    {site:'NJ1',unit:'04',date:'2026-12-16',sequence:1,code:'LI',result:{outcome:'done',date:'2026-12-11',reason:'Early'}}
  ]};
  await page.evaluate(data => localStorage.setItem('schedule.local.v1',JSON.stringify(data)),history);
  await page.click('#local-tab');
  assert.ok(await page.isHidden('#run-review'));
  assert.equal(await page.locator('.lc-job .run-shift').count(),0);
  await page.click('.lc-cycle button:has-text("14 дек. → 19")');
  await page.click('#cycle-items [value=NYC]');
  assert.match(await page.innerText('#cycle-stats'),/В плане: 1.*Без покрытия: 1/);
  assert.match(await page.locator('.cycle-item').filter({hasText:'LI'}).innerText(),/16 дек/);
  await page.click('#cycle-cancel');
  await page.click('[data-unit="04"][data-date="2026-12-16"]');
  assert.ok(await page.isHidden('#local-save'));
  assert.equal(await page.locator('#run-actions button').count(),0);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('schedule.local.v1'))),history);
  console.log('PASS: plan independent of actual dates, cancellations excluded, history retained');
}

async function smokeCoverage(page) {
  page.setDefaultTimeout(3500);
  const asOf = day => page.clock.setFixedTime(new Date(Date.UTC(2026,11,day,12)));
  await asOf(16);
  await page.goto(url);
  const click = selector => page.click(selector);
  const cycle = '.lc-cycle button:has-text("14 дек. → 19")';
  const north = page.locator('.cycle-item').filter({hasText:'NORTH'});
  await click('#local-tab');
  await click(cycle);
  assert.match(await page.innerText('#cycle-period'), /рабочих дней: 3/);
  await click('#cycle-items [value=NORTH]');
  await click('#cycle-items [value=SOUTH]');
  assert.match(await page.innerText('#cycle-stats'), /В плане: 5 из 6.*Без покрытия: 1/);
  await north.locator('button').click();
  assert.equal(await page.inputValue('#local-fields [name=job]'),'NORTH');
  const field = page.locator('#local-fields [name=from]');
  assert.equal(await field.inputValue(),'2026-12-17');
  assert.equal(await field.getAttribute('max'),'2026-12-18');
  await click('#local-cancel');
  assert.ok(await north.isVisible());
  await north.locator('button').click();
  await click('#local-save');
  assert.ok(await page.isHidden('#cycle-dialog'));
  await page.reload();
  await click('#local-tab');
  await click(cycle);
  assert.match(await page.innerText('#cycle-stats'), /В плане: 6.*Без покрытия: 0/);
  await click('#cycle-cancel');
  await asOf(18);
  await page.reload();
  await click('#local-tab');
  await click(cycle);
  assert.match(await north.innerText(),/17 дек/);
  assert.match(await page.innerText('#cycle-stats'), /Без покрытия: 0/);
  await click('#cycle-cancel');
  await openPolicy(page);
  await page.selectOption('#policy-zone','NORTH');
  await click('#policy-week [value="4"]');
  await page.selectOption('#policy-mode','block');
  await page.fill('#policy-date','2026-12-18');
  await page.selectOption('#exception-mode','block');
  await page.fill('#policy-reason','Closed');
  await click('#policy-form .primary');
  await click('#local-tab');
  await click(cycle);
  assert.match(await north.innerText(),/Нет свободных дат или машин/);
  assert.equal(await north.locator('button').count(),0);
  await click('#cycle-cancel');
  await asOf(19);
  await page.reload();
  await click('#local-tab');
  await click(cycle);
  assert.match(await page.innerText('#cycle-period'), /Цикл завершён/);
  assert.equal(await page.locator('#cycle-items button').count(),0);
  console.log('PASS: cycle working days, quick assignment, cancellation, persistence and overdue plans');
}

async function smokeZip(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(3500);
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,15,12)));
  await page.goto(url);
  await page.click('#local-tab');
  await page.click('#local-zones');
  const rows = (await page.textContent('#zip-directory')).trim().split('\n').map(line => line.split('|'));
  assert.equal(rows.length,5206);
  assert.equal(new Set(rows.map(r => r[2])).size,5206);
  assert.equal(rows.filter(r => r[5] === 'covered').length,2587);
  const query = value => page.fill('#zip-query',value);
  const info = () => page.innerText('#zip-info');
  const result = () => page.innerText('#zone-result');
  await page.fill('#zone-from','2026-12-01');
  await page.selectOption('#zone-select','BOSTON');
  const byZone = await result();
  await query('auburn');
  assert.doesNotMatch(await info(),/Review|95602/);
  assert.ok(await page.locator('#zip-options button').count() > 1);
  await page.click('#zip-options button:has-text("01501")');
  assert.match(await info(),/Auburn, MA.*NJ1.*Boston.*Covered/);
  assert.match(await result(),/18.12.2026/);
  assert.equal(await result(),byZone);
  assert.doesNotMatch(await result(),/Свободное место/);
  await query('91384');
  assert.equal(await page.inputValue('#local-site'),'NJ1');
  assert.match(await info(),/Вне зоны/);
  assert.equal(await result(),'');
  await query('99999');
  assert.match(await info(),/Вне зоны/);
  assert.equal(await result(),'');
  await query('94102');
  assert.equal(await page.inputValue('#local-site'),'CA2');
  assert.equal(await page.inputValue('#zone-select'),'SF');
  assert.match(await result(),/выездов в плане нет/);
  assert.equal(await page.locator('#local-chart [data-event]').count(),0);
  await query('11935');
  assert.match(await info(),/LI-01.*\$200/);
  await page.click('[data-language=en]');
  await page.setViewportSize({width:375,height:800});
  assert.match(await info(),/Surcharge/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),375);
  await page.selectOption('#local-site','CA1');
  assert.equal(await page.inputValue('#zip-query'),'');
  assert.deepEqual(errors,[]);
  console.log('PASS: ZIP directory, city selection, coverage, approval, CA2, fees and mobile');
}

async function smokeMap(page) {
  page.setDefaultTimeout(5000);
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,15,12)));
  await page.context().setOffline(true);
  await page.goto(url);
  await page.click('#local-tab');
  await page.click('#local-map');
  await page.waitForSelector('#map-key button');
  assert.equal(await page.locator('#map-key button').count(),6);
  const canvas = page.locator('#map-canvas');
  const pixels = () => canvas.evaluate(c => {
    const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    return data.reduce((sum,val,i) => sum + (i%16 === 0 && val < 180 ? 1 : 0),0);
  });
  const before = await pixels();
  assert.ok(before > 1000);
  await page.click('#map-plus');
  assert.notEqual(await pixels(),before);
  await page.click('#map-reset');
  const box = await canvas.boundingBox();
  await canvas.click({position:{x:box.width*.55,y:box.height*.4}});
  assert.match(await page.inputValue('#zip-query'),/^\d{5}$/);
  await page.fill('#zip-query','91384');
  assert.match(await page.innerText('#zip-info'),/Вне зоны/);
  assert.doesNotMatch(await page.innerText('#map-key'),/Review/);
  await page.fill('#zip-query','90049');
  assert.equal(await page.locator('#map-key button').count(),4);
  await page.setViewportSize({width:390,height:840});
  await page.fill('#zip-query','Auburn');
  await page.click('#zip-options button:has-text("01501")');
  assert.ok(await pixels()>1000);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
  await page.click('#zone-result button');
  assert.ok(await page.isVisible('.zone-match'));
  assert.ok(await page.isHidden('#local-coverage'));
  console.log('PASS: offline coverage map, zoom, ZIP hit, city, mobile and schedule link');
}

async function smokePlanningMap(page) {
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror',e => errors.push(e.message));
  await page.clock.setFixedTime(new Date(Date.UTC(2026,11,16,12)));
  await page.goto(url);
  const click = selector => page.click(selector);
  const summary = () => page.innerText('#map-summary');
  const north = page.locator('#map-key button').filter({hasText:'NORTH'});
  await click('#local-tab');
  await click('#local-map');
  await page.selectOption('#map-mode','cycle');
  assert.doesNotMatch(await page.innerText('#map-key'),/Review/);
  await page.waitForSelector('#map-key button');
  assert.equal(await page.inputValue('#map-period'),'NY-102');
  await click('#map-edit');
  for (const code of ['NORTH','SOUTH','BOSTON']) await click('#cycle-items [value='+code+']');
  await click('#cycle-form .primary');
  assert.match(await summary(),/В плане: 5.*Без покрытия: 1/);
  assert.equal(await north.getAttribute('title'),'Без покрытия');
  await north.click();
  await click('#map-assign');
  assert.equal(await page.inputValue('#local-fields [name=job]'),'NORTH');
  assert.equal(await page.inputValue('#local-fields [name=from]'),'2026-12-17');
  await click('#local-cancel');
  assert.match(await summary(),/Без покрытия: 1/);
  await click('#map-assign');
  await click('#local-save');
  assert.match(await summary(),/В плане: 6.*Без покрытия: 0/);
  assert.equal(await north.getAttribute('title'),'Запланировано');
  await page.selectOption('#map-period',{index:0});
  assert.match(await summary(),/Цикл завершён/);
  await north.click();
  assert.equal(await page.locator('#map-assign').count(),0);
  await page.selectOption('#map-period','NY-102');
  assert.match(await summary(),/В плане: 6/);
  await page.setViewportSize({width:390,height:840});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
  await page.selectOption('#local-site','CA2');
  assert.ok(await page.isHidden('#local-coverage'));
  assert.ok(await page.isHidden('#map-edit'));
  await page.selectOption('#map-mode','coverage');
  assert.ok(await page.isVisible('#map-canvas'));
  assert.deepEqual(errors,[]);
  console.log('PASS: planning map, zone demand, cancellation, assignment, cycles, mobile and missing lane');
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    await smoke(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
    await smokeLocal(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
    await smokeResources(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
    await smokeZones(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
    await smokeRestrictions(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
    await smokeExecution(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
    await smokeCoverage(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
    await smokeZip(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
    await smokeMap(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
    await smokePlanningMap(await browser.newPage({ timezoneId: 'UTC', viewport: { width: 1540, height: 900 } }));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
