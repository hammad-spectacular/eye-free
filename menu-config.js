/**
 * Central Navigation Configuration for The Eye
 * Defines the tabs and sub-items for each portal role.
 * Short, simple labels and clear descriptions.
 */
var MENU_CONFIG = {
  admin: [
    {
      id: 'tab-overview-btn',
      label: 'Overview',
      icon: 'fa-house',
      href: '#tab-overview',
      dataSection: 'tab-overview',
      active: true
    },
    {
      id: 'tab-students-btn',
      label: 'Students',
      icon: 'fa-user-graduate',
      href: '#tab-students',
      dataSection: 'tab-students',
      dataFeatureKey: 'student_management'
    },
    {
      id: 'tab-academics-menu',
      label: 'Academics',
      icon: 'fa-book-open',
      activeSections: ['tab-classes', 'tab-announcements'],
      dropdown: [
        {
          label: 'Classes & Sections',
          desc: 'Manage classes and teacher assignments.',
          href: '#tab-classes',
          dataSection: 'tab-classes'
        },
        {
          label: 'Generate Time Table',
          desc: 'Coming soon — the weekly class timetable builder.',
          href: '/tt2/',
          dataFeatureKey: 'timetable'
        },
        {
          label: 'Announcements',
          desc: 'School-wide notices and updates.',
          href: '#tab-announcements',
          dataSection: 'tab-announcements'
        }
      ]
    },
    {
      id: 'tab-attendance-menu',
      label: 'Attendance',
      icon: 'fa-clipboard-list',
      href: '#tab-attendance',
      dataSection: 'tab-attendance',
      activeSections: ['tab-attendance', 'tab-qr-attendance'],
      dropdown: [
        {
          label: 'Attendance',
          desc: 'Mark and view attendance.',
          href: '#tab-attendance',
          dataSection: 'tab-attendance'
        },
        {
          label: 'QR Attendance',
          desc: 'QR-based staff attendance.',
          href: '#tab-qr-attendance',
          dataSection: 'tab-qr-attendance'
        }
      ]
    },
    {
      id: 'tab-fees-menu',
      label: 'Fees & Accounts',
      icon: 'fa-hand-holding-dollar',
      href: '#tab-fees',
      dataSection: 'tab-fees',
      dataFeatureKey: 'fees',
      activeSections: ['tab-fees'],
      dropdown: [
        {
          label: 'Fee Center & Ledger',
          desc: 'Fee structures, obligations and payments.',
          href: '#tab-fees',
          dataSection: 'tab-fees'
        },
        {
          label: 'Fee vouchers',
          desc: 'Generate and print fee vouchers.',
          href: '/voucher-generator.html#generate'
        },
        {
          label: 'Pending',
          desc: 'Review pending vouchers.',
          href: '/voucher-generator.html#pending'
        },
        {
          label: 'Collect Fee',
          desc: 'Take a fee payment and print the receipt.',
          href: '/voucher-generator.html#collect'
        },
        {
          label: 'Fee rules',
          desc: 'Manage voucher rules and settings.',
          href: '/voucher-generator.html#config'
        },
        {
          label: 'Finance Overview',
          desc: 'Review cash, income, and obligations.',
          href: '/finance-overview.html'
        },
        {
          label: 'Expenses',
          desc: 'Track bills, recurring costs, and estimates.',
          href: '/finance-expenses.html'
        }
      ]
    },
    {
      id: 'tab-staff-menu',
      label: 'Staff & Payroll',
      icon: 'fa-users',
      activeSections: ['tab-teachers', 'tab-coordinators'],
      dropdown: [
        {
          label: 'Teachers',
          desc: 'Manage teacher accounts.',
          href: '#tab-teachers',
          dataSection: 'tab-teachers',
          dataFeatureKey: 'teacher_management'
        },
        {
          label: 'Coordinators',
          desc: 'Manage coordinator accounts.',
          href: '#tab-coordinators',
          dataSection: 'tab-coordinators'
        },
        {
          label: 'Payroll',
          desc: 'Coming soon — staff payroll management.',
          href: '/finance-payroll.html'
        }
      ]
    },
    {
      id: 'tab-exams-menu',
      label: 'Exams & Results',
      icon: 'fa-calendar-check',
      dropdown: [
        {
          label: 'Generate Date Sheet',
          desc: 'Makes the exam dates for your classes.',
          href: '/datesheet.html'
        }
      ]
    },
    {
      id: 'tab-complaints-menu',
      label: 'Complaints',
      icon: 'fa-circle-exclamation',
      activeSections: ['tab-complaints'],
      dropdown: [
        {
          label: 'Teacher complaints',
          desc: 'Complaints submitted by teachers.',
          href: '#tab-complaints',
          dataSection: 'tab-complaints',
          dataRole: 'teacher'
        },
        {
          label: 'Student complaints',
          desc: 'Complaints submitted by students.',
          href: '#tab-complaints',
          dataSection: 'tab-complaints',
          dataRole: 'student'
        }
      ]
    },
    { id: 'branchesTabBtn', label: 'Branches', icon: 'fa-building', href: '#tab-branches', dataSection: 'tab-branches' }
  ],

  teacher: [
    { id: 'tab-attendance-btn', label: 'Attendance', icon: 'fa-clipboard-check', href: '#tab-attendance', dataSection: 'tab-attendance' },
    { id: 'tab-homework-btn', label: 'Homework', icon: 'fa-book', href: '#tab-homework', dataSection: 'tab-homework' },
    { id: 'tab-stats-btn', label: 'Stats', icon: 'fa-chart-bar', href: '#tab-stats', dataSection: 'tab-stats' },
    {
      id: 'tab-teacher-menu',
      label: 'More',
      icon: 'fa-ellipsis',
      dropdown: [
        {
          label: 'Announcements',
          desc: 'View school announcements.',
          href: '#tab-announcements',
          dataSection: 'tab-announcements'
        },
        {
          label: 'Complaint',
          desc: 'Submit a complaint.',
          href: '/complaint.html',
          dataSection: 'tab-complaint'
        }
      ]
    }
  ],

  student: [
    { id: 'tab-teacher-btn', label: 'Teacher', icon: 'fa-chalkboard-user', href: '#tab-teacher', dataSection: 'tab-teacher' },
    { id: 'tab-attendance-btn', label: 'Attendance', icon: 'fa-clipboard-check', href: '#tab-attendance', dataSection: 'tab-attendance' },
    { id: 'tab-homework-btn', label: 'Homework', icon: 'fa-book-open', href: '#tab-homework', dataSection: 'tab-homework' },
    { id: 'tab-fees-btn', label: 'Fees', icon: 'fa-hand-holding-dollar', href: '#tab-fees', dataSection: 'tab-fees' },
    {
      id: 'tab-student-menu',
      label: 'More',
      icon: 'fa-ellipsis',
      dropdown: [
        {
          label: 'Announcements',
          desc: 'View school announcements.',
          href: '#tab-announcements',
          dataSection: 'tab-announcements'
        },
        {
          label: 'Complaint',
          desc: 'Submit a complaint.',
          href: '/complaint.html',
          dataSection: 'tab-complaint'
        }
      ]
    }
  ],

  coordinator: [
    { id: 'navDashboard', label: 'Dashboard', desc: 'Overview of your school activities and shortcuts.', icon: 'fa-gauge-high', href: '#dashboard', action: "switchSubTab('dashboard')", active: true },
    { id: 'navMark', label: 'Take attendance', desc: 'Record and manage daily student attendance.', icon: 'fa-clipboard-check', href: '#mark', action: "switchSubTab('mark')" },
    { id: 'navRecords', label: 'Saved records', desc: 'Review and filter previously recorded attendance.', icon: 'fa-clock-rotate-left', href: '#records', action: "switchSubTab('records')" },
    { id: 'navAnnouncements', label: 'Announcements', desc: 'Create and manage school announcements.', icon: 'fa-bullhorn', href: '#announcements', action: "switchSubTab('announcements')" },
    { id: 'navProfile', label: 'Profile', desc: 'Manage your personal information and account security.', icon: 'fa-user', href: '#profile', action: "switchSubTab('profile')" }
  ]
};

if (typeof window !== 'undefined') {
  window.MENU_CONFIG = MENU_CONFIG;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = MENU_CONFIG;
}
