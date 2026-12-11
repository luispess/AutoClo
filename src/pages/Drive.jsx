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
import Icon from '../components/Icon.jsx';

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

  const loadFiles = useCallback(
    async (q = search) => {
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
    },
    [search]
  );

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
    <section className="view on">
      <div className="chips mt" aria-label="Alternar armazenamento">
        <Link to="/storage" className="chip">
          Neon &amp; R2 Storage
        </Link>
        <Link to="/drive" className="chip on">
          Google Drive
        </Link>
      </div>

      <div className="card">
        <div className="ct-row">
          <h3 className="ct">
            <Icon name="google" />
            Google Drive (OAuth)
          </h3>
          <span className={!needsAuth ? 'ok-t' : 'warn-t'}>
            {!needsAuth ? 'Drive conectado' : 'Não conectado'}
          </span>
        </div>
        <p className="sub">
          Conecte sua conta Google para listar, ler, criar, editar e mover arquivos para a lixeira, ou liberar acesso ao conector <code>google_drive</code>.
        </p>
        {needsAuth ? (
          <GoogleSignInButton onClick={handleLogin} loading={isLoggingIn} />
        ) : (
          <div className="ct-row">
            <div className="gh-user">
              {user?.photoURL ? (
                <img src={user.photoURL} alt={user.displayName || 'Google'} referrerPolicy="no-referrer" />
              ) : (
                <span className="avatar">
                  {(user?.displayName || user?.email || 'G')[0].toUpperCase()}
                </span>
              )}
              <div>
                <div style={{ fontWeight: 600 }}>{user?.displayName || 'Conta Google'}</div>
                <small style={{ color: 'var(--mute)' }}>{user?.email || 'Token ativo na sessão'}</small>
              </div>
            </div>
            <button type="button" className="btn danger sm" onClick={handleLogout}>
              Sair do Google
            </button>
          </div>
        )}
      </div>

      <ErrorBox error={error} />

      {!needsAuth && (
        <>
          <form className="card" onSubmit={handleCreate}>
            <h3 className="ct">
              <Icon name="plus" />
              Criar arquivo ou pasta no Drive
            </h3>
            <div className="stack mt">
              <div className="field">
                <label htmlFor="dr-name">Nome</label>
                <input
                  id="dr-name"
                  className="inp"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="ex: resumo-projeto.txt"
                  required
                />
              </div>
              <label className="chk">
                <input
                  type="checkbox"
                  checked={createForm.isFolder}
                  onChange={(e) => setCreateForm({ ...createForm, isFolder: e.target.checked })}
                />
                <i />
                Criar como pasta
              </label>
              {!createForm.isFolder && (
                <div className="field">
                  <label htmlFor="dr-content">Conteúdo inicial (texto)</label>
                  <textarea
                    id="dr-content"
                    className="inp"
                    value={createForm.content}
                    onChange={(e) => setCreateForm({ ...createForm, content: e.target.value })}
                    placeholder="Conteúdo do arquivo..."
                  />
                </div>
              )}
              <button type="submit" className="btn pri block" disabled={creating}>
                {creating ? <span className="spin" /> : createForm.isFolder ? 'Criar pasta' : 'Criar arquivo'}
              </button>
            </div>
          </form>

          {preview && (
            <div className="card">
              <div className="ct-row">
                <h3 className="ct">
                  <Icon name="file" />
                  {preview.file.name}
                </h3>
                <button type="button" className="btn ghost sm" onClick={() => setPreview(null)}>
                  Fechar
                </button>
              </div>
              <p className="sub">
                Tipo: <code>{preview.file.mimeType}</code>
              </p>
              {preview.file.mimeType?.startsWith('application/vnd.google-apps.') ? (
                <div className="term">{preview.content}</div>
              ) : (
                <div className="stack">
                  <div className="field">
                    <label>Conteúdo (edite e confirme para sobrescrever no Drive)</label>
                    <textarea
                      className="inp"
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      rows={8}
                    />
                  </div>
                  <button type="button" className="btn pri block" onClick={requestModifyConfirmation}>
                    Salvar alterações no Drive
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="ct-row mt2">
            <h4 className="h-label" style={{ margin: 0 }}>
              Arquivos do Google Drive
            </h4>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => loadFiles(search)}
              disabled={loadingFiles}
            >
              <Icon name="refresh" size="xs" />
              {loadingFiles ? '...' : 'Atualizar'}
            </button>
          </div>

          <form className="g2 mt" onSubmit={handleSearch}>
            <input
              className="inp"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar arquivos por nome..."
            />
            <button type="submit" className="btn ghost" disabled={loadingFiles}>
              Buscar
            </button>
          </form>

          {files.length === 0 ? (
            <div className="card">
              <div className="empty">
                <Icon name="folder" />
                <b>Nenhum arquivo encontrado</b>
                {search ? `Sem resultados para "${search}".` : 'Seu Google Drive está vazio.'}
              </div>
            </div>
          ) : (
            files.map((file) => {
              const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
              return (
                <div key={file.id} className="item">
                  <div className="ico">
                    <Icon name={isFolder ? 'folder' : 'file'} />
                  </div>
                  <div className="main">
                    <b>
                      {file.webViewLink ? (
                        <a href={file.webViewLink} target="_blank" rel="noreferrer">
                          {file.name}
                        </a>
                      ) : (
                        file.name
                      )}
                    </b>
                    <small>
                      {isFolder ? 'pasta' : file.mimeType}
                      {file.modifiedTime
                        ? ` · ${new Date(file.modifiedTime).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`
                        : ''}
                    </small>
                  </div>
                  <div className="end">
                    {!isFolder && (
                      <button
                        type="button"
                        className="btn ghost sm"
                        disabled={busyId === file.id}
                        onClick={() => handleRead(file)}
                      >
                        Editar
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn danger sm"
                      disabled={busyId === file.id}
                      onClick={() => requestTrashConfirmation(file)}
                      aria-label={`Mover ${file.name} para lixeira`}
                    >
                      <Icon name="trash" size="xs" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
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
    </section>
  );
}
