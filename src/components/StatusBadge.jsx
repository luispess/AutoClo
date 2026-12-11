export default function StatusBadge({ status }) {
  if (!status) return null;
  const cls = `badge sm st-${status}${status === 'running' ? ' live' : ''}`;
  return <span className={cls}>{status}</span>;
}
