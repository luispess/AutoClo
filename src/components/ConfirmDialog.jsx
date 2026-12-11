export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <div className="modal-card">
        <h3 id="confirm-dialog-title" style={{ marginTop: 0, marginBottom: 8 }}>
          {title}
        </h3>
        <p className="muted" style={{ marginTop: 0, marginBottom: 16 }}>
          {message}
        </p>
        <div className="row btn-row-mobile" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'danger' : undefined}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Executando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
