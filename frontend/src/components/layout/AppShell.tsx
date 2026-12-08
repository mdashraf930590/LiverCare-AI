import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bot,
  Building2,
  CalendarPlus,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  HeartHandshake,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { notificationsApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { HOSPITAL_DEPARTMENTS, useDepartment } from '../../context/DepartmentContext';
import { useToast } from '../../context/ToastContext';
import type { NotificationItem } from '../../types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { NAV_ITEMS, ROLE_BADGE_LABEL } from './navConfig';

const SECTIONS = [
  'Clinical Care',
  'Specialised Workflows',
  'Knowledge & Docs',
  'Governance & Admin',
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission } = useAuth();
  const { department, setDepartment } = useDepartment();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.requiredPermission || hasPermission(item.requiredPermission)
  );

  const fetchNotifications = () => {
    notificationsApi
      .list()
      .then(setNotifications)
      .catch(() => {});
  };

  useEffect(() => {
    fetchNotifications();
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    navigate(`/clinical-records?q=${encodeURIComponent(q)}`);
  };

  const handleMarkRead = async (n: NotificationItem) => {
    try {
      await notificationsApi.markRead(n.id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item))
      );
      setNotificationsOpen(false);
      navigate(n.link_path);
    } catch {
      addToast('Failed to update notification', 'error');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
      addToast('All notifications marked as read', 'success');
    } catch {
      addToast('Could not mark notifications read', 'error');
    }
  };

  const initials = (user?.full_name || 'LC')
    .replace(/^Dr\.\s+/i, '')
    .split(' ')
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  const renderNavLinks = (isMobile = false) => (
    <nav aria-label="Primary Clinical Navigation" className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
      {SECTIONS.map((section) => {
        const items = visibleNavItems.filter((i) => i.section === section);
        if (!items.length) return null;
        return (
          <div key={section}>
            {(!collapsed || isMobile) && (
              <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {section}
              </p>
            )}
            <ul className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const badgeCount =
                  item.path === '/approvals' && unreadCount > 0 ? unreadCount : 0;
                return (
                  <li key={item.path}>
                    <NavLink
                      to={item.path}
                      onClick={() => isMobile && setMobileMenuOpen(false)}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-all ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                            : 'text-slate-600 hover:bg-blue-50/70 hover:text-blue-700'
                        } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`
                      }
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                      </span>
                      {badgeCount > 0 && (!collapsed || isMobile) && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-500 px-1.5 text-[10px] font-bold text-white">
                          {badgeCount}
                        </span>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F8FC] text-slate-800">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:border-r lg:border-slate-200/80 lg:bg-white transition-all duration-200 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[248px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-4">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-2.5 overflow-hidden text-left"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-sm shadow-blue-600/25">
              <HeartHandshake className="h-5 w-5" aria-hidden="true" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">LiverCare AI</p>
                <p className="truncate text-[10px] font-medium text-slate-500">
                  LiverCare Clinical ERP
                </p>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavLinks(false)}

        {!collapsed && (
          <div className="p-3 space-y-2.5 border-t border-slate-100">
            <div className="rounded-2xl bg-gradient-to-br from-blue-50 to-sky-50 border border-blue-100 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-900">LiverCare AI Engine</span>
                <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  6 Agents
                </span>
              </div>
              <p className="mt-1 text-[10px] text-slate-600 leading-relaxed">
                LangGraph orchestration with Qdrant RAG &amp; mandatory clinician sign-off.
              </p>
              <button
                type="button"
                onClick={() => navigate('/ai-command-centre')}
                className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
              >
                <Sparkles className="h-3 w-3" /> Launch Command Centre
              </button>
            </div>
            <p className="px-1 text-[10px] text-slate-400">
              © 2026 LiverCare AI Clinical Suite
            </p>
          </div>
        )}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-2xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-100 px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
                  <HeartHandshake className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-sm font-bold text-slate-900">LiverCare AI</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <search className="hidden sm:block w-full max-w-md">
              <form onSubmit={handleGlobalSearch} className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search patients, MRNs, reports, appointments..."
                  aria-label="Global clinical search"
                  className="h-10 w-full rounded-full border border-slate-200 bg-slate-50/80 pl-10 pr-14 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
                />
                <kbd className="pointer-events-none absolute right-3 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono-clinical text-[10px] font-medium text-slate-400">
                  ⌘K
                </kbd>
              </form>
            </search>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Department Selector */}
            <div className="hidden xl:flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5">
              <Building2 className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
              <label htmlFor="dept-selector" className="sr-only">
                Select hospital department
              </label>
              <select
                id="dept-selector"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
              >
                {HOSPITAL_DEPARTMENTS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Circular Quick Action + Button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setQuickAddOpen((o) => !o)}
                aria-label="Quick clinical actions"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm shadow-blue-600/25 hover:bg-blue-700 transition-colors"
              >
                <Plus className="h-4.5 w-4.5" />
              </button>
              {quickAddOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl z-40 text-xs">
                  {hasPermission('agents:invoke') && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddOpen(false);
                        navigate('/ai-command-centre');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Bot className="h-4 w-4 text-blue-600" />
                      New AI Command Query
                    </button>
                  )}
                  {hasPermission('opd:write') && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddOpen(false);
                        navigate('/opd-scheduling');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <CalendarPlus className="h-4 w-4 text-emerald-600" />
                      Book OPD Appointment
                    </button>
                  )}
                  {hasPermission('patients:write') && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddOpen(false);
                        navigate('/clinical-records');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <UserPlus className="h-4 w-4 text-sky-600" />
                      Register Synthetic Patient
                    </button>
                  )}
                </div>
              )}
            </div>

            {hasPermission('agents:invoke') && (
              <button
                type="button"
                onClick={() => navigate('/ai-command-centre')}
                aria-label="Open AI Command Centre"
                title="AI Command Centre"
                className="hidden sm:flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              >
                <MessageSquare className="h-4 w-4" />
              </button>
            )}

            {/* Notification Centre */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen((o) => !o)}
                aria-label="Toggle notification centre"
                aria-expanded={notificationsOpen}
                className="relative flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-xl z-40">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <span className="text-sm font-semibold text-slate-900">
                      Clinical Notifications ({unreadCount})
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                      >
                        <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-500">
                        No notifications for your role.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleMarkRead(n)}
                          className={`w-full px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                            !n.is_read ? 'bg-blue-50/40' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                            <Badge
                              tone={
                                n.severity === 'critical'
                                  ? 'critical'
                                  : n.severity === 'warning'
                                  ? 'warning'
                                  : 'info'
                              }
                            >
                              {n.severity}
                            </Badge>
                          </div>
                          <p className="mt-1 text-xs text-slate-600 line-clamp-2">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile + Logout */}
            {user && (
              <div className="flex items-center gap-2.5 border-l border-slate-200 pl-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 text-xs font-bold text-white shadow-2xs">
                  {initials}
                </div>
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-semibold text-slate-900 leading-tight flex items-center gap-1">
                    {user.full_name}
                    <ChevronDown className="h-3 w-3 text-slate-400" />
                  </p>
                  <p className="text-[11px] text-slate-500 leading-tight">
                    {ROLE_BADGE_LABEL[user.role_name] || user.role_display_name}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setLogoutConfirmOpen(true)}
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4 text-slate-500" />
                </Button>
              </div>
            )}
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 sm:p-5 lg:p-6">
          <div className="mx-auto max-w-[1560px] space-y-5">{children}</div>
        </main>
      </div>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Sign out of LiverCare AI?"
        description="Your active clinical session token will be revoked immediately."
        confirmLabel="Sign out"
        destructive
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={async () => {
          setLogoutConfirmOpen(false);
          await logout();
          navigate('/login');
        }}
      />
    </div>
  );
}
