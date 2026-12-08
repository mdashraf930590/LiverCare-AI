import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Bot,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  FileSearch,
  FileText,
  FolderKanban,
  HeartPulse,
  LayoutDashboard,
  Microscope,
  PhoneForwarded,
  ScrollText,
  Settings,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react';

export interface NavItemConfig {
  label: string;
  path: string;
  icon: LucideIcon;
  section: 'Clinical Care' | 'Specialised Workflows' | 'Knowledge & Docs' | 'Governance & Admin';
  requiredPermission?: string;
}

export const NAV_ITEMS: NavItemConfig[] = [
  {
    label: 'Overview Dashboard',
    path: '/dashboard',
    icon: LayoutDashboard,
    section: 'Clinical Care',
  },
  {
    label: 'AI Command Centre',
    path: '/ai-command-centre',
    icon: Bot,
    section: 'Clinical Care',
    requiredPermission: 'agents:invoke',
  },
  {
    label: 'Clinical Records',
    path: '/clinical-records',
    icon: ClipboardList,
    section: 'Clinical Care',
  },
  {
    label: 'Patient 360°',
    path: '/patient-360',
    icon: HeartPulse,
    section: 'Clinical Care',
  },
  {
    label: 'Liver Transplant',
    path: '/transplant',
    icon: Activity,
    section: 'Specialised Workflows',
    requiredPermission: 'transplant:read',
  },
  {
    label: 'Biopsy Intelligence',
    path: '/biopsy',
    icon: Microscope,
    section: 'Specialised Workflows',
    requiredPermission: 'biopsy:read',
  },
  {
    label: 'Endoscopy Management',
    path: '/endoscopy',
    icon: Stethoscope,
    section: 'Specialised Workflows',
    requiredPermission: 'endoscopy:read',
  },
  {
    label: 'OPD Scheduling',
    path: '/opd-scheduling',
    icon: CalendarClock,
    section: 'Specialised Workflows',
    requiredPermission: 'opd:read',
  },
  {
    label: 'Patient Follow-up',
    path: '/follow-up',
    icon: PhoneForwarded,
    section: 'Specialised Workflows',
    requiredPermission: 'followup:read',
  },
  {
    label: 'Medical Knowledge Base',
    path: '/knowledge-base',
    icon: FileSearch,
    section: 'Knowledge & Docs',
    requiredPermission: 'knowledge:read',
  },
  {
    label: 'Document Management',
    path: '/documents',
    icon: FileText,
    section: 'Knowledge & Docs',
    requiredPermission: 'documents:read',
  },
  {
    label: 'Agent Activity Monitor',
    path: '/agent-monitor',
    icon: FolderKanban,
    section: 'Governance & Admin',
    requiredPermission: 'agents:invoke',
  },
  {
    label: 'Approval Centre',
    path: '/approvals',
    icon: CheckSquare,
    section: 'Governance & Admin',
    requiredPermission: 'approvals:read',
  },
  {
    label: 'Audit Logs',
    path: '/audit-logs',
    icon: ScrollText,
    section: 'Governance & Admin',
    requiredPermission: 'audit:read',
  },
  {
    label: 'User Management',
    path: '/users',
    icon: Users,
    section: 'Governance & Admin',
    requiredPermission: 'users:manage',
  },
  {
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    section: 'Governance & Admin',
  },
];

export const ROLE_BADGE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin',
  doctor: 'Hepatologist',
  surgeon: 'Transplant Surgeon',
  transplant_coordinator: 'Tx Coordinator',
  nurse: 'Liver ICU Nurse',
  pathology_staff: 'Pathology Staff',
  endoscopy_staff: 'Endoscopy Staff',
  opd_staff: 'OPD Staff',
  researcher: 'Researcher (De-ID)',
};

export const BRAND_ICON = ShieldCheck;
