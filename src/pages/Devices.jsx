import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getConnection } from '../api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import Icon from '../components/Icon.jsx';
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
  const [apkStatus, setApkStatus] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copiedCmd, setCopiedCmd] = useState(false);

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

  const refreshPermissionsAndDir = useCallback(
    async (targetPath = currentPath, dir = directory) => {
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
    },
    [currentPath, directory]
  );

  useEffect(() => {
    loadJobs();
    refreshPermissionsAndDir('', PHONE_DIRECTORIES[0].value);
    api.android.apkStatus().then(setApkStatus).catch(() => setApkStatus(null));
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

  const baseUrl = (getConnection().hubUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://autoclo.vercel.app')).replace(/\/$/, '');
  const bridgeCmd = `HUB_URL=${baseUrl} \\\nDEVICE_BRIDGE_TOKEN=<token-do-dispositivo> \\\nDEVICE_NAME=meu-notebook \\\nROOT_DIR=~/autoclo-arquivos \\\nnode device-agent/local-bridge-example.js`;

  async function copyBridgeCommand() {
    try {
      await navigator.clipboard.writeText(bridgeCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      setCopiedCmd(false);
    }
  }

  return (
    <section className="view on">
      <div className="card">
        <div className="ct-row">
          <h3 className="ct">
            <Icon name="phone" />
            Dispositivos (Android APK &amp; Bridge)
          </h3>
          <span
            className={`badge sm ${
              nativeAndroid
                ? permStatus?.publicStorage === 'granted'
                  ? 'g'
                  : 'a'
                : 'st-pending'
            }`}
          >
            {nativeAndroid
              ? `Storage: ${permStatus?.publicStorage || 'verificar'}`
              : 'Navegador web'}
          </span>
        </div>
        <p className="sub">
          O aplicativo Android inclui <code>READ_EXTERNAL_STORAGE</code>,{' '}
          <code>WRITE_EXTERNAL_STORAGE</code> e <code>MANAGE_EXTERNAL_STORAGE</code> para ler, criar, modificar e excluir pastas no aparelho.
        </p>

        {apkStatus?.available && (
          <div style={{ marginBottom: 14 }}>
            <a
              href={`${baseUrl}${apkStatus.downloadPath}`}
              download={apkStatus.filename}
              className="btn pri block"
            >
              <Icon name="phone" size="sm" />
              Baixar APK Android
              {apkStatus.size ? ` (${(apkStatus.size / (1024 * 1024)).toFixed(1)} MB)` : ''}
            </a>
          </div>
        )}

        <div className="term">
          <button
            type="button"
            className="btn ghost sm copy"
            onClick={copyBridgeCommand}
            aria-label="Copiar comando do bridge"
          >
            <Icon name={copiedCmd ? 'check' : 'copy'} size="xs" />
          </button>
          {bridgeCmd}
        </div>
      </div>

      <ErrorBox error={error} />

      {nativeAndroid && (
        <div className="card">
          <div className="ct-row">
            <h3 className="ct">
              <Icon name="folder" />
              Pastas e Arquivos no Celular
            </h3>
            <button type="button" className="btn pri sm" onClick={handleRequestPermission}>
              Conceder permissão
            </button>
          </div>

          <div className="field mt">
            <label htmlFor="dev-dir">Diretório raiz</label>
            <select
              id="dev-dir"
              className="inp"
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
                <option key={d.id} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="g2 mt">
            <form className="stack" style={{ gap: 8 }} onSubmit={handleCreateFolder}>
              <label className="lbl">Nova pasta em /{currentPath}</label>
              <input
                className="inp"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="nome-da-pasta"
                required
              />
              <button type="submit" className="btn ghost sm">
                Criar pasta
              </button>
            </form>

            <form className="stack" style={{ gap: 8 }} onSubmit={handleCreateFile}>
              <label className="lbl">Novo arquivo em /{currentPath}</label>
              <input
                className="inp"
                value={fileForm.name}
                onChange={(e) => setFileForm({ ...fileForm, name: e.target.value })}
                placeholder="notas.txt"
                required
              />
              <textarea
                className="inp"
                value={fileForm.content}
                onChange={(e) => setFileForm({ ...fileForm, content: e.target.value })}
                placeholder="Conteúdo do arquivo..."
              />
              <button type="submit" className="btn pri sm">
                Criar arquivo
              </button>
            </form>
          </div>

          <div className="ct-row mt">
            <span style={{ color: 'var(--mute)', fontSize: 13 }}>
              Pasta atual: <code>/{currentPath}</code>
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              {currentPath && (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    const up = currentPath.includes('/')
                      ? currentPath.split('/').slice(0, -1).join('/')
                      : '';
                    setCurrentPath(up);
                    refreshPermissionsAndDir(up, directory);
                  }}
                >
                  ← Voltar
                </button>
              )}
              <button
                type="button"
                className="btn ghost sm"
                disabled={fsLoading}
                onClick={() => refreshPermissionsAndDir(currentPath, directory)}
              >
                <Icon name="refresh" size="xs" />
                {fsLoading ? '...' : 'Atualizar'}
              </button>
            </div>
          </div>

          {entries.length === 0 ? (
            <div className="empty">
              <Icon name="folder" />
              <b>Pasta vazia</b>
              Nenhum arquivo ou subpasta neste diretório.
            </div>
          ) : (
            entries.map((entry) => (
              <div key={entry.name} className="item">
                <div className="ico">
                  <Icon name={entry.type === 'directory' ? 'folder' : 'file'} />
                </div>
                <div className="main">
                  <b>{entry.name}</b>
                  <small>{entry.type}</small>
                </div>
                <div className="end">
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => handleOpenEntry(entry)}
                  >
                    {entry.type === 'directory' ? 'Abrir' : 'Editar'}
                  </button>
                  <button
                    type="button"
                    className="btn danger sm"
                    onClick={() => requestDeleteConfirmation(entry)}
                    aria-label={`Excluir ${entry.name}`}
                  >
                    <Icon name="trash" size="xs" />
                  </button>
                </div>
              </div>
            ))
          )}

          {selectedFile && (
            <div className="mt" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
              <div className="ct-row" style={{ marginBottom: 8 }}>
                <strong>
                  Editando: <code>{selectedFile.fullPath}</code>
                </strong>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => setSelectedFile(null)}
                >
                  Fechar
                </button>
              </div>
              <textarea
                className="inp"
                rows={6}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
              />
              <button
                type="button"
                className="btn pri block mt"
                onClick={requestOverwriteConfirmation}
              >
                Salvar alterações no celular
              </button>
            </div>
          )}

          <div className="mt2" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
            <h4 className="h-label" style={{ marginTop: 0 }}>
              Bridge automático no celular (device_bridge)
            </h4>
            <div className="g2 mt">
              <div className="field">
                <label>Nome do dispositivo</label>
                <input
                  className="inp"
                  value={bridgeDeviceName}
                  onChange={(e) => setBridgeDeviceName(e.target.value)}
                />
              </div>
              <div className="field">
                <label>DEVICE_BRIDGE_TOKEN</label>
                <input
                  className="inp"
                  type="password"
                  value={bridgeToken}
                  onChange={(e) => setBridgeToken(e.target.value)}
                  placeholder="token configurado no backend"
                />
              </div>
            </div>
            <div className="ct-row mt">
              <button
                type="button"
                className={`btn sm ${bridgeActive ? 'danger' : 'pri'}`}
                onClick={() => setBridgeActive((v) => !v)}
              >
                {bridgeActive ? 'Parar bridge neste celular' : 'Iniciar bridge neste celular'}
              </button>
              {bridgeLog && <small style={{ color: 'var(--mute)' }}>{bridgeLog}</small>}
            </div>
          </div>
        </div>
      )}

      <div className="ct-row mt2">
        <h4 className="h-label" style={{ margin: 0 }}>
          Jobs recentes
        </h4>
        <button type="button" className="btn ghost sm" onClick={loadJobs} disabled={loading}>
          <Icon name="refresh" size="xs" />
          Atualizar
        </button>
      </div>

      {loading ? (
        <>
          <div className="sk" />
          <div className="sk" />
        </>
      ) : jobs.length === 0 ? (
        <div className="card">
          <div className="empty">
            <Icon name="phone" />
            <b>Nenhum job ainda</b>
            Quando um agente usar o conector device_bridge, os jobs aparecem aqui.
          </div>
        </div>
      ) : (
        jobs.map((j) => (
          <div key={j.id} className="item">
            <div className="ico">
              <Icon name={/celular|phone/i.test(j.device_name) ? 'phone' : 'laptop'} />
            </div>
            <div className="main">
              <b>
                {j.device_name} · {j.action}
              </b>
              <small>
                {j.resource_key} · {new Date(j.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
              </small>
            </div>
            <div className="end">
              <StatusBadge status={j.status} />
            </div>
          </div>
        ))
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
