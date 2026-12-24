(function () {
  'use strict';

  var EXPANDED_KEY = 'eye-sidebar-expanded';
  var OPEN_MENU_KEY = 'eye-sidebar-open-menu';
  var schoolName = '';

  function sidebarMarkup() {
    return [
      '<aside class="eye-sidebar" id="eyeSidebar" aria-label="Primary navigation">',
      '  <div class="eye-sidebar-brand">',
      '    <div class="eye-brand-logo" id="sidebarBrandLogo">KA</div>',
      '    <div class="eye-brand-text">',
      '      <div class="eye-brand-name" id="sidebarSchoolName">khattack academy</div>',
      '      <div class="eye-brand-sub">School Management</div>',
      '    </div>',
      '    <button type="button" class="eye-sidebar-toggle" data-sidebar-toggle aria-label="Expand navigation" aria-controls="eyeSidebar" aria-expanded="false" title="Expand navigation">',
      '      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
      '    </button>',
      '    <button type="button" class="eye-sidebar-close" data-sidebar-close aria-label="Close navigation">×</button>',
      '  </div>',
      '  <nav class="tab-nav" id="tabNav" aria-label="Primary sections">',
      '    <div class="tab-nav-inner" id="tabNavInner"></div>',
      '  </nav>',
      '  <div class="eye-rail-account">',
      '    <button type="button" class="eye-rail-avatar-btn" id="railAvatarBtn" title="Account menu" aria-label="Account menu">',
      '      <span id="railAvatar">AD</span>',
      '    </button>',
      '    <div class="eye-rail-menu" id="railAccountMenu" role="menu">',
      '      <div class="eye-rail-menu-head">',
      '        <div class="eye-rail-menu-name" id="railMenuName">Admin</div>',
      '        <div class="eye-rail-menu-role" id="railMenuRole">Administrator</div>',
      '        <div class="eye-rail-menu-meta" id="railMenuMeta"></div>',
      '      </div>',
      '      <a class="eye-profile-menu-item" href="' + dashboardHref + '"><i class="fas fa-gauge-high" aria-hidden="true"></i><span>Dashboard</span></a>',
      '      <button type="button" class="eye-profile-menu-item eye-profile-menu-item--danger" data-sidebar-logout><i class="fas fa-sign-out-alt" aria-hidden="true"></i><span>Log out</span></button>',
      '    </div>',
      '  </div>',
      '</aside>'
    ].join('');
  }

  function getStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      console.warn('Sidebar preference could not be read:', error);
      return null;
    }
  }

  function setStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.warn('Sidebar preference could not be saved:', error);
    }
  }

  // Account names are stored with an optional parenthetical note (e.g.
  // "hammad (web designer)"). The menu shows the person's name only.
  function displayName(name) {
    var raw = String(name || '').trim();
    var clean = raw.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    return clean || raw;
  }

  function initials(name) {
    var parts = displayName(name || 'Admin').split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map(function (part) { return part.charAt(0).toUpperCase(); }).join('') || 'AD';
  }

  function setIdentity(user) {
    var name = displayName(user && user.name);
    if (!name) return;
    var avatar = document.getElementById('railAvatar');
    var menuName = document.getElementById('railMenuName');
    var menuRole = document.getElementById('railMenuRole');
    if (avatar) avatar.textContent = initials(name);
    if (menuName) menuName.textContent = name;
    if (menuRole) {
      var roles = { super_admin: 'Super administrator', admin: 'Administrator', coordinator: 'Coordinator' };
      menuRole.textContent = roles[user.role] || 'Administrator';
    }
  }

  function setSchoolName(name) {
    var school = String(name || '').trim();
    schoolName = school;
    if (!school) return;
    var nameElement = document.getElementById('sidebarSchoolName');
    var logoElement = document.getElementById('sidebarBrandLogo');
    if (nameElement) nameElement.textContent = schoolName;
    if (logoElement) logoElement.textContent = initials(schoolName);
  }

  async function loadIdentity() {
    var token = getStorage('auth_token');
    var headers = token ? { Authorization: 'Bearer ' + token } : {};
    var response = await fetch('/api/auth/me', { credentials: 'same-origin', headers: headers });
    if (response.status === 401) return;
    if (!response.ok) throw new Error('Sidebar identity request returned ' + response.status);
    var user = await response.json();
    if (user.token) setStorage('auth_token', user.token);
    setIdentity(user);
  }

  function pagePath() {
    return window.location.pathname.replace(/\/+$/, '') || '/';
  }

  function routeActiveLink(container) {
    var currentPath = pagePath();
    var currentHash = window.location.hash;
    container.querySelectorAll('.active').forEach(function (link) {
      link.classList.remove('active');
    });
    container.querySelectorAll('[aria-current="page"]').forEach(function (link) {
      link.removeAttribute('aria-current');
    });
    container.querySelectorAll('.nav-tab-item.open, .nav-tab-item.active').forEach(function (item) {
      item.classList.remove('open', 'active');
      var button = item.querySelector(':scope > .tab-btn');
      if (button) button.setAttribute('aria-expanded', 'false');
    });
    var links = Array.from(container.querySelectorAll('.tab-btn[href], .nav-dropdown-item[href]'));
    var active = links.find(function (link) {
      var target;
      try {
        target = new URL(link.getAttribute('href'), window.location.href);
      } catch (error) {
        return false;
      }
      return target.pathname.replace(/\/+$/, '') === currentPath &&
        (target.hash === currentHash ||
          (!currentHash && currentPath === '/admin.html' && target.hash === '#tab-overview'));
    });

    if (!active && currentPath === '/voucher-generator.html') {
      active = links.find(function (link) {
        return link.getAttribute('href') === '/voucher-generator.html#generate';
      });
    }
    if (!active && currentPath === '/fees.html') {
      active = links.find(function (link) {
        return link.textContent.indexOf('Fee Center & Ledger') !== -1;
      });
    }

    if (active) {
      active.classList.add('active');
      active.setAttribute('aria-current', 'page');
      var parent = active.closest('.nav-tab-item');
      if (parent) {
        parent.classList.add('open', 'active');
        var button = parent.querySelector(':scope > .tab-btn');
        if (button) button.setAttribute('aria-expanded', 'true');
        setStorage(OPEN_MENU_KEY, parent.id);
      }
      return;
    }

    var savedMenu = getStorage(OPEN_MENU_KEY);
    var savedParent = savedMenu && document.getElementById(savedMenu);
    if (savedParent && container.contains(savedParent)) {
      savedParent.classList.add('open');
      var savedButton = savedParent.querySelector(':scope > .tab-btn');
      if (savedButton) savedButton.setAttribute('aria-expanded', 'true');
    }
  }

  function rewriteAdminAnchors(container) {
    if (pagePath() === '/admin.html') return;
    container.querySelectorAll('a[href^="#tab-"]').forEach(function (link) {
      link.setAttribute('href', '/admin.html' + link.getAttribute('href'));
    });
  }

  function currentPageLabel(container) {
    var active = container && container.querySelector('.tab-btn.active span, .nav-dropdown-item.active span');
    var label = active ? active.textContent.trim() : '';
    if (!label) label = (document.title || '').replace(/\s*[|\-–]\s*The Eye.*$/i, '').trim();
    return label;
  }

  function updateAccountMeta(container) {
    var meta = document.getElementById('railMenuMeta');
    if (!meta) return;
    var parts = [];
    if (schoolName) parts.push(schoolName);
    var page = currentPageLabel(container);
    if (page) parts.push(page);
    meta.textContent = parts.length ? parts.join(' · ') : 'Signed in';
  }

  function setDrawerOpen(shell, open, toggle) {
    shell.classList.toggle('mobile-drawer-open', open);
    if (toggle) {
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    }
  }

  function bindSidebar(sidebar, container) {
    var shell = sidebar.closest('.eye-shell, .vg-shell, .finance-shell, .ds-shell, .fees-shell');
    if (!shell) return;

    var toggle = shell.querySelector('.eye-hamburger-btn');
    if (!toggle) {
      var header = shell.querySelector('header') || shell.querySelector('main') || shell;
      toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'eye-hamburger-btn sidebar-mobile-toggle';
      toggle.setAttribute('aria-label', 'Open navigation');
      toggle.setAttribute('aria-controls', 'eyeSidebar');
      toggle.innerHTML = '<i class="fas fa-bars" aria-hidden="true"></i>';
      header.insertBefore(toggle, header.firstChild);
    }

    if (toggle && !toggle.dataset.sidebarBound) {
      toggle.dataset.sidebarBound = 'true';
      toggle.setAttribute('aria-controls', 'eyeSidebar');
      toggle.addEventListener('click', function (event) {
        event.stopPropagation();
        setDrawerOpen(shell, !shell.classList.contains('mobile-drawer-open'), toggle);
      });
    }

    var sidebarToggle = sidebar.querySelector('[data-sidebar-toggle]');
    var desktopRail = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1024px)');
    var manuallyExpanded = getStorage(EXPANDED_KEY) === 'true';
    var suppressHover = false;

    function updateSidebarToggle() {
      if (!sidebarToggle) return;
      var expanded = sidebar.classList.contains('rail-open');
      sidebarToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      var label = manuallyExpanded ? 'Collapse navigation' :
        (expanded ? 'Keep navigation expanded' : 'Expand navigation');
      sidebarToggle.setAttribute('aria-label', label);
      sidebarToggle.title = label;
    }

    sidebar.classList.toggle('rail-open', manuallyExpanded);
    updateSidebarToggle();

    sidebar.addEventListener('pointerenter', function (event) {
      if (event.pointerType === 'touch' || !desktopRail.matches || manuallyExpanded || suppressHover) return;
      sidebar.classList.add('rail-open');
      updateSidebarToggle();
    });

    sidebar.addEventListener('pointerleave', function (event) {
      if (event.pointerType === 'touch' || !desktopRail.matches) return;
      suppressHover = false;
      if (!manuallyExpanded) sidebar.classList.remove('rail-open');
      updateSidebarToggle();
    });

    sidebar.addEventListener('focusin', function () {
      if (desktopRail.matches && !manuallyExpanded && !suppressHover) {
        sidebar.classList.add('rail-open');
        updateSidebarToggle();
      }
    });

    sidebar.addEventListener('focusout', function (event) {
      if (event.relatedTarget && sidebar.contains(event.relatedTarget)) return;
      if (desktopRail.matches && !manuallyExpanded) {
        sidebar.classList.remove('rail-open');
        updateSidebarToggle();
      }
    });

    sidebar.addEventListener('wheel', function (event) {
      if (!container.contains(event.target)) return;
      var delta = event.deltaY;
      if (event.deltaMode === 1) delta *= 16;
      if (event.deltaMode === 2) delta *= container.clientHeight;
      var maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
      event.preventDefault();
      container.scrollTop = Math.max(0, Math.min(maxScrollTop, container.scrollTop + delta));
    }, { passive: false });

    if (sidebarToggle) {
      sidebarToggle.addEventListener('click', function () {
        manuallyExpanded = !manuallyExpanded;
        suppressHover = !manuallyExpanded;
        sidebar.classList.toggle('rail-open', manuallyExpanded);
        setStorage(EXPANDED_KEY, manuallyExpanded ? 'true' : 'false');
        updateSidebarToggle();
      });
    }

    var closeButton = sidebar.querySelector('[data-sidebar-close]');
    if (closeButton) {
      closeButton.addEventListener('click', function () { setDrawerOpen(shell, false, toggle); });
    }

    var avatarButton = sidebar.querySelector('#railAvatarBtn');
    var accountMenu = sidebar.querySelector('#railAccountMenu');
    if (avatarButton && accountMenu) {
      avatarButton.addEventListener('click', function (event) {
        event.stopPropagation();
        var opening = !accountMenu.classList.contains('open');
        accountMenu.classList.toggle('open');
        if (opening) updateAccountMeta(container);
      });
      document.addEventListener('click', function (event) {
        if (!accountMenu.contains(event.target) && !avatarButton.contains(event.target)) {
          accountMenu.classList.remove('open');
        }
      });
    }

    var logoutButton = sidebar.querySelector('[data-sidebar-logout]');
    if (logoutButton) {
      logoutButton.addEventListener('click', function () {
        if (typeof window.handleLogout === 'function') {
          window.handleLogout();
          return;
        }
        localStorage.removeItem('auth_token');
        window.location.assign('/index.html');
      });
    }

    sidebar.addEventListener('click', function (event) {
      var parent = event.target.closest('.nav-tab-item');
      if (parent) setStorage(OPEN_MENU_KEY, parent.id);
    }, true);

    container.addEventListener('click', function () {
      window.setTimeout(function () {
        var openMenu = container.querySelector('.nav-tab-item.open');
        if (openMenu) setStorage(OPEN_MENU_KEY, openMenu.id);
      }, 0);
    });

    document.addEventListener('click', function (event) {
      if (shell.classList.contains('mobile-drawer-open') &&
          !sidebar.contains(event.target) &&
          !(toggle && toggle.contains(event.target))) {
        setDrawerOpen(shell, false, toggle);
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && shell.classList.contains('mobile-drawer-open')) {
        setDrawerOpen(shell, false, toggle);
        if (toggle) toggle.focus();
      }
    });

  }

  function mountSidebar() {
    var placeholder = document.querySelector('[data-shared-sidebar]');
    if (!placeholder) return;
    var role = placeholder.getAttribute('data-sidebar-role') || 'admin';
    placeholder.outerHTML = sidebarMarkup(role);

    var sidebar = document.getElementById('eyeSidebar');
    var container = document.getElementById('tabNavInner');
    if (!sidebar || !container) throw new Error('Shared sidebar mount failed.');
    if (typeof window.initSharedNav !== 'function') throw new Error('Shared navigation renderer is not loaded.');

    window.initSharedNav(role);
    if (role === 'admin') rewriteAdminAnchors(container);
    routeActiveLink(container);
    window.addEventListener('hashchange', function () {
      routeActiveLink(container);
    });
    bindSidebar(sidebar, container);
    loadIdentity().catch(function (error) {
      console.warn('Sidebar identity could not be loaded:', error);
    });
  }

  window.setSharedSidebarIdentity = setIdentity;
  window.setSharedSidebarSchool = setSchoolName;
  mountSidebar();
})();
