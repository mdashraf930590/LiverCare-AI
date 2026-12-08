import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Shield, UserPlus } from 'lucide-react';
import { ApiError, usersApi } from '../api/client';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { ErrorBanner, SkeletonGrid } from '../components/ui/FeedbackStates';
import { useToast } from '../context/ToastContext';
import type { RoleSummary, UserProfile } from '../types';

export function UserManagementPage() {
  const { addToast } = useToast();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<UserProfile | null>(null);
  const [form, setForm] = useState({
    email: '',
    full_name: '',
    password: 'LiverCare@2026',
    role_name: 'doctor',
    department: 'hepatology',
    designation: '',
  });

  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (createOpen && !el.open) el.showModal();
    else if (!createOpen && el.open) el.close();
  }, [createOpen]);

  const loadData = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([usersApi.list(), usersApi.roles()])
      .then(([u, r]) => {
        setUsers(u);
        setRoles(r);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load RBAC users.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await usersApi.create(form);
      addToast('Staff account created with RBAC role', 'success');
      setCreateOpen(false);
      setForm({ ...form, email: '', full_name: '', designation: '' });
      loadData();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Could not create user', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    try {
      await usersApi.update(toggleTarget.id, { is_active: !toggleTarget.is_active });
      addToast(
        `${toggleTarget.full_name} ${toggleTarget.is_active ? 'deactivated' : 'activated'}`,
        'success'
      );
      setToggleTarget(null);
      loadData();
    } catch (err) {
      addToast(err instanceof ApiError ? err.message : 'Update failed', 'error');
    }
  };

  const columns: ColumnDef<UserProfile>[] = [
    {
      key: 'user',
      header: 'Hospital Staff',
      render: (u) => (
        <div>
          <p className="font-semibold text-slate-900">{u.full_name}</p>
          <p className="font-mono-clinical text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => <Badge tone="info">{u.role_display_name}</Badge>,
    },
    {
      key: 'dept',
      header: 'Department',
      render: (u) => (
        <span className="text-xs capitalize text-slate-700">{u.department.replaceAll('_', ' ')}</span>
      ),
    },
    {
      key: 'perms',
      header: 'Permissions',
      render: (u) => <span className="text-xs text-slate-600">{u.permissions.length} grants</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <Badge tone={u.is_active ? 'success' : 'critical'}>
          {u.is_active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Governance',
      align: 'right',
      render: (u) => (
        <Button size="sm" variant="secondary" onClick={() => setToggleTarget(u)}>
          {u.is_active ? 'Deactivate' : 'Activate'}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">User &amp; RBAC Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Backend-enforced least-privilege access across 9 hospital clinical &amp; research roles.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4" />
          Provision Staff User
        </Button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <SkeletonGrid count={4} />
      ) : (
        <>
          <Card>
            <DataTable
              caption="Hospital users and assigned RBAC roles"
              columns={columns}
              rows={users}
              rowKey={(u) => u.id}
            />
          </Card>

          <Card>
            <CardHeader
              title="Least-Privilege Role Permission Matrix"
              subtitle="Auditable permissions enforced on every REST endpoint and AI agent tool"
            />
            <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
              {roles.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{r.display_name}</h3>
                    <Shield className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{r.description}</p>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {r.permissions.slice(0, 8).map((p) => (
                      <span
                        key={p}
                        className="rounded bg-slate-100 px-1.5 py-0.5 font-mono-clinical text-[10px] text-slate-700"
                      >
                        {p}
                      </span>
                    ))}
                    {r.permissions.length > 8 && (
                      <span className="text-[10px] font-medium text-blue-700">
                        +{r.permissions.length - 8} more
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onCancel={(e) => {
          e.preventDefault();
          setCreateOpen(false);
        }}
      >
        <form onSubmit={handleCreateUser} className="p-6 space-y-4">
          <h1 id={titleId} className="text-lg font-bold text-slate-900">
            Provision Staff Account
          </h1>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="u-name" className="block text-xs font-medium text-slate-700">
                Full Name
              </label>
              <input
                id="u-name"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="u-email" className="block text-xs font-medium text-slate-700">
                Email
              </label>
              <input
                id="u-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="u-role" className="block text-xs font-medium text-slate-700">
                Role
              </label>
              <select
                id="u-role"
                value={form.role_name}
                onChange={(e) => setForm({ ...form, role_name: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              >
                {roles.map((r) => (
                  <option key={r.name} value={r.name}>
                    {r.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="u-dept" className="block text-xs font-medium text-slate-700">
                Department
              </label>
              <input
                id="u-dept"
                required
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create User
            </Button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={`${toggleTarget?.is_active ? 'Deactivate' : 'Activate'} staff account?`}
        description={`Confirm status change for ${toggleTarget?.full_name} (${toggleTarget?.email}).`}
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Activate'}
        destructive={Boolean(toggleTarget?.is_active)}
        onCancel={() => setToggleTarget(null)}
        onConfirm={handleConfirmToggle}
      />
    </div>
  );
}
