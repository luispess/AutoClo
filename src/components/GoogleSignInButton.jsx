import Icon from './Icon.jsx';

export default function GoogleSignInButton({ onClick, disabled = false, loading = false }) {
  return (
    <button
      type="button"
      className="btn google"
      onClick={onClick}
      disabled={disabled || loading}
    >
      {loading ? <span className="spin" /> : <Icon name="google" size="sm" />}
      <span>{loading ? 'Conectando...' : 'Sign in with Google'}</span>
    </button>
  );
}
