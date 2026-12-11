import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import {
  getGoogleDriveAccessToken,
  getGoogleDriveUser,
  googleDriveLogout,
  googleDriveSignIn,
  initGoogleDriveAuth,
} from '../auth/googleDriveAuth.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import GoogleSignInButton from '../components/GoogleSignInButton.jsx';

export default function Drive() {
  const [needsAuth, setNeedsAuth] = useState(!getGoogleDriveAccessToken());
  const [user, setUser] = useState(getGoogleDriveUser());
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [files, setFiles] = useState([]);
  const [search, setSearch] = useState('');
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [error, setError] = useState(null);

  const [createForm, setCreateForm] = useState({ name: '', isFolder: false, content: '' });
  const [creating, setCreating] = useState(false);

  const [preview, setPreview] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [confirmState, setConfirmState] = useState({
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Confirmar',
    danger: false,
    action: null,
  });
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadFiles = useCallback(async (q = search) => {
    if (!getGoogleDriveAccessToken()) return;
    setLoadingFiles(true);
    setError(null);
    try {
      const res = await api.drive.list(q);
      setFiles(Array.isArray(res.files) ? res.files : []);
    } catch (err) {
      if (err.status === 401) {
        setNeedsAuth(true);
      }
      setError(err);
    } finally {
      setLoadingFiles(false);
    }
  }, [search]);

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      (signedUser) => {
        setUser(signedUser);
        setNeedsAuth(false);
      },
      () => {
        setNeedsAuth(true);
      }
    );
    if (getGoogleDriveAccessToken()) {
      setNeedsAuth(false);
      loadFiles('');
    }
    return () => unsub();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleLogin() {
    setIsLoggingIn(true);
    setError(null);
    try {
      const res = await googleDriveSignIn();
      if (res) {
        setUser(res.user);
        setNeedsAuth(false);
        await loadFiles(search);
      }
    } catch (err) {
      setError(err);
    } finally {
      setIsLoggingIn(false);
    }
  }

  async function handleLogout() {
    setError(null);
    await googleDriveLogout();
    setUser(null);
    setNeedsAuth(true);
    setFiles([]);
    setPreview(null);
  }

  async function handleSearch(e) {
    e.preventDefault();
    await loadFiles(search);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await api.drive.create({
        name: createForm.name,
        isFolder: createForm.isFolder,
        content: createForm.content,
        mimeType: 'text/plain',
      });
      setCreateForm({ name: '', isFolder: false, content: '' });
      await loadFiles(search);
    } catch (err) {
      setError(err);
    } finally {
      setCreating(false);
    }
  }

  async function handleRead(file) {
    setBusyId(file.id);
    setError(null);
    try {
      const data = await api.drive.read(file.id);
      setPreview({ file, content: data.content ?? '' });
      setEditContent(data.content ?? '');
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  function requestModifyConfirmation() {
    if (!preview?.file) return;
    const targetFile = preview.file;
    setConfirmState({
      open: true,
      title: 'Confirmar atualização no Google Drive',
      message: `Deseja sobrescrever o conteúdo do arquivo "${targetFile.name}" no Google Drive?`,
      confirmLabel: 'Atualizar arquivo',
      danger: false,
      action: async () => {
        await api.drive.modify(targetFile.id, {
          content: editContent,
          mimeType: 'text/plain',
        });
        setPreview({ file: targetFile, content: editContent });
        await loadFiles(search);
      },
    });
  }

  function requestTrashConfirmation(file) {
    setConfirmState({
      open: true,
      title: 'Mover arquivo para a lixeira',
      message: `Tem certeza que deseja mover "${file.name}" para a lixeira do Google Drive?`,
      confirmLabel: 'Mover para lixeira',
      danger: true,
      action: async () => {
        await api.drive.trash(file.id);
        if (preview?.file?.id === file.id) {
          setPreview(null);
        }
        await loadFiles(search);
      },
    });
  }

  async function runConfirmedAction() {
    if (!confirmState.action) return;
    setConfirmBusy(true);
    setError(null);
    try {
      await confirmState.action();
      setConfirmState((s) => ({ ...s, open: false, action: null }));
    } catch (err) {
      setError(err);
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <div>
      <div className="subnav-tabs" aria-label="Alternar armazenamento">
        <Link to="/storage" className="subnav-tab">Neon &amp; R2 Storage</Link>
        <Link to="/drive" className="subnav-tab active">Google Drive</Link>
      </div>

      <h2>Google Drive</h2>
      <p className="muted">
        Conecte sua conta Google para listar, ler, criar, editar e mover arquivos para a lixeira, além de liberar acesso ao conector <code>google_drive</code> para seus agentes.
      </p>
      <ErrorBox error={error} />

      <div className="card">
        {needsAuth ? (
          <div className="col" style={{ gap: 12, alignItems: 'flex-start' }}>
            <div className="row" style={{ justifyContent: 'space-between', width: '100%' }}>
              <h3 style={{ margin: 0 }}>Autenticação Google</h3>
              <span className="badge waiting_input">Não conectado</span>
            </div>
            <p className="muted" style={{ margin: 0 }}>
              Faça login com o Google para conceder permissão de acesso aos seus arquivos do Google Drive nesta sessão.
            </p>
            <GoogleSignInButton onClick={handleLogin} loading={isLoggingIn} />
          </div>
        ) : (
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="row" style={{ gap: 10 }}>
              {user?.photoURL && (
                <img
                  src={user.photoURL}
                  alt={user.displayName || user.email || 'Google'}
                  referrerPolicy="no-referrer"
                  style={{ width: 36, height: 36, borderRadius: '50%', border: '1px solid var(--border)' }}
                />
              )}
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{user?.displayName || 'Conta Google conectada'}</div>
                <div className="muted">{user?.email || 'Token ativo na sessão atual'}</div>
              </div>
            </div>
            <div className="row">
              <span className="badge ok">Drive conectado</span>
              <button type="button" className="danger" onClick={handleLogout}>
                Sair do Google
              </button>
            </div>
          </div>
        )}
      </div>

      {!needsAuth && (
        <>
          <form className="card" onSubmit={handleCreate}>
            <h3 style={{ marginTop: 0 }}>Criar arquivo ou pasta no Google Drive</h3>
            <div className="grid-2" style={{ marginBottom: 12 }}>
              <div className="col">
                <label>Nome</label>
                <input
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="ex: resumo-projeto.txt"
                  required
                />
              </div>
              <div className="col" style={{ justifyContent: 'flex-end' }}>
                <label className="row" style={{ gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={createForm.isFolder}
                    onChange={(e) => setCreateForm({ ...createForm, isFolder: e.target.checked })}
                  />
                  Criar como pasta
                </label>
              </div>
            </div>
            {!createForm.isFolder && (
              <div className="col" style={{ marginBottom: 14 }}>
                <label>Conteúdo inicial (texto)</label>
                <textarea
                  value={createForm.content}
                  onChange={(e) => setCreateForm({ ...createForm, content: e.target.value })}
                  placeholder="Conteúdo do arquivo..."
                />
              </div>
            )}
            <button type="submit" disabled={creating}>
              {creating ? 'Criando...' : createForm.isFolder ? 'Criar pasta' : 'Criar arquivo'}
            </button>
          </form>

          {preview && (
            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>Arquivo: <code>{preview.file.name}</code></h3>
                <button type="button" className="secondary" onClick={() => setPreview(null)}>
                  Fechar
                </button>
              </div>
              <p className="muted" style={{ marginTop: 0 }}>
                Tipo: <code>{preview.file.mimeType}</code>
              </p>
              {preview.file.mimeType?.startsWith('application/vnd.google-apps.') ? (
                <div className="msg-block">
                  <pre>{preview.content}</pre>
                </div>
              ) : (
                <>
                  <div className="col" style={{ marginBottom: 12 }}>
                    <label>Conteúdo (edite abaixo e confirme para sobrescrever no Drive)</label>
                    <textarea
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      rows={8}
                    />
                  </div>
                  <button type="button" onClick={requestModifyConfirmation}>
                    Salvar alterações no Drive
                  </button>
                </>
              )}
            </div>
          )}

          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Arquivos do Google Drive</h3>
              <button
                type="button"
                className="secondary"
                onClick={() => loadFiles(search)}
                disabled={loadingFiles}
              >
                {loadingFiles ? 'Atualizando...' : 'Atualizar'}
              </button>
            </div>

            <form className="row" onSubmit={handleSearch} style={{ marginBottom: 14 }}>
              <input
                style={{ flex: '1 1 220px' }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar arquivos por nome..."
              />
              <button type="submit" className="secondary" disabled={loadingFiles}>
                Buscar
              </button>
            </form>

            {files.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                Nenhum arquivo encontrado{search ? ` para "${search}"` : ''}.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>Nome</th>
                      <th>Tipo</th>
                      <th>Modificado em</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {files.map((file) => {
                      const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                      return (
                        <tr key={file.id}>
                          <td data-label="Nome" className="resource-cell">
                            {file.webViewLink ? (
                              <a className="link" href={file.webViewLink} target="_blank" rel="noreferrer">
                                {file.name}
                              </a>
                            ) : (
                              file.name
                            )}
                          </td>
                          <td data-label="Tipo">
                            <code>{isFolder ? 'pasta' : file.mimeType}</code>
                          </td>
                          <td data-label="Modificado em">
                            {file.modifiedTime ? new Date(file.modifiedTime).toLocaleString('pt-BR') : '—'}
                          </td>
                          <td className="td-actions">
                            <div className="row btn-row-mobile" style={{ justifyContent: 'flex-end' }}>
                              {!isFolder && (
                                <button
                                  type="button"
                                  className="secondary"
                                  disabled={busyId === file.id}
                                  onClick={() => handleRead(file)}
                                >
                                  Ler / Editar
                                </button>
                              )}
                              <button
                                type="button"
                                className="danger"
                                disabled={busyId === file.id}
                                onClick={() => requestTrashConfirmation(file)}
                              >
                                Lixeira
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        danger={confirmState.danger}
        busy={confirmBusy}
        onConfirm={runConfirmedAction}
        onCancel={() => setConfirmState((s) => ({ ...s, open: false, action: null }))}
      />
    </div>
  );
}
