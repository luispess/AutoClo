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
    <div className="dlg" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <div className="box">
        <h4 id="confirm-dialog-title">{title}</h4>
        <p>{message}</p>
        <div className="row">
          <button type="button" className="btn ghost sm" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn sm ${danger ? 'danger' : 'pri'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? <span className="spin" /> : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
