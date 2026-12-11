import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';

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

  async function handleDelete(key) {
    if (!confirm(`Excluir "${key}" do bucket R2?`)) return;
    setBusyKey(key);
    setError(null);
    try {
      await api.storage.remove(key);
      if (preview?.key === key) setPreview(null);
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
    <div>
      <div className="subnav-tabs" aria-label="Alternar armazenamento">
        <Link to="/storage" className="subnav-tab active">Neon &amp; R2 Storage</Link>
        <Link to="/drive" className="subnav-tab">Google Drive</Link>
      </div>

      <h2>Banco Neon &amp; R2 Storage</h2>
      <p className="muted">
        Gerencie a persistência no PostgreSQL Neon e os arquivos armazenados no Cloudflare R2 Object Storage.
      </p>
      <ErrorBox error={error} />

      <div className="grid-2">
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Banco de Dados (Neon)</h3>
            {loading ? (
              <span className="badge pending">verificando</span>
            ) : (
              <span className={`badge ${isNeonConnected ? 'ok' : db?.configured ? 'err' : 'waiting_input'}`}>
                {isNeonConnected
                  ? 'Neon conectado'
                  : db?.configured
                    ? 'Erro no Neon'
                    : 'Modo memória'}
              </span>
            )}
          </div>
          {!loading && db && (
            <>
              <p className="muted" style={{ marginBottom: 6 }}>
                Provedor ativo: <code>{db.provider}</code>
              </p>
              {!db.configured && (
                <p className="muted" style={{ margin: 0 }}>
                  Defina <code>DATABASE_URL</code> com a connection string do Neon para persistência em produção.
                </p>
              )}
              {db.error && (
                <p className="muted" style={{ color: 'var(--err)', margin: 0 }}>
                  {db.error}
                </p>
              )}
            </>
          )}
        </div>

        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Cloudflare R2 Storage</h3>
            {loading ? (
              <span className="badge pending">verificando</span>
            ) : (
              <span className={`badge ${r2?.configured ? 'ok' : 'waiting_input'}`}>
                {r2?.configured ? 'R2 configurado' : 'Não configurado'}
              </span>
            )}
          </div>
          {!loading && r2 && (
            <>
              {r2.configured ? (
                <div className="col" style={{ gap: 4 }}>
                  <span className="muted">Bucket: <code>{r2.bucket}</code></span>
                  <span className="muted">Endpoint: <code>{r2.endpoint}</code></span>
                  {r2.publicUrl && <span className="muted">URL pública: <code>{r2.publicUrl}</code></span>}
                </div>
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  Variáveis pendentes: <code>{(r2.missing || []).join(', ')}</code>.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {r2?.configured && (
        <>
          <form className="card" onSubmit={handleUpload}>
            <h3 style={{ marginTop: 0 }}>Enviar / criar objeto no R2</h3>
            <div className="grid-2" style={{ marginBottom: 12 }}>
              <div className="col">
                <label>Chave (caminho do objeto)</label>
                <input
                  value={form.key}
                  onChange={(e) => setForm({ ...form, key: e.target.value })}
                  placeholder="ex: docs/resumo.txt"
                  required
                />
              </div>
              <div className="col">
                <label>Content-Type</label>
                <input
                  value={form.contentType}
                  onChange={(e) => setForm({ ...form, contentType: e.target.value })}
                  placeholder="text/plain; charset=utf-8"
                />
              </div>
            </div>
            <div className="col" style={{ marginBottom: 12 }}>
              <label>Arquivo local (opcional)</label>
              <input type="file" onChange={handleFilePick} />
            </div>
            <div className="col" style={{ marginBottom: 14 }}>
              <label>
                Conteúdo {form.isBase64 ? '(codificado em base64)' : '(texto ou JSON)'}
              </label>
              <textarea
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                placeholder="Conteúdo do objeto..."
              />
            </div>
            <div className="row btn-row-mobile">
              <button type="submit" disabled={saving}>
                {saving ? 'Enviando...' : 'Salvar no R2'}
              </button>
              {form.isBase64 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setForm({ ...form, content: '', isBase64: false })}
                >
                  Alternar para texto
                </button>
              )}
            </div>
          </form>

          {preview && (
            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>Visualização: <code>{preview.key}</code></h3>
                <button type="button" className="secondary" onClick={() => setPreview(null)}>
                  Fechar
                </button>
              </div>
              <p className="muted" style={{ marginTop: 0 }}>
                Tipo: <code>{preview.contentType}</code> · Tamanho: {formatBytes(preview.size)}
              </p>
              {preview.encoding === 'utf8' ? (
                <div className="msg-block">
                  <pre>{preview.content}</pre>
                </div>
              ) : (
                <p className="muted" style={{ marginBottom: 0 }}>
                  Arquivo binário ({formatBytes(preview.size)}). Use o botão Baixar para fazer o download via URL assinada.
                </p>
              )}
            </div>
          )}

          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>
                Objetos {bucket ? `(${bucket})` : ''}
              </h3>
              <button
                type="button"
                className="secondary"
                onClick={() => loadObjects(prefix)}
                disabled={loadingObjects}
              >
                {loadingObjects ? 'Atualizando...' : 'Atualizar'}
              </button>
            </div>

            <form className="row" onSubmit={handleFilter} style={{ marginBottom: 14 }}>
              <input
                style={{ flex: '1 1 220px' }}
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                placeholder="Filtrar por prefixo (ex: docs/)"
              />
              <button type="submit" className="secondary" disabled={loadingObjects}>
                Filtrar
              </button>
            </form>

            {objects.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                Nenhum objeto encontrado neste bucket{prefix ? ` com prefixo "${prefix}"` : ''}.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>Chave</th>
                      <th>Tamanho</th>
                      <th>Atualizado em</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {objects.map((obj) => (
                      <tr key={obj.key}>
                        <td data-label="Chave" className="resource-cell">
                          <code>{obj.key}</code>
                        </td>
                        <td data-label="Tamanho">{formatBytes(obj.size)}</td>
                        <td data-label="Atualizado em">
                          {obj.lastModified ? new Date(obj.lastModified).toLocaleString('pt-BR') : '—'}
                        </td>
                        <td className="td-actions">
                          <div className="row btn-row-mobile" style={{ justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="secondary"
                              disabled={busyKey === obj.key}
                              onClick={() => handleRead(obj.key)}
                            >
                              Ler
                            </button>
                            <button
                              type="button"
                              className="secondary"
                              disabled={busyKey === obj.key}
                              onClick={() => handleDownload(obj.key)}
                            >
                              Baixar
                            </button>
                            <button
                              type="button"
                              className="danger"
                              disabled={busyKey === obj.key}
                              onClick={() => handleDelete(obj.key)}
                            >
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
          </div>
        </>
      )}
    </div>
  );
}
