import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { ToastProvider } from '../../components/ui';
import { AdminSettingsPage, AdminReportsPage } from './AdminPages';
import { AdminBackupsPage } from './AdminBackupsPage';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPage(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin settings page', () => {
  test('shows the stored settings and tracks unsaved changes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/v1/admin/settings')) {
          return jsonResponse({
            settings: {
              institutionName: 'Ghana Communication Technology University',
              supportEmail: 'support@example.edu.gh',
              remindersPaused: false,
              allowStudentOfficerSelection: true,
            },
          });
        }
        return jsonResponse({});
      }),
    );

    const user = userEvent.setup();
    renderPage(<AdminSettingsPage />);

    expect(
      await screen.findByDisplayValue('Ghana Communication Technology University'),
    ).toBeInTheDocument();
    expect(screen.getByText('Up to date')).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: /pause reminders/i }));
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByText('Up to date')).toBeInTheDocument();
  });
});

describe('admin reports page', () => {
  test('selects a dataset and a file format', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/v1/departments')) return jsonResponse({ items: [] });
        if (url.includes('/api/v1/academic-periods')) {
          return jsonResponse({ items: [], current: null });
        }
        return jsonResponse({});
      }),
    );

    const user = userEvent.setup();
    renderPage(<AdminReportsPage />);

    expect(screen.getByRole('radio', { name: /Tickets/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await user.click(screen.getByRole('radio', { name: /Audit trail/ }));
    expect(screen.getByRole('radio', { name: /Audit trail/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await user.click(screen.getByRole('button', { name: /JSON/ }));
    expect(screen.getByRole('button', { name: /JSON/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

describe('admin backups page', () => {
  test('lists stored backups and opens the restore dialog', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/v1/admin/backups/status')) {
          return jsonResponse({ restoreInProgress: false });
        }
        if (url.includes('/api/v1/admin/backups')) {
          return jsonResponse({
            backups: [
              {
                id: 'backup-1',
                filename: 'campus-resolve-2026-12-22.tar.gz',
                sizeBytes: 1_048_576,
                createdAt: '2026-12-22T10:00:00.000Z',
                createdBy: 'Platform Super Administrator',
                tables: 20,
                rows: 1234,
                attachments: 5,
                missingAttachments: 0,
              },
            ],
          });
        }
        return jsonResponse({});
      }),
    );

    const user = userEvent.setup();
    renderPage(<AdminBackupsPage />);

    expect(await screen.findByText('campus-resolve-2026-12-22.tar.gz')).toBeInTheDocument();
    expect(screen.getByText(/1[, ]234 rows/)).toBeInTheDocument();
    expect(screen.getAllByText('1.0 MB').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Restore' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Drop the archive here/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Restore now/ })).toBeDisabled();
  });
});
