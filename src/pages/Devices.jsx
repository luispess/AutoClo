import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import {
  PHONE_DIRECTORIES,
  checkPhoneStoragePermissions,
  createPhoneFolder,
  deletePhoneEntry,
  executePhoneBridgeJob,
  isNativeAndroid,
  listPhoneDir,
  readPhoneFile,
  requestPhoneStoragePermissions,
  writePhoneFile,
} from '../utils/mobileFilesystem.js';

export default function Devices() {
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const nativeAndroid = isNativeAndroid();
  const [permStatus, setPermStatus] = useState(null);
  const [directory, setDirectory] = useState(PHONE_DIRECTORIES[0].value);
  const [currentPath, setCurrentPath] = useState('');
  const [entries, setEntries] = useState([]);
  const [fsLoading, setFsLoading] = useState(false);

  const [newFolderName, setNewFolderName] = useState('');
  const [fileForm, setFileForm] = useState({ name: '', content: '' });
  const [selectedFile, setSelectedFile] = useState(null);
  const [editContent, setEditContent] = useState('');

  const [bridgeDeviceName, setBridgeDeviceName] = useState('meu-celular');
  const [bridgeToken, setBridgeToken] = useState('');
  const [bridgeActive, setBridgeActive] = useState(false);
  const [bridgeLog, setBridgeLog] = useState('');
  const bridgeTimerRef = useRef(null);

  const [confirmState, setConfirmState] = useState({
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Confirmar',
    danger: false,
    action: null,
  });
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      setJobs(await api.deviceJobs.list());
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshPermissionsAndDir = useCallback(async (targetPath = currentPath, dir = directory) => {
    try {
      const st = await checkPhoneStoragePermissions();
      setPermStatus(st);
      if (st.native) {
        setFsLoading(true);
        const list = await listPhoneDir(dir, targetPath);
        setEntries(list);
      }
    } catch (err) {
      setError(err);
    } finally {
      setFsLoading(false);
    }
  }, [currentPath, directory]);

  useEffect(() => {
    loadJobs();
    refreshPermissionsAndDir('', PHONE_DIRECTORIES[0].value);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!bridgeActive) {
      if (bridgeTimerRef.current) {
        clearInterval(bridgeTimerRef.current);
        bridgeTimerRef.current = null;
      }
      return undefined;
    }

    let running = false;
    bridgeTimerRef.current = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        const { job } = await api.deviceJobs.claimNext(bridgeDeviceName, bridgeToken);
        if (job) {
          setBridgeLog(`Executando ${job.action} em ${job.resource_key}...`);
          try {
            const result = await executePhoneBridgeJob(directory, job);
            await api.deviceJobs.submitResult(job.id, true, result, bridgeToken);
            setBridgeLog(`Concluído: ${job.action} ${job.resource_key}`);
            await Promise.all([loadJobs(), refreshPermissionsAndDir(currentPath, directory)]);
          } catch (jobErr) {
            await api.deviceJobs.submitResult(job.id, false, { error: jobErr.message }, bridgeToken);
            setBridgeLog(`Erro no job: ${jobErr.message}`);
          }
        }
      } catch (err) {
        setBridgeLog(`Falha no bridge: ${err.message}`);
      } finally {
        running = false;
      }
    }, 2500);

    return () => {
      if (bridgeTimerRef.current) clearInterval(bridgeTimerRef.current);
    };
  }, [bridgeActive, bridgeDeviceName, bridgeToken, directory, currentPath, loadJobs, refreshPermissionsAndDir]);

  async function handleRequestPermission() {
    setError(null);
    try {
      const st = await requestPhoneStoragePermissions();
      setPermStatus({ ...st, native: true });
      await refreshPermissionsAndDir(currentPath, directory);
    } catch (err) {
      setError(err);
    }
  }

  async function handleCreateFolder(e) {
    e.preventDefault();
    setError(null);
    try {
      const target = currentPath ? `${currentPath}/${newFolderName}` : newFolderName;
      await createPhoneFolder(directory, target);
      setNewFolderName('');
      await refreshPermissionsAndDir(currentPath, directory);
    } catch (err) {
      setError(err);
    }
  }

  async function handleCreateFile(e) {
    e.preventDefault();
    setError(null);
    try {
      const target = currentPath ? `${currentPath}/${fileForm.name}` : fileForm.name;
      await writePhoneFile(directory, target, fileForm.content);
      setFileForm({ name: '', content: '' });
      await refreshPermissionsAndDir(currentPath, directory);
    } catch (err) {
      setError(err);
    }
  }

  async function handleOpenEntry(entry) {
    const nextPath = currentPath ? `${currentPath}/${entry.name}` : entry.name;
    if (entry.type === 'directory') {
      setCurrentPath(nextPath);
      setSelectedFile(null);
      await refreshPermissionsAndDir(nextPath, directory);
      return;
    }
    setError(null);
    try {
      const content = await readPhoneFile(directory, nextPath);
      setSelectedFile({ ...entry, fullPath: nextPath });
      setEditContent(content);
    } catch (err) {
      setError(err);
    }
  }

  function requestOverwriteConfirmation() {
    if (!selectedFile) return;
    setConfirmState({
      open: true,
      title: 'Salvar alteração no celular',
      message: `Deseja sobrescrever o arquivo "${selectedFile.fullPath}" no aparelho?`,
      confirmLabel: 'Salvar',
      danger: false,
      action: async () => {
        await writePhoneFile(directory, selectedFile.fullPath, editContent);
        await refreshPermissionsAndDir(currentPath, directory);
      },
    });
  }

  function requestDeleteConfirmation(entry) {
    const targetPath = currentPath ? `${currentPath}/${entry.name}` : entry.name;
    const isDir = entry.type === 'directory';
    setConfirmState({
      open: true,
      title: isDir ? 'Excluir pasta do celular' : 'Excluir arquivo do celular',
      message: `Tem certeza que deseja excluir "${targetPath}" do armazenamento do celular?`,
      confirmLabel: 'Excluir',
      danger: true,
      action: async () => {
        await deletePhoneEntry(directory, targetPath, isDir);
        if (selectedFile?.fullPath === targetPath) setSelectedFile(null);
        await refreshPermissionsAndDir(currentPath, directory);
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
      <h2>Dispositivos (computador / celular)</h2>
      <p className="muted">
        Gerencie pastas e arquivos locais diretamente no APK Android (com permissões de armazenamento) ou execute o bridge de dispositivo para agentes com o conector <code>device_bridge</code>.
      </p>
      <ErrorBox error={error} />

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Permissão &amp; Pastas no Celular (Android APK)</h3>
          <span className={`badge ${nativeAndroid ? (permStatus?.publicStorage === 'granted' ? 'ok' : 'waiting_input') : 'pending'}`}>
            {nativeAndroid
              ? `Storage: ${permStatus?.publicStorage || 'verificar'}`
              : 'Navegador web (instale o APK para acesso nativo)'}
          </span>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          O projeto Android em <code>android/</code> já inclui <code>READ_EXTERNAL_STORAGE</code>, <code>WRITE_EXTERNAL_STORAGE</code>, <code>MANAGE_EXTERNAL_STORAGE</code> e permissões de mídia. Para gerar o arquivo <code>.apk</code> instalável, execute o workflow <strong>Build Android APK</strong> no GitHub Actions ou rode <code>npm run cap:sync</code> + <code>./android/gradlew assembleDebug</code> em uma máquina com Java 21 + Android SDK.
        </p>

        {nativeAndroid && (
          <>
            <div className="row btn-row-mobile" style={{ marginBottom: 14 }}>
              <button type="button" onClick={handleRequestPermission}>
                Conceder permissão de pastas e arquivos
              </button>
              <select
                value={directory}
                onChange={(e) => {
                  const nextDir = e.target.value;
                  setDirectory(nextDir);
                  setCurrentPath('');
                  setSelectedFile(null);
                  refreshPermissionsAndDir('', nextDir);
                }}
              >
                {PHONE_DIRECTORIES.map((d) => (
                  <option key={d.id} value={d.value}>{d.label}</option>
                ))}
              </select>
            </div>

            <div className="grid-2" style={{ marginBottom: 14 }}>
              <form className="col" onSubmit={handleCreateFolder}>
                <label>Nova pasta em /{currentPath}</label>
                <div className="row">
                  <input
                    style={{ flex: 1 }}
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="nome-da-pasta"
                    required
                  />
                  <button type="submit" className="secondary">Criar pasta</button>
                </div>
              </form>

              <form className="col" onSubmit={handleCreateFile}>
                <label>Novo arquivo em /{currentPath}</label>
                <div className="row">
                  <input
                    style={{ flex: 1 }}
                    value={fileForm.name}
                    onChange={(e) => setFileForm({ ...fileForm, name: e.target.value })}
                    placeholder="notas.txt"
                    required
                  />
                  <button type="submit">Criar arquivo</button>
                </div>
                <textarea
                  value={fileForm.content}
                  onChange={(e) => setFileForm({ ...fileForm, content: e.target.value })}
                  placeholder="Conteúdo do arquivo..."
                />
              </form>
            </div>

            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <span className="muted">Pasta atual: <code>/{currentPath}</code></span>
              <div className="row">
                {currentPath && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      const up = currentPath.includes('/') ? currentPath.split('/').slice(0, -1).join('/') : '';
                      setCurrentPath(up);
                      refreshPermissionsAndDir(up, directory);
                    }}
                  >
                    ← Voltar pasta
                  </button>
                )}
                <button
                  type="button"
                  className="secondary"
                  disabled={fsLoading}
                  onClick={() => refreshPermissionsAndDir(currentPath, directory)}
                >
                  {fsLoading ? 'Atualizando...' : 'Atualizar'}
                </button>
              </div>
            </div>

            {entries.length === 0 ? (
              <p className="muted">Pasta vazia.</p>
            ) : (
              <div className="table-wrap">
                <table className="responsive-table">
                  <thead><tr><th>Nome</th><th>Tipo</th><th></th></tr></thead>
                  <tbody>
                    {entries.map((entry) => (
                      <tr key={entry.name}>
                        <td data-label="Nome" className="resource-cell">{entry.name}</td>
                        <td data-label="Tipo"><code>{entry.type}</code></td>
                        <td className="td-actions">
                          <div className="row btn-row-mobile" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="secondary" onClick={() => handleOpenEntry(entry)}>
                              {entry.type === 'directory' ? 'Abrir' : 'Ler / Editar'}
                            </button>
                            <button type="button" className="danger" onClick={() => requestDeleteConfirmation(entry)}>
                              Excluir
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {selectedFile && (
              <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong>Editando: <code>{selectedFile.fullPath}</code></strong>
                  <button type="button" className="secondary" onClick={() => setSelectedFile(null)}>Fechar</button>
                </div>
                <textarea rows={6} value={editContent} onChange={(e) => setEditContent(e.target.value)} />
                <button type="button" style={{ marginTop: 8 }} onClick={requestOverwriteConfirmation}>
                  Salvar alterações no celular
                </button>
              </div>
            )}

            <div style={{ marginTop: 18, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <h4 style={{ margin: '0 0 8px' }}>Bridge automático no celular (device_bridge)</h4>
              <div className="grid-2" style={{ marginBottom: 10 }}>
                <div className="col">
                  <label>Nome do dispositivo</label>
                  <input value={bridgeDeviceName} onChange={(e) => setBridgeDeviceName(e.target.value)} />
                </div>
                <div className="col">
                  <label>DEVICE_BRIDGE_TOKEN</label>
                  <input
                    type="password"
                    value={bridgeToken}
                    onChange={(e) => setBridgeToken(e.target.value)}
                    placeholder="token configurado no backend"
                  />
                </div>
              </div>
              <div className="row">
                <button
                  type="button"
                  className={bridgeActive ? 'danger' : undefined}
                  onClick={() => setBridgeActive((v) => !v)}
                >
                  {bridgeActive ? 'Parar bridge neste celular' : 'Iniciar bridge neste celular'}
                </button>
                {bridgeLog && <span className="muted">{bridgeLog}</span>}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Jobs recentes</h3>
          <button className="secondary" onClick={loadJobs}>Atualizar</button>
        </div>
        {loading ? <p className="muted">Carregando...</p> : jobs.length === 0 ? <p className="muted">Nenhum job ainda.</p> : (
          <div className="table-wrap">
            <table className="responsive-table">
              <thead><tr><th>Dispositivo</th><th>Ação</th><th>Recurso</th><th>Status</th><th>Criado em</th></tr></thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td data-label="Dispositivo">{j.device_name}</td>
                    <td data-label="Ação">{j.action}</td>
                    <td data-label="Recurso" className="resource-cell">{j.resource_key}</td>
                    <td data-label="Status"><StatusBadge status={j.status} /></td>
                    <td data-label="Criado em">{new Date(j.created_at).toLocaleString('pt-BR')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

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
