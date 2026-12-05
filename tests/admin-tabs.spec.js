const { test, expect } = require('@playwright/test');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('path');

test.describe.configure({ mode: 'serial' });

const fixtures = {
  teachers: [{ id: 11, name: 'Teacher Fixture', phone: '03001234567', class_id: 21, login_id: 'T001' }],
  students: [{ id: 31, name: 'Student Fixture', phone: '03001234568', class_id: 21, roll_no: 'S001', login_id: 'S001' }],
  classes: [{ id: 21, name: 'Grade One', section: 'A', teacher_id: 11 }],
  attendance: [{ id: 41, student_id: 31, name: 'Student Fixture', phone: '03001234568', class_id: 21, class_name: 'Grade One', class_section: 'A', roll_no: 'S001', date: '2026-11-02', status: 'Present', marked_by: 'Teacher Fixture' }],
  announcements: [{ id: 51, message: 'Announcement Fixture', author: 'Admin', created_at: '2026-11-02T10:00:00.000Z' }],
  fees: [{ id: 71, student_id: 31, student_name: 'Student Fixture', class_id: 21, class_name: 'Grade One', month_year: new Date().toISOString().slice(0, 7), amount_due: 5000, amount_paid: 2000, status: 'partial' }],
  complaints: { complaints: [
    { id: 81, role: 'teacher', category: 'Other', subject: 'Teacher Fixture Complaint', author_name: 'Teacher Fixture', user_id: 11, status: 'new', created_at: '2026-11-02T10:00:00.000Z', description: 'Teacher complaint fixture' },
    { id: 82, role: 'student', category: 'Other', subject: 'Student Fixture Complaint', author_name: 'Student Fixture', user_id: 31, status: 'new', created_at: '2026-11-02T11:00:00.000Z', description: 'Student complaint fixture' }
  ] },
  coordinators: [{ id: 91, name: 'Coordinator Fixture', login_id: 'C001', grant_management: true }]
};

let server;
let baseUrl;

async function getFreePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
}

test.beforeAll(async () => {
  const projectRoot = path.resolve(__dirname, '..');
  const serverPath = path.join(projectRoot, 'serverg.js');
  const port = await getFreePort();
  const bootstrap = `
    const Module = require('node:module');
    const serverPath = ${JSON.stringify(serverPath)};
    const originalLoad = Module._load;
    const pool = {
      query: async () => ({ rows: [], rowCount: 0 }),
      connect: async () => ({ query: async () => ({ rows: [], rowCount: 0 }), release() {} }),
      end: async () => {}
    };
    Module._load = function(request, parent, isMain) {
      if (request === './db' && parent && parent.filename === serverPath) return pool;
      return originalLoad.call(this, request, parent, isMain);
    };
    require(serverPath);
  `;
  server = spawn(process.execPath, ['-e', bootstrap], {
    cwd: projectRoot,
    env: { ...process.env, PORT: String(port), JWT_SECRET: 'playwright-test-secret' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let serverOutput = '';
  server.stdout.on('data', chunk => { serverOutput += chunk.toString(); });
  server.stderr.on('data', chunk => { serverOutput += chunk.toString(); });
  baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Test server exited during startup:\n${serverOutput}`);
    try {
      const response = await fetch(`${baseUrl}/tt2/`);
      if (response.ok) return;
    } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Test server did not start:\n${serverOutput}`);
});

test.afterAll(async () => {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise(resolve => server.once('exit', resolve));
  server.kill();
  await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 2000))]);
});

async function openMockedAdmin(page, hash = '') {
  const consoleErrors = [];
  page.on('console', message => {
    if (message.type() === 'error') {
      const location = message.location();
      consoleErrors.push(`${message.text()} @ ${location.url}:${location.lineNumber}`);
    }
  });
  page.on('pageerror', error => consoleErrors.push(`${page.url()} ${error.stack || error.message}`));

  await page.route('**/api/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    const responses = {
      '/api/auth/me': { role: 'admin', is_first_login: false, name: 'Fixture Admin', login_id: 'A001' },
      '/api/admin/bootstrap': {
        branches: [],
        features: ['student_management', 'teacher_management', 'fees', 'coordinator_portal'].map(key => ({ key, enabled: true }))
      },
      '/api/auth/capacity': { student_limit: 100, student_count: 1, teacher_limit: 50, teacher_count: 1 },
      '/api/teachers': fixtures.teachers,
      '/api/students': fixtures.students,
      '/api/classes': fixtures.classes,
      '/api/attendance/all': fixtures.attendance,
      '/api/attendance': fixtures.attendance,
      '/api/announcements': fixtures.announcements,
      '/api/fees/payments': fixtures.fees,
      '/api/fees/structures': [],
      '/api/coordinators': fixtures.coordinators,
      '/api/complaints': fixtures.complaints,
      '/api/tt2/meta': { ok: true, steps: [], defaults: {} },
      '/api/tt2/timetables': { timetables: [] }
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(responses[pathname] ?? [])
    });
  });

  await page.goto(`${baseUrl}/admin.html${hash}`);
  await page.waitForFunction(() => window.appData?.bootstrapLoaded && window.appData.teachers?.length === 1);
  await expect(page.locator('#teachersTableWrap tbody tr')).toHaveCount(1);
  return consoleErrors;
}

test('admin tab links do not duplicate content panel IDs', async ({ page }) => {
  await openMockedAdmin(page);

  const duplicateIds = await page.locator('[id]').evaluateAll(elements => {
    const seen = new Set();
    const duplicates = new Set();
    for (const element of elements) {
      if (seen.has(element.id)) duplicates.add(element.id);
      seen.add(element.id);
    }
    return [...duplicates];
  });
  expect(duplicateIds).toEqual([]);
});

test('each admin tab opens its panel and renders its fixture rows without console errors', async ({ page }) => {
  const consoleErrors = await openMockedAdmin(page);
  const tabs = [
    { id: 'tab-teachers', rows: '#teachersTableWrap tbody tr', nameInput: '#row-tab-teachers-11 input[type="text"].inline-edit-input', text: 'Teacher Fixture' },
    { id: 'tab-students', rows: '#studentsTableWrap tbody tr', text: 'Student Fixture' },
    { id: 'tab-classes', rows: '#classesTableWrap tbody tr', text: 'Grade One' },
    { id: 'tab-attendance', rows: '#attendanceTableWrap tbody tr', text: 'Student Fixture' },
    { id: 'tab-stats', rows: '#statsTableWrap tbody tr', text: 'Student Fixture' },
    { id: 'tab-announcements', rows: '#announcementsList tbody tr', text: 'Announcement Fixture' },
    { id: 'tab-fees', rows: '#tab-fees a[href="/voucher-generator.html#generate"]', text: 'Fee Voucher Generator' },
    { id: 'tab-branches', rows: '#branchesList > *', emptyState: '#branchesEmpty' },
    { id: 'tab-coordinators', rows: '#coordinatorsTableWrap > *', text: 'Coordinator Fixture' }
  ];

  for (const tab of tabs) {
    const submenuItem = page.locator(`.nav-dropdown-item[data-section="${tab.id}"]`).first();
    if (await submenuItem.count()) {
      const parentMenu = submenuItem.locator('xpath=../../..');
      if (!(await parentMenu.evaluate(element => element.classList.contains('open')))) {
        await parentMenu.locator(':scope > .tab-btn').click();
      }
      await expect(submenuItem).toBeVisible();
      await submenuItem.click();
    } else {
      await page.locator(`.tab-btn[data-section="${tab.id}"]`).first().click();
    }
    const panel = page.locator(`.tab-content[id="${tab.id}"]`);
    await expect(panel).toBeVisible();
    if (tab.emptyState) {
      await expect(page.locator(tab.emptyState)).toBeVisible();
    } else {
      const rows = page.locator(tab.rows);
      await expect(rows.first()).toBeVisible();
      await expect(rows).toHaveCount(1);
      if (tab.nameInput) await expect(page.locator(tab.nameInput).first()).toHaveValue(tab.text);
      else if (tab.text) await expect(rows.first()).toContainText(tab.text);
    }
  }

  expect(consoleErrors).toEqual([]);
});

test('Attendance dropdown contains exactly Attendance and Stats with descriptions', async ({ page }) => {
  await openMockedAdmin(page);
  const attendanceMenu = page.locator('#tab-attendance-menu');
  const items = attendanceMenu.locator('.nav-dropdown-item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('Attendance');
  await expect(items.nth(0)).toContainText('Mark and view attendance.');
  await expect(items.nth(1)).toContainText('Stats');
  await expect(items.nth(1)).toContainText('See attendance numbers.');
  await expect(items.nth(2)).toContainText('QR Attendance');
  await expect(page.locator('#tabNavInner > .nav-tab-item > .tab-btn').filter({ hasText: 'Stats' })).toHaveCount(0);

  const dropdown = attendanceMenu.locator('.nav-dropdown');
  await dropdown.evaluate(element => {
    element.style.opacity = '0';
    element.style.visibility = 'hidden';
    element.style.pointerEvents = 'none';
  });
  await attendanceMenu.locator(':scope > .tab-btn').click();
  await expect(attendanceMenu.locator(':scope > .tab-btn')).toHaveAttribute('aria-expanded', 'true');
  await expect(dropdown).toHaveAttribute('style', '');
  await expect(dropdown).toHaveCSS('opacity', '1');
  await expect(dropdown).toHaveCSS('pointer-events', 'auto');
  await expect(items.first()).toBeVisible();
  await attendanceMenu.locator('.nav-dropdown-item[data-section="tab-attendance"]').click();
  await expect(page.locator('.tab-content[id="tab-attendance"]')).toBeVisible();
  await expect(page.locator('#attendanceTableWrap tbody tr')).toHaveCount(1);
});

test('desktop rail keeps icons aligned, overlays content, and reveals readable submenu and table hovers', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openMockedAdmin(page);

  const sidebar = page.locator('#eyeSidebar');
  const overviewIcon = page.locator('#tab-overview-btn .nav-ico');
  const collapsedIcon = await overviewIcon.boundingBox();
  const mainBeforeHover = await page.locator('.eye-main-shell').boundingBox();
  await sidebar.hover();
  await expect(sidebar).toHaveClass(/rail-open/);

  const expandedIcon = await overviewIcon.boundingBox();
  expect(Math.abs(expandedIcon.x - collapsedIcon.x)).toBeLessThan(1);
  const sidebarBox = await sidebar.boundingBox();
  const mainBox = await page.locator('.eye-main-shell').boundingBox();
  expect(mainBox.x).toBe(mainBeforeHover.x);
  expect(mainBox.width).toBe(mainBeforeHover.width);
  expect(mainBox.x).toBeLessThan(sidebarBox.x + sidebarBox.width);

  const academicsButton = page.locator('#tab-academics-menu > .tab-btn');
  await academicsButton.click();
  await expect(academicsButton).toHaveCSS('background-color', 'rgb(230, 242, 122)');
  await expect(academicsButton).toHaveCSS('color', 'rgb(17, 17, 17)');

  const academics = page.locator('#tab-academics-menu');
  await expect(academics).toHaveClass(/open/);
  const submenu = academics.locator('.nav-dropdown');
  const submenuItems = academics.locator('.nav-dropdown-item');
  await expect(submenuItems).toHaveCount(3);
  await expect(submenuItems.first()).toBeVisible();
  await expect(submenu).toHaveCSS('opacity', '1');
  await expect(academics).toHaveCSS('flex-direction', 'column');
  expect(await submenu.getAttribute('style')).toBeNull();

  const quickAction = page.locator('#ovQuickActionsCard .ov-action-btn').first();
  await quickAction.hover();
  await expect(quickAction).toHaveCSS('background-color', 'rgb(17, 17, 17)');
  await expect(quickAction.locator('.ov-action-circle')).toHaveCSS('background-color', 'rgb(230, 242, 122)');

  const darkOverviewCard = page.locator('#ovKpiGrid .ov-kpi-card.is-black');
  await darkOverviewCard.hover();
  await expect(darkOverviewCard).toHaveCSS('background-color', 'rgb(230, 242, 122)');
  await expect(darkOverviewCard.locator('.ov-kpi-title')).toHaveCSS('color', 'rgb(17, 17, 17)');

  await page.locator('.tab-btn[data-section="tab-students"]').first().click();
  const studentRow = page.locator('.stu-table tbody tr').first();
  await expect(studentRow).toBeVisible();
  await studentRow.hover();
  await expect(studentRow).toHaveCSS('background-color', 'rgb(17, 17, 17)');
  await expect(studentRow.locator('td').first()).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(studentRow.locator('.stu-btn-view')).toHaveCSS('background-color', 'rgb(230, 242, 122)');
});

for (const tabId of ['tab-students', 'tab-fees', 'tab-stats']) {
  test(`direct hash #${tabId} opens the correct panel`, async ({ page }) => {
    await openMockedAdmin(page, `#${tabId}`);
    await expect(page.locator(`.tab-content[id="${tabId}"]`)).toBeVisible();
    if (tabId === 'tab-stats') {
      await expect(page.locator('#tab-attendance-menu > .tab-btn')).toHaveClass(/active/);
    }
  });
}

for (const complaint of [
  { label: 'Teacher complaints', role: 'teacher', subject: 'Teacher Fixture Complaint' },
  { label: 'Student complaints', role: 'student', subject: 'Student Fixture Complaint' }
]) {
  test(`${complaint.label} opens the complaints panel and applies its role filter`, async ({ page }) => {
    const consoleErrors = await openMockedAdmin(page);
    const menu = page.locator('#tab-complaints-menu');
    await menu.locator(':scope > button').click();
    await menu.locator('.nav-dropdown-item', { hasText: complaint.label }).click();

    await expect(page.locator('.tab-content[id="tab-complaints"]')).toBeVisible();
    await expect(page.locator('#complaintRoleFilter')).toHaveValue(complaint.role);
    await expect(page.locator('#complaintsTableBody tr')).toHaveCount(1);
    await expect(page.locator('#complaintsTableBody tr').first()).toContainText(complaint.subject);
    expect(consoleErrors).toEqual([]);
  });
}

test('mobile menu closes on outside tap after repeated setup', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openMockedAdmin(page);
  await page.evaluate(() => {
    setupSectionTabs();
    setupSectionTabs();
  });

  const shell = page.locator('#eyeShell');
  const sidebar = page.locator('#eyeSidebar');
  const toggle = page.locator('#eyeSidebarToggleBtn');
  await toggle.click();
  await expect(shell).toHaveClass(/mobile-drawer-open/);
  await expect(sidebar).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  await page.mouse.click(350, 760);
  await expect(shell).not.toHaveClass(/mobile-drawer-open/);
});

test('mobile Attendance dropdown keeps its submenu tappable', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openMockedAdmin(page);
  const shell = page.locator('#eyeShell');
  const toggle = page.locator('#eyeSidebarToggleBtn');
  const attendanceMenu = page.locator('#tab-attendance-menu');

  await toggle.click();
  await expect(shell).toHaveClass(/mobile-drawer-open/);
  await attendanceMenu.locator(':scope > .tab-btn').click();
  await expect(attendanceMenu.locator(':scope > .tab-btn')).toHaveAttribute('aria-expanded', 'true');
  await expect(attendanceMenu.locator('.nav-dropdown-item')).toHaveCount(3);
  await expect(attendanceMenu.locator('.nav-dropdown-item').first()).toBeVisible();
  const statsItem = attendanceMenu.locator('.nav-dropdown-item[data-section="tab-stats"]');
  await page.locator('#tabNav').evaluate(nav => { nav.scrollTop = nav.scrollHeight; });
  await statsItem.scrollIntoViewIfNeeded();
  await statsItem.click();
  await expect(page.locator('.tab-content[id="tab-attendance"]')).not.toBeVisible();
  await expect(page.locator('.tab-content[id="tab-stats"]')).toBeVisible();
});

test('Generate Time Table opens the served TT2 page and loads its assets', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('auth_token', 'test-token'));
  const consoleErrors = await openMockedAdmin(page);
  const navigationResponse = page.waitForNavigation();
  const scriptResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/tt2/app.js');
  const configResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/tt2/config/defaults.js');
  const styleResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/tt2/style.css');
  const designTokensResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/design-tokens.css');
  const metaResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/tt2/meta');
  const listResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/tt2/timetables');
  const timetableRequests = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/tt2/')) timetableRequests.push(request);
  });

  const automatedMenu = page.locator('#tab-academics-menu');
  await automatedMenu.locator(':scope > .tab-btn').click();
  await automatedMenu.getByRole('menuitem', { name: /Generate Time Table/ }).click();
  const response = await navigationResponse;
  expect(response.status()).toBe(200);
  await expect(page).toHaveURL(`${baseUrl}/tt2/`);
  await expect(page.locator('#screen-list')).toBeVisible();
  await expect(page.locator('.hero')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('#btn-new')).toHaveCSS('background-color', 'rgb(17, 17, 17)');

  expect((await scriptResponse).status()).toBe(200);
  expect((await configResponse).status()).toBe(200);
  expect((await styleResponse).status()).toBe(200);
  expect((await designTokensResponse).status()).toBe(200);
  expect((await metaResponse).status()).toBe(200);
  expect((await listResponse).status()).toBe(200);
  expect(timetableRequests.length).toBeGreaterThanOrEqual(2);
  for (const request of timetableRequests) {
    expect(request.headers().authorization).toBe('Bearer test-token');
  }
  await page.locator('[data-theme-toggle]').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.hero')).toHaveCSS('background-color', 'rgb(31, 31, 28)');
  await page.locator('#tab-overview-btn').click();
  await expect(page).toHaveURL(`${baseUrl}/admin.html#tab-overview`);
  expect(consoleErrors).toEqual([]);
});

test('TT2 shows a locked state when timetable access is disabled', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('auth_token', 'test-token'));
  const consoleErrors = await openMockedAdmin(page);
  await page.route('**/api/tt2/meta', route => route.fulfill({
    status: 403,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'This feature is not enabled for your academy.' })
  }));
  await page.goto(`${baseUrl}/tt2/`);
  await expect(page.locator('#screen-error')).toBeVisible();
  await expect(page.locator('#boot-error-title')).toHaveText('Timetable Builder is locked');
  await expect(page.locator('#boot-error-message')).toContainText('Ask an administrator');
  await expect(page.locator('#btn-retry')).toBeHidden();
  await page.locator('#tab-overview-btn').click();
  await expect(page).toHaveURL(`${baseUrl}/admin.html#tab-overview`);
  expect(consoleErrors.filter(error => !error.includes('status of 403'))).toEqual([]);
});

test('shared sidebar stays complete and marks the active subpage across admin destinations', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'test-token');
    localStorage.setItem('eye-sidebar-expanded', 'false');
  });
  const consoleErrors = await openMockedAdmin(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/voucher-generator.html#pending`);

  const sidebar = page.locator('#eyeSidebar');
  const rows = sidebar.locator('.tab-btn');
  await expect(rows).toHaveCount(9);
  await expect(sidebar.locator('#railAvatar')).toHaveText('FA');
  await expect(sidebar.locator('#tab-fees-menu')).toHaveClass(/open/);
  await expect(sidebar.locator('.nav-dropdown-item.active .nav-dropdown-title')).toHaveText('Pending');

  const collapsedIconXs = await rows.evaluateAll(elements => elements.map(element =>
    element.querySelector(':scope > .nav-ico, :scope > i')?.getBoundingClientRect().x
  ));
  expect(Math.max(...collapsedIconXs) - Math.min(...collapsedIconXs)).toBeLessThan(1);

  const collapsedWidth = (await sidebar.boundingBox()).width;
  await sidebar.hover();
  await expect(sidebar).toHaveClass(/rail-open/);
  await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(264);
  await page.mouse.move(700, 400);
  await expect(sidebar).not.toHaveClass(/rail-open/);
  await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(collapsedWidth);

  await sidebar.locator('[data-sidebar-toggle]').click();
  await expect(sidebar).toHaveClass(/rail-open/);
  await expect(sidebar.locator('[data-sidebar-toggle]')).toHaveAttribute('aria-expanded', 'true');
  const expandedIconXs = await rows.evaluateAll(elements => elements.map(element =>
    element.querySelector(':scope > .nav-ico:not(.nav-arrow), :scope > i')?.getBoundingClientRect().x
  ));
  expect(Math.max(...expandedIconXs) - Math.min(...expandedIconXs)).toBeLessThan(1);
  const sidebarBox = await sidebar.boundingBox();
  const pageContentBox = await page.locator('.vg-main').boundingBox();
  expect(pageContentBox.x).toBeLessThan(sidebarBox.x + sidebarBox.width);
  const clippedLabels = await rows.locator(':scope > span').evaluateAll(labels =>
    labels.filter(label => label.scrollWidth > label.clientWidth).map(label => label.textContent)
  );
  expect(clippedLabels).toEqual([]);

  const expandedWidth = (await sidebar.boundingBox()).width;
  const feesMenu = sidebar.locator('#tab-fees-menu');
  await feesMenu.locator(':scope > .tab-btn').click();
  await feesMenu.locator(':scope > .tab-btn').click();
  await expect(feesMenu.locator('.nav-dropdown-item').first()).toBeVisible();
  expect((await sidebar.boundingBox()).width).toBe(expandedWidth);

  await page.goto(`${baseUrl}/voucher-generator.html#generate`);
  await expect(sidebar).toHaveClass(/rail-open/);
  await expect(sidebar.locator('.nav-dropdown-item.active .nav-dropdown-title')).toHaveText('Fee vouchers');
  await page.locator('.vg-main .tab-btn[data-tab="pending"]').click();
  await expect(sidebar.locator('.nav-dropdown-item.active .nav-dropdown-title')).toHaveText('Pending');

  const linkedRoutes = [
    { path: '/finance-overview.html', item: 'Finance Overview', parent: '#tab-fees-menu' },
    { path: '/finance-expenses.html', item: 'Expenses', parent: '#tab-fees-menu' },
    { path: '/finance-payroll.html', item: 'Payroll', parent: '#tab-staff-menu' },
    { path: '/datesheet.html', item: 'Generate Date Sheet', parent: '#tab-exams-menu' },
    { path: '/tt2/', item: 'Generate Time Table', parent: '#tab-academics-menu' },
    { path: '/fees.html', item: 'Fee Center & Ledger', parent: '#tab-fees-menu' }
  ];
  for (const route of linkedRoutes) {
    await page.goto(`${baseUrl}${route.path}`);
    await expect(page.locator('#eyeSidebar .nav-dropdown-item.active .nav-dropdown-title')).toHaveText(route.item);
    await expect(page.locator(route.parent)).toHaveClass(/open/);
  }
  expect(consoleErrors).toEqual([]);
});

test('small laptop sidebar stays icon-only until explicitly expanded', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  const consoleErrors = await openMockedAdmin(page);
  const sidebar = page.locator('#eyeSidebar');
  const menuToggle = sidebar.locator('[data-sidebar-toggle]');
  const main = page.locator('.eye-main-shell');

  await expect(sidebar).not.toHaveClass(/rail-open/);
  expect((await sidebar.boundingBox()).width).toBe(76);
  expect(await main.evaluate(element => element.getBoundingClientRect().left))
    .toBe((await sidebar.boundingBox()).x + 88);
  await expect(sidebar.locator('#tab-fees-menu > .tab-btn > span')).toBeHidden();

  const mainBeforeExpand = await main.boundingBox();
  await menuToggle.click();
  await expect(sidebar).toHaveClass(/rail-open/);
  await expect.poll(async () => (await sidebar.boundingBox()).width).toBe(264);
  expect(await main.boundingBox()).toEqual(mainBeforeExpand);
  const expandedWidth = (await sidebar.boundingBox()).width;
  const feesMenu = sidebar.locator('#tab-fees-menu');
  await feesMenu.locator(':scope > .tab-btn').click();
  await expect(feesMenu.locator('.nav-dropdown-item').first()).toBeVisible();
  expect((await sidebar.boundingBox()).width).toBe(expandedWidth);
  await page.reload();
  await expect(sidebar).toHaveClass(/rail-open/);
  await menuToggle.click();
  await expect(sidebar).not.toHaveClass(/rail-open/);
  await page.mouse.move(900, 400);
  await page.reload();
  await expect(sidebar).not.toHaveClass(/rail-open/);
  expect(consoleErrors).toEqual([]);
});

test('sidebar and dashboard scroll independently without chaining', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 480 });
  await openMockedAdmin(page);

  const sidebar = page.locator('#eyeSidebar');
  const nav = page.locator('#tabNavInner');
  const main = page.locator('.eye-main-shell');
  await expect.poll(() => nav.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
  await expect.poll(() => main.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);

  const mainScrollStart = await main.evaluate(element => element.scrollTop);
  const documentScrollStart = await page.evaluate(() => document.documentElement.scrollTop);
  const navBox = await nav.boundingBox();
  await page.mouse.move(navBox.x + navBox.width / 2, navBox.y + navBox.height / 2);
  await page.mouse.wheel(0, 320);
  await expect.poll(() => nav.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await main.evaluate(element => element.scrollTop)).toBe(mainScrollStart);
  expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(documentScrollStart);

  const navScrollTop = await nav.evaluate(element => element.scrollTop);
  await page.mouse.move(900, 400);
  await page.mouse.wheel(0, 320);
  await expect.poll(() => main.evaluate(element => element.scrollTop)).toBeGreaterThan(mainScrollStart);
  expect(await nav.evaluate(element => element.scrollTop)).toBe(navScrollTop);
  expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(documentScrollStart);
  await expect(sidebar).not.toHaveClass(/rail-open/);
});

test('shared sidebar uses a backdrop drawer on narrow voucher screens', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('auth_token', 'test-token'));
  const consoleErrors = await openMockedAdmin(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/voucher-generator.html#generate`);

  const shell = page.locator('.vg-shell');
  const sidebar = page.locator('#eyeSidebar');
  const toggle = page.locator('.vg-topbar .eye-hamburger-btn');
  await expect(toggle).toBeVisible();
  expect(await sidebar.evaluate(element => element.getBoundingClientRect().right)).toBeLessThan(0);

  await toggle.click();
  await expect(shell).toHaveClass(/mobile-drawer-open/);
  await expect.poll(() => sidebar.evaluate(element => element.getBoundingClientRect().left)).toBeGreaterThanOrEqual(0);
  await sidebar.locator('#tab-fees-menu > .tab-btn').click();
  await expect(sidebar.locator('#tab-fees-menu .nav-dropdown-item').first()).toBeVisible();
  await sidebar.locator('[data-sidebar-close]').click();
  await expect(shell).not.toHaveClass(/mobile-drawer-open/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  expect(consoleErrors).toEqual([]);
});
