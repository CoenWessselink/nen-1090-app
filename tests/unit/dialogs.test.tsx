import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Modal } from '@/components/overlays/Modal';
import { ConfirmDialog } from '@/components/confirm-dialog/ConfirmDialog';
function Host() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open formulier</button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Gegevens wijzigen"
      >
        <input aria-label="Naam" />
        <button>Opslaan</button>
      </Modal>
    </>
  );
}
describe('dialog keyboard and failed confirmation', () => {
  it('keeps an already selected field focused when the opening frame runs late', async () => {
    let openingFrame: FrameRequestCallback | undefined;
    const frame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        openingFrame = callback;
        return 1;
      });
    const cancel = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => undefined);
    const mounted = render(
      <Modal open onClose={vi.fn()} title="Direct invoeren">
        <input aria-label="Naam" />
      </Modal>,
    );
    try {
      const input = screen.getByRole('textbox', { name: 'Naam' });
      input.focus();
      expect(openingFrame).toBeDefined();
      openingFrame?.(0);
      expect(input).toHaveFocus();
      await userEvent.setup().keyboard('Behoud de volledige naam');
      expect(input).toHaveValue('Behoud de volledige naam');
    } finally {
      mounted.unmount();
      frame.mockRestore();
      cancel.mockRestore();
    }
  });
  it('does not redirect input to the opener when focus has already moved outside the closing dialog', async () => {
    const user = userEvent.setup();
    const view = (open: boolean) => (
      <>
        <input aria-label="Projectnaam" defaultValue="Ongewijzigd" />
        <input aria-label="Opdrachtgever" />
        <Modal open={open} onClose={vi.fn()} title="Invoer verlaten?" />
      </>
    );
    const mounted = render(view(false));
    const project = screen.getByLabelText('Projectnaam');
    const customer = screen.getByLabelText('Opdrachtgever');
    project.focus();
    mounted.rerender(view(true));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sluiten' })).toHaveFocus());
    // Simulate a user choosing the next input before the passive cleanup runs.
    customer.focus();
    mounted.rerender(view(false));
    expect(customer).toHaveFocus();
    await user.keyboard('Example');
    expect(customer).toHaveValue('Example');
    expect(project).toHaveValue('Ongewijzigd');
  });
  it('labels the modal, traps tab and restores focus after Escape', async () => {
    const user = userEvent.setup();
    render(<Host />);
    const opener = screen.getByRole('button', { name: 'Open formulier' });
    await user.click(opener);
    expect(
      await screen.findByRole('dialog', { name: 'Gegevens wijzigen' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sluiten' })).toHaveFocus(),
    );
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Opslaan' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
  it('prevents duplicate submission and retains a failed action for retry', async () => {
    const user = userEvent.setup();
    let reject!: (e: Error) => void;
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((_, r) => {
          reject = r;
        }),
    );
    const close = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Verwijderen"
        description="Dit item verwijderen?"
        confirmLabel="Verwijderen"
        onConfirm={onConfirm}
        onClose={close}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Verwijderen' }));
    expect(screen.getByRole('button', { name: 'Bezig…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annuleren' })).toBeDisabled();
    reject(new Error('Er is nog een verwijzing naar dit item.'));
    expect(
      await screen.findByText('Er is nog een verwijzing naar dit item.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Verwijderen' })).toBeEnabled();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });
});
