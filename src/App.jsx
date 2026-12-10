import { useEffect, useMemo, useState } from 'react';
import { calculateExceptions, CSV_TEMPLATES, exceptionsToCsv, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, parseCsv, SAMPLE_DATA } from './sample-data';
import LandingPage from './LandingPage.jsx';
import AuthScreen from './AuthScreen.jsx';
import LegalPages, { CookieConsent } from './LegalPages.jsx';
import { createCloudWorkspace, loadCloudWorkspace, signOut, supabase, updateCloudWorkspace } from './supabase.js';
import './loading.css';

const STORAGE_KEY = 'next-action-inventory-workspace-v1';
const SOURCE_NAMES = { sales: 'Sales', stock: 'Stock counts', deliveries: 'Deliveries & invoices' };
const SOURCE_FIELDS = {
  sales: 'date,location,item,sold_qty,recipe_qty,unit',
  stock: 'date,location,item,opening_qty,closing_qty,unit',
  deliveries: 'date,location,item,received_qty,invoice_qty,unit',
};
const NAV_ITEMS = [
  { id: 'overview', icon: '◫', label: 'Overview' },
  { id: 'exceptions', icon: '!', label: 'Exceptions' },
  { id: 'data', icon: '⇅', label: 'Manage data' },
  { id: 'reports', icon: '▤', label: 'Reports' },
  { id: 'settings', icon: '⚙', label: 'Rules' },
];

function loadWorkspace() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (['sales', 'stock', 'deliveries'].every(key => Array.isArray(saved?.data?.[key])) && saved?.reviews && Number.isFinite(saved?.threshold)) return saved;
  } catch { /* corrupted browser storage falls back to the sample workspace */ }
  return null;
}

function saveFile(name, contents, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatQty(value, unit = '') {
  if (value === null || value === undefined) return '—';
  return `${Number(value).toFixed(1)} ${unit}`.trim();
}

function formatVariance(value) {
  if (value === null || value === undefined) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

function ReviewPanel({ record, review, onReviewChange, cloud }) {
  if (!record) return <section className="panel detail-empty"><span className="empty-icon">✓</span><h3>All clear here</h3><p>No exceptions match these filters. Try another location or import a different date.</p></section>;

  const status = review?.status ?? 'open';
  const assignedTo = review?.assignedTo ?? '';
  const expected = record.expected;
  const actual = record.actual;
  const variance = record.variance;
  const suggestion = record.missing.length
    ? `Add the ${record.missing.join(' and ')} source record${record.missing.length > 1 ? 's' : ''}, then run the review again.`
    : record.receiptMismatch
      ? 'Confirm the received quantity against the supplier invoice before changing the order.'
      : record.unitMismatch
        ? 'Confirm that all source records use the same unit before comparing quantities.'
        : variance > 0
          ? 'Check for waste, unrecorded staff meals, or a recipe portion change.'
          : 'Recount the closing stock and confirm the recipe portion used for these sales.';

  return <section className="panel review-panel" aria-label={`Review details for ${record.item}`}>
    <div className="review-panel-head">
      <div><span className="panel-kicker">LOCATION {record.location} · {record.date}</span><h3>{record.item}</h3></div>
      <span className={`status-chip status-${status}`}>{status === 'reviewed' ? 'REVIEWED' : status === 'assigned' ? 'ASSIGNED' : 'NEEDS REVIEW'}</span>
    </div>

    <div className="review-numbers">
      <div><span>EXPECTED USE</span><b>{formatQty(expected, record.unit)}</b><small>POS sales × recipe</small></div>
      <i aria-hidden="true">→</i>
      <div><span>RECORDS SHOW</span><b>{formatQty(actual, record.unit)}</b><small>Opening + received − closing</small></div>
      <div className={`review-delta ${variance < 0 ? 'under' : ''}`}><span>VARIANCE</span><b>{formatVariance(record.variancePct)}</b><small>{variance === null ? 'Needs a source' : `${variance > 0 ? '+' : ''}${formatQty(variance, record.unit)}`}</small></div>
    </div>

    <div className="review-section-title"><span>Evidence trail</span><span>3 SOURCES</span></div>
    <div className="evidence-table">
      <div className="evidence-line"><span className="evidence-index">01</span><span className="evidence-name"><b>Sales & recipe</b><small>{record.salesRows ? `${record.salesQty} portions × ${Number(record.recipeQty).toFixed(3)} ${record.unit}` : 'Sales row missing'}</small></span><b className="evidence-value">{record.salesRows ? formatQty(expected, record.unit) : 'MISSING'}</b></div>
      <div className="evidence-line"><span className="evidence-index">02</span><span className="evidence-name"><b>Stock count</b><small>{record.stockRow ? `${formatQty(record.stockRow.opening_qty, record.unit)} opening · ${formatQty(record.stockRow.closing_qty, record.unit)} closing` : 'Stock count row missing'}</small></span><b className="evidence-value">{record.stockRow ? formatQty(actual, record.unit) : 'MISSING'}</b></div>
      <div className={`evidence-line ${record.receiptMismatch ? 'evidence-alert' : ''}`}><span className="evidence-index">03</span><span className="evidence-name"><b>Delivery & invoice</b><small>{record.deliveryRows ? `${formatQty(record.delivered, record.unit)} received · ${formatQty(record.invoice, record.unit)} invoiced` : 'Delivery row missing'}</small></span><b className="evidence-value">{record.deliveryRows ? record.receiptMismatch ? 'MISMATCH' : 'MATCHED' : 'MISSING'}</b></div>
    </div>

    <div className="reason-block"><span>WHY THIS WAS FLAGGED</span><ul>{record.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul></div>
    <div className="next-step-block"><span className="next-step-arrow">→</span><div><small>SUGGESTED REVIEW STEP</small><p>{suggestion}</p></div></div>

    <div className="review-controls">
      <label>ASSIGN TO
        <select value={assignedTo} onChange={event => onReviewChange(record.id, { status: event.target.value ? 'assigned' : status === 'assigned' ? 'open' : status, assignedTo: event.target.value })}>
          <option value="">Unassigned</option>
          <option value="Location manager">Location manager</option>
          <option value="Operations manager">Operations manager</option>
          <option value="Bookkeeper">Bookkeeper</option>
        </select>
      </label>
      <button type="button" className={`primary-action ${status === 'reviewed' ? 'is-reviewed' : ''}`} onClick={() => onReviewChange(record.id, { status: status === 'reviewed' ? (assignedTo ? 'assigned' : 'open') : 'reviewed', assignedTo })}>
        {status === 'reviewed' ? 'Reopen review' : 'Mark reviewed'} <span aria-hidden="true">{status === 'reviewed' ? '↺' : '✓'}</span>
      </button>
    </div>
    <p className="local-note">{cloud ? 'Your review status and assignment sync to your Supabase workspace.' : 'Your review status and assignment are saved in this browser.'}</p>
  </section>;
}

function ExceptionTable({ records, reviews, activeId, onSelect, compact = false }) {
  if (!records.length) return <div className="table-empty"><span>✓</span><b>No open exceptions</b><p>There are no flagged records for this filter.</p></div>;
  return <div className={`exception-table ${compact ? 'is-compact' : ''}`}>
    <div className="table-head"><span>ITEM / LOCATION</span><span>EXPECTED</span><span>RECORDED</span><span>VARIANCE</span><span>STATUS</span></div>
    {records.map(record => {
      const status = reviews[record.id]?.status ?? 'open';
      return <button type="button" key={record.id} onClick={() => onSelect(record.id)} className={`table-row ${activeId === record.id ? 'is-selected' : ''}`}>
        <span className="table-item"><b>{record.item}</b><small>Location {record.location} · {record.date}</small></span>
        <span>{formatQty(record.expected, record.unit)}</span>
        <span>{formatQty(record.actual, record.unit)}</span>
        <span className={`table-variance ${record.variancePct < 0 ? 'under' : ''}`}>{formatVariance(record.variancePct)}</span>
        <span><i className={`table-status-dot ${status}`} />{status === 'reviewed' ? 'Reviewed' : status === 'assigned' ? 'Assigned' : 'Open'}</span>
      </button>;
    })}
  </div>;
}

function SourceCard({ type, count, onUpload, onTemplate, cloud }) {
  const [busy, setBusy] = useState(false);
  const [uploadConsent, setUploadConsent] = useState(false);
  const [message, setMessage] = useState('');
  const handleFile = async event => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setMessage('Reading file…');
    try {
      if (!file.name.toLowerCase().endsWith('.csv') || file.size > MAX_IMPORT_BYTES) throw new Error('Choose a .csv file smaller than 512 KB.');
      const parsed = parseCsv(await file.text(), type);
      onUpload(type, parsed);
      setMessage(`${parsed.length} rows loaded`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
      input.value = '';
    }
  };
  const descriptions = {
    sales: 'Portions sold and recipe quantity per portion.',
    stock: 'Opening and closing counts for the same day.',
    deliveries: 'Received and invoiced quantity for each item.',
  };
  return <article className="source-card">
    <div className="source-card-icon">{type === 'sales' ? '↗' : type === 'stock' ? '▤' : '⇄'}</div>
    <div className="source-card-copy"><h3>{SOURCE_NAMES[type]}</h3><p>{descriptions[type]}</p><small>{count} {count === 1 ? 'row' : 'rows'} currently loaded</small></div>
    <div className="source-card-actions">
      <label className="upload-button">{busy ? 'Reading…' : 'Choose CSV'}<input type="file" accept=".csv,text/csv" onChange={handleFile} disabled={busy || !uploadConsent} /></label>
      <label className="auth-consent upload-consent"><input type="checkbox" checked={uploadConsent} onChange={event => setUploadConsent(event.target.checked)} /><span>I may upload these records. They are used for inventory review{cloud ? ' and saved to this Supabase workspace' : ' and saved in this browser'}. <a href="#/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span></label>
      <button type="button" className="text-button" onClick={() => onTemplate(type)}>Download template</button>
      {message && <span className={`upload-message ${message !== 'Reading file…' && !message.endsWith('rows loaded') ? 'is-error' : ''}`} role="status">{message}</span>}
    </div>
  </article>;
}

function LocationChart({ records }) {
  const locations = [...new Set(records.map(record => record.location))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!locations.length) return <div className="chart-empty">Import records to see exceptions by location.</div>;
  const counts = locations.map(location => ({
    location,
    count: records.filter(record => record.location === location && record.status !== 'reviewed').length,
  }));
  const max = Math.max(1, ...counts.map(row => row.count));
  return <div className="location-chart" aria-label="Open exceptions by location">
    {counts.map(({ location, count }) => {
      return <div className="chart-column" key={location}>
        <span className="chart-count">{count}</span><div className="chart-bar-track"><i className={count ? '' : 'empty'} style={{ height: `${count ? Math.max(12, count / max * 100) : 3}%` }} /></div><small>{location}</small>
      </div>;
    })}
  </div>;
}

function ManualRecordForm({ onAdd, cloud }) {
  const [type, setType] = useState('stock');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [location, setLocation] = useState('');
  const [item, setItem] = useState('');
  const [unit, setUnit] = useState('kg');
  const [values, setValues] = useState({});
  const fields = type === 'sales' ? [['sold_qty', 'Quantity sold'], ['recipe_qty', 'Recipe quantity per portion']] : type === 'stock' ? [['opening_qty', 'Opening quantity'], ['closing_qty', 'Closing quantity']] : [['received_qty', 'Quantity received'], ['invoice_qty', 'Invoice quantity']];
  const save = event => {
    event.preventDefault();
    const row = { date, location: location.trim(), item: item.trim(), unit: unit.trim() };
    fields.forEach(([key]) => { row[key] = Number(values[key]); });
    onAdd(type, row);
    setItem('');
    setValues({});
  };
  return <form className="panel manual-entry" onSubmit={save}>
    <div className="panel-heading"><div><span className="panel-kicker">ADD A RECORD</span><h2>Set up locations & inventory</h2><p>Location and item names are created when you save a stock count. Reuse the same names and units in sales and delivery records.</p></div><span className="local-badge">{cloud ? 'SAVES TO CLOUD' : 'SAVES HERE'}</span></div>
    <div className="manual-entry-grid"><label>Record type<select value={type} onChange={event => { setType(event.target.value); setValues({}); }}><option value="stock">Stock count</option><option value="sales">Sales & recipe</option><option value="deliveries">Delivery & invoice</option></select></label><label>Date<input type="date" value={date} onChange={event => setDate(event.target.value)} required /></label><label>Location<input value={location} onChange={event => setLocation(event.target.value)} placeholder="e.g. Downtown" maxLength="100" required /></label><label>Inventory item<input value={item} onChange={event => setItem(event.target.value)} placeholder="e.g. Tomatoes" maxLength="120" required /></label>{fields.map(([key, label]) => <label key={key}>{label}<input type="number" min="0" max="1000000000" step="any" value={values[key] ?? ''} onChange={event => setValues(current => ({ ...current, [key]: event.target.value }))} required /></label>)}<label>Unit<input value={unit} onChange={event => setUnit(event.target.value)} placeholder="kg, L, each" maxLength="20" required /></label></div>
    <label className="auth-consent manual-consent"><input type="checkbox" required /><span>I’m authorised to add this record. It is used for inventory review{cloud ? ' and saved to this Supabase workspace' : ' and saved in this browser'}. <a href="#/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span></label><button className="outline-action" type="submit">＋ Add {type === 'stock' ? 'stock count' : type === 'sales' ? 'sales record' : 'delivery record'}</button>
  </form>;
}

function Workspace({ onHome, account, onLogout }) {
  const saved = useMemo(loadWorkspace, []);
  const [view, setView] = useState('overview');
  const [dataset, setDataset] = useState(saved?.data ?? SAMPLE_DATA);
  const [reviews, setReviews] = useState(saved?.reviews ?? {});
  const [threshold, setThreshold] = useState(saved?.threshold ?? 8);
  const [cloudRecordId, setCloudRecordId] = useState('');
  const [cloudLoaded, setCloudLoaded] = useState(!account);
  const [cloudError, setCloudError] = useState('');
  const [cloudAttempt, setCloudAttempt] = useState(0);
  const [syncState, setSyncState] = useState(account ? 'Connecting' : 'Local only');
  const [activeId, setActiveId] = useState('');
  const [search, setSearch] = useState('');
  const [location, setLocation] = useState('all');
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!account) { setCloudLoaded(true); setSyncState('Local only'); return undefined; }
    let current = true;
    setCloudLoaded(false);
    setCloudError('');
    setSyncState('Connecting');
    (async () => {
      try {
        let record = await loadCloudWorkspace(account.id);
        if (!record) {
          record = await createCloudWorkspace(account.id, {
            data: SAMPLE_DATA,
            reviews: {},
            threshold: 8,
          });
        }
        const payload = record.payload;
        if (!Array.isArray(payload?.data?.sales) || !Array.isArray(payload?.data?.stock) || !Array.isArray(payload?.data?.deliveries)) {
          throw new Error('The saved workspace data is incomplete.');
        }
        if (!current) return;
        setDataset(payload.data);
        setReviews(payload.reviews ?? {});
        setThreshold(Number.isFinite(payload.threshold) ? payload.threshold : 8);
        setCloudRecordId(record.id);
        setSyncState('Synced to cloud');
      } catch (error) {
        if (!current) return;
        setSyncState('Sync error');
        setCloudError('We could not load the cloud workspace. Check the connection and try again.');
        setToast('Could not load your cloud workspace. Check the connection and try again.');
      } finally {
        if (current) setCloudLoaded(true);
      }
    })();
    return () => { current = false; };
  }, [account?.id, cloudAttempt]);

  useEffect(() => {
    if (!cloudLoaded) return undefined;
    if (account) {
      if (!cloudRecordId) return undefined;
      const timer = window.setTimeout(async () => {
        setSyncState('Saving changes');
        try {
          await updateCloudWorkspace(cloudRecordId, { data: dataset, reviews, threshold });
          setSyncState('Synced to cloud');
        } catch {
          setSyncState('Sync error');
          setToast('Could not save to Supabase. Keep this tab open and check the connection.');
        }
      }, 500);
      return () => window.clearTimeout(timer);
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ data: dataset, reviews, threshold })); }
    catch { setToast('Could not save to this browser. Export your report to keep a copy.'); }
    return undefined;
  }, [account?.id, cloudLoaded, cloudRecordId, dataset, reviews, threshold]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const exceptions = useMemo(() => calculateExceptions(dataset, threshold).map(record => ({
    ...record,
    ...reviews[record.id],
    status: reviews[record.id]?.status ?? 'open',
  })), [dataset, threshold, reviews]);
  const filtered = useMemo(() => exceptions.filter(record =>
    (location === 'all' || record.location === location) &&
    `${record.item} ${record.location} ${record.date} ${record.reasons.join(' ')}`.toLowerCase().includes(search.toLowerCase().trim())
  ), [exceptions, location, search]);
  const activeRecord = filtered.find(record => record.id === activeId) ?? filtered[0] ?? null;
  const openCount = exceptions.filter(record => record.status !== 'reviewed').length;
  const reviewedCount = exceptions.filter(record => record.status === 'reviewed').length;
  const missingCount = exceptions.filter(record => record.missing.length || record.unitMismatch).length;
  const locationCount = new Set(exceptions.filter(record => record.status !== 'reviewed').map(record => record.location)).size;
  const sourceCounts = Object.fromEntries(Object.entries(dataset).map(([key, rows]) => [key, rows.length]));
  const locationOptions = [...new Set(exceptions.map(record => record.location))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const hasImports = Object.values(sourceCounts).some(count => count > 0);

  if (account && !cloudLoaded) return <div className="auth-loading"><img src="/brand/next-action-studio-icon-dark.svg" alt="" /><span>Connecting your secure workspace…</span></div>;
  if (account && cloudError) return <main className="auth-page"><header className="auth-top"><button type="button" className="auth-brand" onClick={onHome}><img src="/brand/next-action-studio-icon-dark.svg" alt="" /><span>next action<small>INVENTORY REVIEW</small></span></button><button type="button" className="auth-back" onClick={onLogout}>Sign out</button></header><section className="auth-card"><span className="auth-kicker">WORKSPACE CONNECTION ISSUE</span><h1>Your saved data is safe.</h1><p>The workspace could not be loaded from Supabase: {cloudError}</p><button type="button" className="auth-submit" onClick={() => setCloudAttempt(value => value + 1)}>Retry connection <span>↻</span></button><small className="auth-local-note">We have not opened a sample workspace over your account data.</small></section></main>;

  const updateReview = (id, change) => setReviews(current => ({ ...current, [id]: { ...current[id], ...change } }));
  const uploadSource = (type, rows) => {
    setDataset(current => ({ ...current, [type]: rows }));
    setActiveId('');
    setToast(`${SOURCE_NAMES[type]} source replaced with ${rows.length} rows.`);
  };
  const downloadTemplate = type => saveFile(`${type}-template.csv`, CSV_TEMPLATES[type]);
  const exportReport = () => {
    const exportRows = filtered.map(record => ({ ...record, reviewed: record.status === 'reviewed' }));
    saveFile('inventory-exceptions.csv', exceptionsToCsv(exportRows));
    setToast('Exception report exported.');
  };
  const resetSample = () => {
    if (!window.confirm('Replace imported records and review statuses with the sample workspace?')) return;
    setDataset(SAMPLE_DATA);
    setReviews({});
    setThreshold(8);
    setActiveId('');
    setLocation('all');
    setSearch('');
    setToast('Sample workspace restored.');
  };

  const title = {
    overview: 'Overview',
    exceptions: 'Exception review',
    data: 'Manage data',
    reports: 'Reports',
    settings: 'Review rules',
    help: 'Help & setup',
  }[view];

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#top" onClick={event => { event.preventDefault(); onHome(); }}><img src="/brand/next-action-studio-icon-dark.svg" alt="" /><span>next action<small>INVENTORY REVIEW</small></span></a>
      <div className="sidebar-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Workspace">
        {NAV_ITEMS.map(item => <button type="button" key={item.id} aria-label={item.label} className={view === item.id ? 'active' : ''} onClick={() => setView(item.id)}><i>{item.icon}</i><span>{item.label}</span>{item.id === 'exceptions' && openCount > 0 && <b className="nav-count">{openCount}</b>}</button>)}
      </nav>
      <div className="sidebar-bottom"><div className="workspace-status"><i /> {account ? syncState.toUpperCase() : 'LOCAL WORKSPACE'}</div><button type="button" onClick={() => setView('help')}><i>?</i><span>Help & setup</span></button><div className="user-chip"><span className="user-avatar">NA</span><span><b>{account?.user_metadata?.name || account?.email || 'Restaurant team'}</b><small>{account ? 'Supabase account' : 'Operations workspace'}</small></span>{account ? <button type="button" className="user-menu user-menu-button" aria-label="Sign out" onClick={onLogout}>↗</button> : <span className="user-menu">⌄</span>}</div></div>
    </aside>

    <main className="main-shell">
      <header className="topbar"><div className="breadcrumb"><span>Workspace</span><i>/</i><b>{title}</b></div><div className="topbar-actions"><button type="button" className="icon-button" aria-label="Notifications" onClick={() => setToast(openCount ? `${openCount} exception${openCount === 1 ? '' : 's'} need review.` : 'No open exceptions.')}>♧{openCount > 0 && <i />}</button><span className="topbar-divider" /><button type="button" className="account-button" onClick={() => account ? onLogout() : setView('settings')}><span className="user-avatar">NA</span><span><b>{account?.user_metadata?.name || 'Operations'}</b><small>{account?.email || 'Restaurant workspace'}</small></span><span>⌄</span></button></div></header>

      <section className="page-content">
          <div className="page-heading"><div><span className="page-kicker">NEXT ACTION / INVENTORY</span><h1>{view === 'overview' ? 'Good morning, team' : title}</h1><p>{view === 'overview' ? 'A clear view of the records that need a manager’s attention.' : view === 'exceptions' ? 'Compare the source records, assign a reviewer and record the decision.' : view === 'data' ? 'Add locations and inventory manually or import records from CSV.' : view === 'reports' ? 'Review your flagged records and export a working report.' : view === 'help' ? 'Set up locations, inventory records and workspace preferences.' : 'Set the variance threshold that sends an item to human review.'}</p></div><div className="heading-actions"><span className="date-chip">{account ? `◌  ${syncState.toUpperCase()}` : '◷  DAILY CLOSE'}</span><button type="button" className="primary-action" onClick={() => setView('data')}>＋ Import records</button></div></div>

        <div className="workspace-toolbar"><label className="search-box"><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search items, locations or flags" aria-label="Search inventory exceptions" /></label><label className="toolbar-select"><span>LOCATION</span><select value={location} onChange={event => setLocation(event.target.value)}><option value="all">All locations</option>{locationOptions.map(value => <option key={value} value={value}>{/^location\s/i.test(value) ? value : `Location ${value}`}</option>)}</select></label><button type="button" className="outline-action" onClick={exportReport}>↓ Export report</button></div>

        {view === 'overview' && <>
          <div className="metric-grid">
            <article className="metric-card metric-primary"><div className="metric-top"><span>OPEN EXCEPTIONS</span><i>!</i></div><b>{String(openCount).padStart(2, '0')}</b><small><span className="metric-dot orange" /> Across {locationCount} locations</small></article>
            <article className="metric-card"><div className="metric-top"><span>NEEDS SOURCE CHECK</span><i>↗</i></div><b>{String(missingCount).padStart(2, '0')}</b><small><span className="metric-dot yellow" /> Missing or mismatched data</small></article>
            <article className="metric-card"><div className="metric-top"><span>REVIEWED</span><i>✓</i></div><b>{String(reviewedCount).padStart(2, '0')}</b><small><span className="metric-dot green" /> Decisions saved here</small></article>
            <article className="metric-card"><div className="metric-top"><span>SOURCE RECORDS</span><i>▤</i></div><b>{Object.values(sourceCounts).reduce((sum, count) => sum + count, 0)}</b><small><span className="metric-dot dark" /> {hasImports ? 'Loaded in this workspace' : 'No source records loaded'}</small></article>
          </div>

          <div className="overview-grid">
            <section className="panel activity-panel"><div className="panel-heading"><div><span className="panel-kicker">ACTION QUEUE</span><h2>Recent exceptions <span>{filtered.length}</span></h2></div><button type="button" className="text-button" onClick={() => setView('exceptions')}>View queue <span>→</span></button></div>
              <ExceptionTable records={filtered.slice(0, 5)} reviews={reviews} activeId={activeRecord?.id} onSelect={id => { setActiveId(id); setView('exceptions'); }} compact />
            </section>
            <div className="overview-side"><section className="panel chart-panel"><div className="panel-heading"><div><span className="panel-kicker">OPEN ITEMS</span><h2>By location</h2></div><span className="chart-legend"><i /> Open</span></div><LocationChart records={exceptions} /><div className="chart-footer"><span>Location</span><span>{openCount} items need a decision</span></div></section>
              <section className="panel source-health"><div className="panel-heading"><div><span className="panel-kicker">INPUT RECORDS</span><h2>Data sources</h2></div><button type="button" className="text-button" onClick={() => setView('data')}>Manage</button></div>{Object.entries(SOURCE_NAMES).map(([key, name]) => <div className="source-health-row" key={key}><span className="source-health-mark">{key === 'sales' ? '↗' : key === 'stock' ? '▤' : '⇄'}</span><span><b>{name}</b><small>{sourceCounts[key]} {sourceCounts[key] === 1 ? 'record' : 'records'}</small></span><i className={sourceCounts[key] ? 'connected' : ''}>{sourceCounts[key] ? 'READY' : 'EMPTY'}</i></div>)}</section></div>
          </div>
          <p className="workspace-footnote"><i /> Sample records are fictional. {account ? 'Your workspace syncs to Supabase.' : 'Imports and review decisions stay in this browser.'}</p>
        </>}

        {view === 'exceptions' && <div className="exceptions-layout"><section className="panel full-queue"><div className="panel-heading"><div><span className="panel-kicker">{openCount} OPEN · {reviewedCount} REVIEWED</span><h2>All flagged records</h2></div><button type="button" className="outline-action" onClick={exportReport}>↓ Export CSV</button></div><ExceptionTable records={filtered} reviews={reviews} activeId={activeRecord?.id} onSelect={setActiveId} /></section><ReviewPanel record={activeRecord} review={activeRecord ? reviews[activeRecord.id] : null} onReviewChange={updateReview} cloud={Boolean(account)} /></div>}

        {view === 'data' && <ManualRecordForm onAdd={(type, row) => { if (dataset[type].length >= MAX_IMPORT_ROWS) { setToast(`A source can contain at most ${MAX_IMPORT_ROWS} records.`); return; } setDataset(current => ({ ...current, [type]: [...current[type], row] })); setToast(`${SOURCE_NAMES[type]} record added.`); }} cloud={Boolean(account)} />}
        {view === 'data' && <div className="data-page"><section className="panel import-panel"><div className="panel-heading"><div><span className="panel-kicker">CSV IMPORT</span><h2>Bring in the daily close</h2><p>Upload one file for each source. Each new file replaces that source’s current records.</p></div><span className="local-badge"><i /> {account ? 'SYNCED TO CLOUD' : 'ON THIS DEVICE'}</span></div><div className="source-card-list">{Object.keys(SOURCE_NAMES).map(type => <SourceCard key={type} type={type} count={sourceCounts[type]} onUpload={uploadSource} onTemplate={downloadTemplate} cloud={Boolean(account)} />)}</div><div className="format-note"><b>Required columns</b>{Object.entries(SOURCE_FIELDS).map(([type, fields]) => <p key={type}><span>{SOURCE_NAMES[type]}</span><code>{fields}</code></p>)}</div></section><aside className="data-aside"><section className="panel rules-summary"><span className="panel-kicker">HOW FLAGS WORK</span><h2>One daily picture, three records.</h2><p>Expected usage comes from sold portions and recipe quantities. Recorded usage comes from opening stock, deliveries and closing counts.</p><div className="rule-equation">OPENING <i>＋</i> RECEIVED <i>−</i> CLOSING <i>＝</i> RECORDED USE</div><div className="rule-equation">SALES <i>×</i> RECIPE <i>＝</i> EXPECTED USE</div><button type="button" className="text-button" onClick={() => setView('settings')}>Adjust review threshold →</button></section><section className="panel sample-panel"><span className="panel-kicker">TRY THE WORKSPACE</span><h3>Restore sample records</h3><p>Replace current imports and review statuses with fictional example data.</p><button type="button" className="outline-action" onClick={resetSample}>Restore sample workspace</button></section></aside></div>}

        {view === 'reports' && <section className="panel report-panel"><div className="panel-heading"><div><span className="panel-kicker">CURRENT WORKSPACE</span><h2>Inventory exception report</h2><p>Includes source evidence, variance calculations and the current review state.</p></div><button type="button" className="primary-action" onClick={exportReport}>↓ Download CSV</button></div><ExceptionTable records={filtered} reviews={reviews} activeId={activeId} onSelect={id => { setActiveId(id); setView('exceptions'); }} /><p className="report-note">The exported file contains the filtered exception list only.</p></section>}

        {view === 'help' && <div className="help-grid"><section className="panel help-card"><span className="panel-kicker">GET STARTED</span><h2>Set up your inventory review</h2><ol><li><b>Add locations and stock counts.</b> Enter a stock record; saving it creates the location and item in your workspace.</li><li><b>Add sales and delivery records.</b> Reuse the same date, location, item and unit so records match.</li><li><b>Review exceptions.</b> Adjust the threshold, assign a manager and record the decision.</li></ol><button type="button" className="primary-action" onClick={() => setView('data')}>＋ Set up locations & inventory</button></section><section className="panel help-card"><span className="panel-kicker">HELP & SUPPORT</span><h2>Need help setting up?</h2><p>Use Contact from the product footer to reach support. Don’t include passwords or sensitive customer details.</p><button type="button" className="outline-action" onClick={() => { window.location.hash = '#/contact'; }}>Contact support →</button><button type="button" className="text-button" onClick={() => setView('settings')}>Open review rules</button></section></div>}
        {view === 'settings' && <div className="settings-grid"><section className="panel threshold-panel"><span className="panel-kicker">EXCEPTION THRESHOLD</span><h2>When should usage be flagged?</h2><p>Flag an item when recorded usage differs from expected usage by this amount or more. Invoice and delivery mismatches and missing records are always flagged.</p><label className="threshold-control"><input type="range" min="1" max="30" value={threshold} onChange={event => setThreshold(Number(event.target.value))} /><span>{threshold}%</span></label><div className="threshold-scale"><span>1% · Sensitive</span><span>30% · Strict</span></div><div className="threshold-result"><span>Exceptions at this threshold</span><b>{exceptions.length}</b></div></section><section className="panel workspace-settings"><span className="panel-kicker">WORKSPACE</span><h2>{account ? 'Cloud data & privacy' : 'Local data & privacy'}</h2><ul>{account ? <><li>Source files are read in this browser and saved to your Supabase workspace.</li><li>Your account can access its own workspace record.</li><li>No restaurant POS or supplier system is connected.</li></> : <><li>Source files are read in this browser.</li><li>Review statuses are saved in local browser storage.</li><li>Sign in with Supabase to sync across devices.</li></>}</ul><button type="button" className="outline-action" onClick={resetSample}>Restore sample workspace</button></section></div>}
      </section>
      <footer className="legal-workspace-footer"><span><mark>[Legal business name]</mark> · <mark>[Full business address]</mark></span><span><a href="#/privacy" target="_blank" rel="noreferrer">Privacy</a><a href="#/terms" target="_blank" rel="noreferrer">Terms</a><a href="#/refund" target="_blank" rel="noreferrer">Refunds</a><a href="#/about" target="_blank" rel="noreferrer">About</a><a href="#/contact" target="_blank" rel="noreferrer">Contact</a><a href="#/pricing" target="_blank" rel="noreferrer">Pricing</a></span></footer>
    </main>
    {toast && <div className="toast" role="status"><i />{toast}</div>}
  </div>;
}

export default function App() {
  const [screen, setScreen] = useState('landing');
  const [page, setPage] = useState(() => window.location.hash.startsWith('#/') ? window.location.hash.slice(2) : '');
  const [account, setAccount] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  useEffect(() => {
    if (!supabase) { setAuthChecked(true); return undefined; }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setAccount(session?.user ?? null);
      if (_event === 'PASSWORD_RECOVERY') { setPasswordRecovery(true); setScreen('auth'); }
      if (_event === 'SIGNED_OUT') { setPasswordRecovery(false); setScreen('landing'); }
      setAuthChecked(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const syncPage = () => setPage(window.location.hash.startsWith('#/') ? window.location.hash.slice(2) : '');
    window.addEventListener('hashchange', syncPage);
    return () => window.removeEventListener('hashchange', syncPage);
  }, []);

  if (page) return <><LegalPages page={page} /><CookieConsent /></>;
  if (!authChecked) return <><div className="auth-loading"><img src="/brand/next-action-studio-icon-dark.svg" alt="" /><span>Loading workspace…</span></div><CookieConsent /></>;
  if (screen === 'workspace') return <><Workspace onHome={() => setScreen('landing')} account={account} onLogout={async () => { await signOut(); setAccount(null); setScreen('landing'); }} /><CookieConsent /></>;
  if (screen === 'auth') return <><AuthScreen recovery={passwordRecovery} onBack={() => { setPasswordRecovery(false); setScreen('landing'); }} onAuthenticated={user => { setPasswordRecovery(false); setAccount(user); setScreen('workspace'); }} onRecoveryComplete={user => { setPasswordRecovery(false); setAccount(user); setScreen('workspace'); }} onTrySample={() => { setPasswordRecovery(false); setScreen('workspace'); }} /><CookieConsent /></>;
  return <><LandingPage onTrySample={() => { window.umami?.track('sample_workspace_opened'); setScreen('workspace'); }} onSignIn={() => { window.umami?.track('sign_in_opened'); setScreen('auth'); }} /><CookieConsent /></>;
}
