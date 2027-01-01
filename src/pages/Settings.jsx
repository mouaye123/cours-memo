/** Paramètres : apparence, moteur local, services distants (transcription, correction IA, traduction), données. */
import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../hooks/useSettings.jsx';
import { useToast } from '../hooks/useToast.jsx';
import { useOnline } from '../hooks/useOnline.js';
import { useRecorder } from '../hooks/useRecorder.jsx';
import { Field, Switch, ProgressBar } from '../components/ui.jsx';
import { ConfirmModal } from '../components/Modal.jsx';
import { Icon } from '../components/Icon.jsx';
import { Spinner } from '../components/IconSpinner.jsx';
import { RecognizerClient, checkLocalSupport } from '../transcription/recognizer.js';
import {
  AI_PROVIDERS,
  SUBJECTS,
  LANGUAGES,
  WHISPER_MODELS,
  modelInfo,
} from '../utils/constants.js';
import { testAiConnection } from '../services/aiCorrect.js';
import { getStorageReport, requestPersistence } from '../services/storage.js';
import { deleteAllLocalData } from '../database/courses.js';
import { formatBytes } from '../utils/format.js';
import { APP } from '../utils/constants.js';

export default function Settings() {
  const { settings, setSettings } = useSettings();
  const toast = useToast();
  const online = useOnline();
  const rec = useRecorder();
  const support = useRef(checkLocalSupport());

  /* Préparation du modèle (téléchargement à la demande) */
  const [modelProbe, setModelProbe] = useState({ status: 'idle', progress: 0, detail: null });
  const probeRef = useRef(null);

  const [report, setReport] = useState(null);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [purging, setPurging] = useState(false);
  const [aiTest, setAiTest] = useState({ status: 'idle', message: '' });

  useEffect(() => {
    getStorageReport().then(setReport).catch(() => setReport(null));
    return () => {
      // libération du worker de contrôle
      probeRef.current?.close?.();
      probeRef.current = null;
    };
  }, []);

  if (!settings) return <Spinner />;

  const t = settings;
  /* États occupés du client : idle | starting | warming | ready | error */
  const probeBusy = modelProbe.status === 'starting' || modelProbe.status === 'warming';

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Paramètres</h1>
        <p className="page-sub">Tout est stocké sur cet appareil.</p>
      </div>

      {/* Apparence */}
      <section className="card stack">
        <h2>
          <Icon name="phone" size={17} /> Apparence
        </h2>
        <Field label="Thème">
          <select
            className="select"
            value={t.theme}
            onChange={(e) => setSettings({ theme: e.target.value })}
            style={{ maxWidth: 240 }}
          >
            <option value="system">Suivre le système</option>
            <option value="light">Clair</option>
            <option value="dark">Sombre</option>
          </select>
        </Field>
        <Field label="Matière par défaut" hint="Pré-remplie au démarrage de chaque cours.">
          <select
            className="select"
            value={t.defaultSubject}
            onChange={(e) => setSettings({ defaultSubject: e.target.value })}
            style={{ maxWidth: 240 }}
          >
            {SUBJECTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
      </section>

      {/* Transcription locale */}
      <section className="card stack">
        <h2>
          <Icon name="cog" size={17} /> Transcription locale (Whisper WASM)
        </h2>
        <div className="row wrap tight">
          <span className="chip">WebAssembly : {support.current.webassembly ? 'OK' : 'absent'}</span>
          <span className="chip">Micro : {support.current.getUserMedia ? 'OK' : 'absent'}</span>
          <span className="chip">https : {support.current.secure ? 'OK' : 'manquant'}</span>
          <span className="chip" title="Nécessaire au multithread (facultatif)">
            Isole multi-thread : {support.current.isolated ? 'OK' : 'non (mono-thread)'}
          </span>
        </div>
        <Field label="Modèle" hint={modelInfo(t.transcription.modelId).note}>
          <select
            className="select"
            value={t.transcription.modelId}
            onChange={(e) => setSettings({ transcription: { ...t.transcription, modelId: e.target.value }, }) }
            style={{ maxWidth: 340 }}
          >
            {WHISPER_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.size}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Langue du cours" hint="Le moteur local ne détecte pas la langue tout seul (limite de la bibliothèque) — choisissez la langue réelle du cours, sinon elle est transcrite dans une autre langue.">
          <select
            className="select"
            value={t.transcription.language}
            onChange={(e) =>
              setSettings({ transcription: { ...t.transcription, language: e.target.value } })
            }
            style={{ maxWidth: 240 }}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </Field>
        <div>
          <button
            className="btn primary"
            disabled={probeBusy || !support.current.webassembly}
            onClick={async () => {
              setModelProbe({ status: 'starting', progress: 0, detail: 'Démarrage…' });
              const client = new RecognizerClient();
              probeRef.current = client;
              const off = client.onStatus(() => {
                const d = client.statusDetail;
                setModelProbe({
                  status: client.status,
                  progress: Number(d?.progress || 0),
                  detail: typeof d === 'string' ? d : (d?.file ?? null),
                });
              });
              try {
                await client.init({
                  modelId: t.transcription.modelId,
                  language: t.transcription.language,
                });
                toast.success('Modèle prêt — la transcription locale est opérationnelle, même hors ligne.');
              } catch (e) {
                toast.error(`Modèle indisponible : ${e.message}`);
              } finally {
                off();
                await client.close().catch?.(() => {});
                setModelProbe({ status: 'idle', progress: 0, detail: null });
              }
            }}
          >
            {probeBusy ? <Spinner size={16} /> : <Icon name="download" size={17} />}
            {probeBusy ? 'Préparation…' : 'Télécharger / vérifier le modèle'}
          </button>
          {modelProbe.status !== 'idle' && (
            <>
              <ProgressBar value={modelProbe.progress} />
              <p className="help">
                {modelProbe.status === 'starting'
                  ? `Chargement du modèle — ${modelProbe.detail || '…'} (${modelProbe.progress} %)`
                  : modelProbe.status === 'warming'
                    ? 'Premier test du modèle en cours — quelques secondes.'
                    : modelProbe.status === 'error'
                      ? `Échec : ${modelProbe.detail}. Réessayez en ligne si le modèle n'est pas déjà installé.`
                      : `${modelProbe.detail || ''}`}
              </p>
            </>
          )}
          {!online && (
            <p className="help" style={{ color: 'var(--c-warn)' }}>
              Hors ligne : le bouton ne fonctionne que si le modèle est déjà téléchargé.
            </p>
          )}
        </div>
      </section>

      {/* Service distant */}
      <section className="card stack">
        <h2>
          <Icon name="cloud" size={17} /> Transcription distante (facultative)
        </h2>
        <p className="tiny">
          Compatible API OpenAI (OpenAI, Groq, serveur auto-hébergé, …). <strong>Rien n'est
          envoyé sans consentement explicite</strong>, et l'UI rappelle toujours l'adresse utilisée.
        </p>
        <Field label="URL de base" hint="Ex. https://api.openai.com/v1 ou https://exemple.groq.com/openai/v1">
          <input
            className="input"
            value={t.remote.url}
            placeholder="https://…/v1"
            onChange={(e) => setSettings({ remote: { ...t.remote, url: e.target.value.trim() } })}
          />
        </Field>
        <Field label="Modèle" hint="whisper-1, gpt-4o-mini-transcribe, whisper-large-v3 (Groq)…">
          <input
            className="input"
            value={t.remote.model}
            onChange={(e) => setSettings({ remote: { ...t.remote, model: e.target.value.trim() } })}
            style={{ maxWidth: 260 }}
          />
        </Field>
        <Field
          label="Clé API"
          hint="Stockée uniquement dans IndexedDB de ce navigateur. La clé secrète (service-role) n'est jamais acceptée dans le frontal — utilisez une clé limitée."
        >
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={t.remote.key}
            onChange={(e) => setSettings({ remote: { ...t.remote, key: e.target.value.trim() } })}
            style={{ maxWidth: 340 }}
          />
        </Field>
        <Switch
          checked={t.remote.consent}
          disabled={!t.remote.url || !t.remote.key}
          onChange={(v) => setSettings({ remote: { ...t.remote, consent: v } })}
          label="J'accepte que l'audio des cours soit transmis au service ci-dessus, à ma demande."
        />
      </section>

      {/* Correction IA */}
      <section className="card stack">
        <h2>
          <Icon name="sparkles" size={17} /> Correction IA (facultative)
        </h2>
        <p className="tiny">
          Un modèle de texte relit la transcription pour corriger l'orthographe, les homophones et
          les termes mal reconnus, et retirer les bavardages hors sujet.{' '}
          <strong>Seul le texte est envoyé</strong> (jamais l'audio), et rien n'est envoyé sans
          votre accord. Compatible avec les API gratuites « OpenAI » : Groq, OpenRouter, Gemini,
          Cerebras…
        </p>
        <Field label="Fournisseur" hint={AI_PROVIDERS.find((p) => p.id === t.ai.provider)?.note}>
          <select
            className="select"
            value={t.ai.provider}
            onChange={(e) => {
              const p = AI_PROVIDERS.find((x) => x.id === e.target.value) || AI_PROVIDERS[0];
              setSettings({
                ai: {
                  ...t.ai,
                  provider: p.id,
                  url: p.url || t.ai.url,
                  model: p.model || t.ai.model,
                },
              });
              setAiTest({ status: 'idle', message: '' });
            }}
            style={{ maxWidth: 340 }}
          >
            {AI_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        {AI_PROVIDERS.find((p) => p.id === t.ai.provider)?.keysUrl && (
          <p className="tiny" style={{ marginTop: -6 }}>
            <a
              href={AI_PROVIDERS.find((p) => p.id === t.ai.provider).keysUrl}
              target="_blank"
              rel="noreferrer"
            >
              Obtenir une clé API gratuite →
            </a>
          </p>
        )}
        <Field label="URL de base" hint="Compatible OpenAI : POST /chat/completions.">
          <input
            className="input"
            value={t.ai.url}
            placeholder="https://…/v1"
            onChange={(e) => {
              setSettings({ ai: { ...t.ai, url: e.target.value.trim() } });
              if (aiTest.status !== 'idle') setAiTest({ status: 'idle', message: '' });
            }}
          />
        </Field>
        <Field label="Modèle">
          <input
            className="input"
            value={t.ai.model}
            placeholder="llama-3.3-70b-versatile"
            onChange={(e) => {
              setSettings({ ai: { ...t.ai, model: e.target.value.trim() } });
              if (aiTest.status !== 'idle') setAiTest({ status: 'idle', message: '' });
            }}
            style={{ maxWidth: 340 }}
          />
        </Field>
        <Field
          label="Clé API"
          hint="Stockée uniquement dans IndexedDB de ce navigateur. Utilisez une clé gratuite dédiée."
        >
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={t.ai.key}
            placeholder="Votre clé API…"
            onChange={(e) => {
              setSettings({ ai: { ...t.ai, key: e.target.value.trim() } });
              if (aiTest.status !== 'idle') setAiTest({ status: 'idle', message: '' });
            }}
            style={{ maxWidth: 340 }}
          />
        </Field>
        <div className="row wrap tight">
          <button
            className="btn ghost"
            disabled={
              !online || !t.ai.url || !t.ai.key || !t.ai.model || aiTest.status === 'testing'
            }
            onClick={async () => {
              setAiTest({ status: 'testing', message: '' });
              try {
                await testAiConnection(t.ai);
                setAiTest({ status: 'ok', message: 'Connexion OK' });
                toast.success("Le service d'IA répond correctement.");
              } catch (e) {
                setAiTest({ status: 'error', message: e.message || 'Échec du test' });
              }
            }}
          >
            {aiTest.status === 'testing' ? (
              <Spinner size={16} />
            ) : (
              <Icon name="sparkles" size={16} />
            )}
            {aiTest.status === 'testing' ? 'Test en cours…' : 'Tester la connexion'}
          </button>
          {aiTest.status === 'ok' && <span className="badge ok">Connexion OK</span>}
          {!online && <span className="help">Hors ligne : le test nécessite Internet.</span>}
        </div>
        {aiTest.status === 'error' && (
          <p className="help" style={{ color: 'var(--c-rec)' }}>
            {aiTest.message}
          </p>
        )}
        <Switch
          checked={t.ai.consent}
          disabled={!t.ai.url || !t.ai.key || !t.ai.model}
          onChange={(v) => setSettings({ ai: { ...t.ai, consent: v } })}
          label="J'accepte que le texte des cours soit envoyé au service ci-dessus pour correction, à ma demande."
        />
      </section>

      {/* Traduction */}
      <section className="card stack">
        <h2>
          <Icon name="translate" size={17} /> Traduction (facultative)
        </h2>
        <p className="tiny">Service compatible LibreTranslate : POST /translate.</p>
        <Field label="URL" hint="Ex. https://libretranslate.com (ou votre instance).">
          <input
            className="input"
            value={t.translation.url}
            placeholder="https://…"
            onChange={(e) => setSettings({ translation: { ...t.translation, url: e.target.value.trim() } })}
          />
        </Field>
        <Field label="Clé API (si nécessaire)">
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={t.translation.key}
            onChange={(e) => setSettings({ translation: { ...t.translation, key: e.target.value.trim() } })}
            style={{ maxWidth: 340 }}
          />
        </Field>
      </section>

      {/* Données */}
      <section className="card stack">
        <h2>
          <Icon name="db" size={17} /> Stockage local
        </h2>
        {report ? (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="small">
            <li className="row between" style={{ padding: '4px 0' }}>
              <span className="muted">Cours enregistrés</span>
              <strong>{report.courseCount}</strong>
            </li>
            <li className="row between" style={{ padding: '4px 0' }}>
              <span className="muted">Audio conservé</span>
              <strong>{formatBytes(report.audioBytes)}</strong>
            </li>
            <li className="row between" style={{ padding: '4px 0' }}>
              <span className="muted">Usage total approx. (navigateur)</span>
              <strong>{report.usage != null ? formatBytes(report.usage) : '—'}</strong>
            </li>
            <li className="row between" style={{ padding: '4px 0' }}>
              <span className="muted">Quota du navigateur</span>
              <strong>{report.quota != null ? formatBytes(report.quota) : '—'}</strong>
            </li>
            <li className="row between" style={{ padding: '4px 0' }}>
              <span className="muted">Persistance renforcée</span>
              <strong>{report.persisted ? 'active' : report.persisted === false ? 'non demandée' : '—'}</strong>
            </li>
          </ul>
        ) : (
          <Spinner />
        )}
        {report && !report.persisted && (
          <button
            className="btn ghost"
            style={{ alignSelf: 'flex-start' }}
            onClick={async () => {
              const ok = await requestPersistence();
              setReport(await getStorageReport());
              toast[ok ? 'success' : 'warn'](ok ? "L'appareil protégera ces données de l'éviction." : 'Le navigateur a refusé la persistance renforcée.');
            }}
          >
            Demander la persistance renforcée
          </button>
        )}
        <hr className="divider" />
        <button
          className="btn danger"
          style={{ alignSelf: 'flex-start' }}
          disabled={rec.phase !== 'idle'}
          onClick={() => setConfirmPurge(true)}
        >
          <Icon name="trash" size={16} />
          Effacer toutes les données locales
        </button>
      </section>

      <p className="footer-app">
        {APP.name} v{APP.version} · Transcription locale par Whisper (transformers.js / ONNX WASM)
      </p>

      <ConfirmModal
        open={confirmPurge}
        onCancel={() => setConfirmPurge(false)}
        onConfirm={async () => {
          setPurging(true);
          try {
            await deleteAllLocalData();
            if ('caches' in window) {
              const keys = await caches.keys();
              await Promise.all(keys.map((k) => caches.delete(k)));
            }
            toast.info('Toutes les données locales ont été effacées.');
            setConfirmPurge(false);
            setReport(await getStorageReport());
          } catch (e) {
            toast.error(`Purge impossible : ${e.message}`);
          } finally {
            setPurging(false);
          }
        }}
        busy={purging}
        title="Effacer TOUTES les données locales ?"
        message="Tous les cours, audios, transcriptions et réglages de cet appareil seront supprimés. Il n'existe aucune sauvegarde ailleurs."
        confirmLabel="Tout effacer"
      />
    </div>
  );
}
