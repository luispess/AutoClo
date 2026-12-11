import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import Icon from '../components/Icon.jsx';

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function Storage() {
  const [status, setStatus] = useState(null);
  const [objects, setObjects] = useState([]);
  const [bucket, setBucket] = useState(null);
  const [prefix, setPrefix] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingObjects, setLoadingObjects] = useState(false);
  const [error, setError] = useState(null);

  const [form, setForm] = useState({
    key: '',
    contentType: 'text/plain; charset=utf-8',
    content: '',
    isBase64: false,
  });
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [confirmKey, setConfirmKey] = useState(null);
  const filePickRef = useRef(null);

  const loadObjects = useCallback(async (activePrefix) => {
    setLoadingObjects(true);
    try {
      const res = await api.storage.list(activePrefix);
      setBucket(res.bucket || null);
      setObjects(Array.isArray(res.objects) ? res.objects : []);
    } catch (err) {
      setError(err);
    } finally {
      setLoadingObjects(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const st = await api.storage.status();
      setStatus(st);
      if (st?.r2?.configured) {
        await loadObjects(prefix);
      } else {
        setObjects([]);
      }
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [loadObjects, prefix]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleFilter(e) {
    e.preventDefault();
    setError(null);
    await loadObjects(prefix);
  }

  function handleFilePick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : '';
      setForm({
        key: form.key || file.name,
        contentType: file.type || 'application/octet-stream',
        content: base64,
        isBase64: true,
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleUpload(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.storage.put({
        key: form.key,
        contentType: form.contentType,
        content: form.content,
        isBase64: form.isBase64,
      });
      setForm({
        key: '',
        contentType: 'text/plain; charset=utf-8',
        content: '',
        isBase64: false,
      });
      if (filePickRef.current) filePickRef.current.value = '';
      await loadObjects(prefix);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleRead(key) {
    setBusyKey(key);
    setError(null);
    try {
      const data = await api.storage.read(key);
      setPreview(data);
    } catch (err) {
      setError(err);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDownload(key) {
    setBusyKey(key);
    setError(null);
    try {
      const { url } = await api.storage.signedUrl(key);
      if (url) {
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusyKey(null);
    }
  }

  async function confirmDelete() {
    if (!confirmKey) return;
    setBusyKey(confirmKey);
    setError(null);
    try {
      await api.storage.remove(confirmKey);
      if (preview?.key === confirmKey) setPreview(null);
      setConfirmKey(null);
      await loadObjects(prefix);
    } catch (err) {
      setError(err);
    } finally {
      setBusyKey(null);
    }
  }

  const db = status?.db;
  const r2 = status?.r2;
  const isNeonConnected = db?.provider === 'neon' && db?.connected;

  return (
    <section className="view on">
      <div className="chips mt" aria-label="Alternar armazenamento">
        <Link to="/storage" className="chip on">
          Neon &amp; R2 Storage
        </Link>
        <Link to="/drive" className="chip">
          Google Drive
        </Link>
      </div>

      <div className="card">
        <div className="ct-row">
          <h3 className="ct">
            <Icon name="db" />
            Storage
          </h3>
          {bucket && <span className="badge c">R2: {bucket}</span>}
        </div>
        <p className="sub">
          Persistência no PostgreSQL Neon e arquivos gerados pelos agentes no Cloudflare R2 Object Storage.
        </p>

        <div className="badges" style={{ marginTop: 0 }}>
          {loading ? (
            <span className="badge m">Verificando infraestrutura...</span>
          ) : (
            <>
              <span className={`badge ${isNeonConnected ? 'g' : db?.configured ? 'r' : 'a'}`}>
                DB:{' '}
                {isNeonConnected
                  ? 'Neon conectado'
                  : db?.configured
                    ? 'Erro no Neon'
                    : 'Modo memória'}
              </span>
              <span className={`badge ${r2?.configured ? 'c' : 'a'}`}>
                R2: {r2?.configured ? `Bucket ${r2.bucket}` : 'Não configurado'}
              </span>
            </>
          )}
        </div>

        {!loading && db?.error && <p className="sub" style={{ color: 'var(--red)' }}>{db.error}</p>}
        {!loading && r2 && !r2.configured && (
          <p className="sub" style={{ marginBottom: 0 }}>
            Variáveis pendentes no R2: <code>{(r2.missing || []).join(', ')}</code>.
          </p>
        )}
      </div>

      <ErrorBox error={error} />

      {r2?.configured && (
        <>
          <form className="card" onSubmit={handleUpload}>
            <h3 className="ct">
              <Icon name="upload" />
              Enviar / criar objeto no R2
            </h3>
            <div className="stack mt">
              <div className="g2">
                <div className="field">
                  <label htmlFor="st-key">Chave (caminho do objeto)</label>
                  <input
                    id="st-key"
                    className="inp"
                    value={form.key}
                    onChange={(e) => setForm({ ...form, key: e.target.value })}
                    placeholder="ex: docs/resumo.txt"
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="st-ct">Content-Type</label>
                  <input
                    id="st-ct"
                    className="inp"
                    value={form.contentType}
                    onChange={(e) => setForm({ ...form, contentType: e.target.value })}
                    placeholder="text/plain; charset=utf-8"
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="st-file">Arquivo local (opcional)</label>
                <input
                  id="st-file"
                  ref={filePickRef}
                  className="inp"
                  type="file"
                  onChange={handleFilePick}
                />
              </div>
              <div className="field">
                <label htmlFor="st-body">
                  Conteúdo {form.isBase64 ? '(codificado em base64)' : '(texto ou JSON)'}
                </label>
                <textarea
                  id="st-body"
                  className="inp"
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  placeholder="Conteúdo do objeto..."
                />
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="submit" className="btn pri sm" disabled={saving}>
                  <Icon name="upload" size="xs" />
                  {saving ? 'Enviando...' : 'Salvar no R2'}
                </button>
                {form.isBase64 && (
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => setForm({ ...form, content: '', isBase64: false })}
                  >
                    Alternar para texto
                  </button>
                )}
              </div>
            </div>
          </form>

          {preview && (
            <div className="card">
              <div className="ct-row">
                <h3 className="ct">
                  <Icon name="file" />
                  Visualização
                </h3>
                <button type="button" className="btn ghost sm" onClick={() => setPreview(null)}>
                  Fechar
                </button>
              </div>
              <p className="sub">
                <code>{preview.key}</code> · <code>{preview.contentType}</code> ·{' '}
                {formatBytes(preview.size)}
              </p>
              {preview.encoding === 'utf8' ? (
                <div className="term">{preview.content}</div>
              ) : (
                <p className="sub" style={{ marginBottom: 0 }}>
                  Arquivo binário ({formatBytes(preview.size)}). Use o botão Baixar para download via URL assinada.
                </p>
              )}
            </div>
          )}

          <div className="ct-row mt2">
            <h4 className="h-label" style={{ margin: 0 }}>
              Objetos {bucket ? `(${bucket})` : ''}
            </h4>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => loadObjects(prefix)}
              disabled={loadingObjects}
            >
              <Icon name="refresh" size="xs" />
              {loadingObjects ? '...' : 'Atualizar'}
            </button>
          </div>

          <form className="g2 mt" onSubmit={handleFilter}>
            <input
              className="inp"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder="Filtrar por prefixo (ex: docs/)"
            />
            <button type="submit" className="btn ghost" disabled={loadingObjects}>
              Filtrar
            </button>
          </form>

          {objects.length === 0 ? (
            <div className="card">
              <div className="empty">
                <Icon name="upload" />
                <b>Bucket vazio</b>
                Nenhum objeto encontrado{prefix ? ` com prefixo "${prefix}"` : ''}.
              </div>
            </div>
          ) : (
            objects.map((obj) => (
              <div key={obj.key} className="item">
                <div className="ico">
                  <Icon name="file" />
                </div>
                <div className="main">
                  <b>{obj.key.split('/').pop()}</b>
                  <small>
                    {obj.key} · {formatBytes(obj.size)}
                    {obj.lastModified
                      ? ` · ${new Date(obj.lastModified).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`
                      : ''}
                  </small>
                </div>
                <div className="end">
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={busyKey === obj.key}
                    onClick={() => handleRead(obj.key)}
                  >
                    Ler
                  </button>
                  <button
                    type="button"
                    className="btn ghost sm"
                    disabled={busyKey === obj.key}
                    onClick={() => handleDownload(obj.key)}
                  >
                    Baixar
                  </button>
                  <button
                    type="button"
                    className="btn danger sm"
                    disabled={busyKey === obj.key}
                    onClick={() => setConfirmKey(obj.key)}
                    aria-label={`Excluir ${obj.key}`}
                  >
                    <Icon name="trash" size="xs" />
                  </button>
                </div>
              </div>
            ))
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmKey)}
        title="Excluir arquivo?"
        message={`Deseja excluir "${confirmKey || ''}" do bucket R2?`}
        confirmLabel="Excluir"
        danger
        busy={Boolean(confirmKey && busyKey === confirmKey)}
        onConfirm={confirmDelete}
        onCancel={() => setConfirmKey(null)}
      />
    </section>
  );
}
