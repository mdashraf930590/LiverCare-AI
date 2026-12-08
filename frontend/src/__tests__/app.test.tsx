import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LabTrendChart } from '../components/clinical/LabTrendChart';
import { SyntheticBanner } from '../components/ui/FeedbackStates';
import { LoginPage } from '../pages/LoginPage';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';

describe('LiverCare AI Frontend Components', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            enabled: true,
            accounts: [
              {
                email: 'doctor@livercare.demo',
                full_name: 'Dr. Kavita Rao',
                role_name: 'doctor',
                role_display_name: 'Hepatologist / Physician',
                department: 'hepatology',
                designation: 'Consultant',
              },
            ],
          }),
      })
    );
  });

  it('renders SyntheticBanner with clear demonstration warning', () => {
    render(<SyntheticBanner />);
    expect(screen.getByText(/Synthetic Demonstration Dataset/i)).toBeInTheDocument();
  });

  it('renders LabTrendChart for longitudinal liver biomarker values', () => {
    render(
      <LabTrendChart
        trend={{
          parameter_code: 'BILIRUBIN',
          parameter_name: 'Total Bilirubin',
          unit: 'mg/dL',
          reference_low: 0.2,
          reference_high: 1.2,
          latest_value: 4.9,
          previous_value: 4.2,
          delta: 0.7,
          latest_flag: 'high',
          latest_collected_at: '2026-12-07T00:00:00Z',
          points: [
            {
              collected_at: '2026-10-10T00:00:00Z',
              value_numeric: 3.4,
              abnormal_flag: 'high',
              source_system: 'SYNTHETIC_LIS',
            },
            {
              collected_at: '2026-12-07T00:00:00Z',
              value_numeric: 4.9,
              abnormal_flag: 'high',
              source_system: 'SYNTHETIC_LIS',
            },
          ],
        }}
      />
    );
    expect(screen.getByText('Total Bilirubin')).toBeInTheDocument();
    expect(screen.getByText('4.9 mg/dL')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Longitudinal trend for Total Bilirubin/i })).toBeInTheDocument();
  });

  it('renders LoginPage with email/password inputs and synthetic role selector', async () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );
    expect(screen.getByLabelText(/Hospital Email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password$/i)).toBeInTheDocument();
    expect(await screen.findByText('Hepatologist / Physician')).toBeInTheDocument();
  });
});
