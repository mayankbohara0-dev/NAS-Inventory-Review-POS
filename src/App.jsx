import { useEffect, useMemo, useState } from 'react';
import { calculateExceptions, CSV_TEMPLATES, exceptionsToCsv, parseCsv, SAMPLE_DATA } from './sample-data';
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
  { id: 'overview', icon: 'â—«', label: 'Overview' },
  { id: 'exceptions', icon: '!', label: 'Exceptions' },
  { id: 'data', icon: 'â‡…', label: 'Manage data' },
  { id: 'reports', icon: 'â–¤', label: 'Reports' },
  { id: 'settings', icon: 'âš™', label: 'Rules' },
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
  if (value === null || value === undefined) return 'â€”';
  return `${Number(value).toFixed(1)} ${unit}`.trim();
}

function formatVariance(value) {
  if (value === null || value === undefined) return 'â€”';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

function ReviewPanel({ record, review, onReviewChange, cloud }) {
  if (!record) return <section className="panel detail-empty"><span className="empty-icon">âœ“</span><h3>All clear here</h3><p>No exceptions match these filters. Try another location or import a different date.</p></section>;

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
      <div><span className="panel-kicker">LOCATION {record.location} Â· {record.date}</span><h3>{record.item}</h3></div>
      <span className={`status-chip status-${status}`}>{status === 'reviewed' ? 'REVIEWED' : status === 'assigned' ? 'ASSIGNED' : 'NEEDS REVIEW'}</span>
    </div>

    <div className="review-numbers">
      <div><span>EXPECTED USE</span><b>{formatQty(expected, record.unit)}</b><small>POS sales Ã— recipe</small></div>
      <i aria-hidden="true">â†’</i>
      <div><span>RECORDS SHOW</span><b>{formatQty(actual, record.unit)}</b><small>Opening + received âˆ’ closing</small></div>
      <div className={`review-delta ${variance < 0 ? 'under' : ''}`}><span>VARIANCE</span><b>{formatVariance(record.variancePct)}</b><small>{variance === null ? 'Needs a source' : `${variance > 0 ? '+' : ''}${formatQty(variance, record.unit)}`}</small></div>
    </div>

    <div className="review-section-title"><span>Evidence trail</span><span>3 SOURCES</span></div>
    <div className="evidence-table">
      <div className="evidence-line"><span className="evidence-index">01</span><span className="evidence-name"><b>Sales & recipe</b><small>{record.salesRows ? `${record.salesQty} portions Ã— ${Number(record.recipeQty).toFixed(3)} ${record.unit}` : 'Sales row missing'}</small></span><b className="evidence-value">{record.salesRows ? formatQty(expected, record.unit) : 'MISSING'}</b></div>
      <div className="evidence-line"><span className="evidence-index">02</span><span className="evidence-name"><b>Stock count</b><small>{record.stockRow ? `${formatQty(record.stockRow.opening_qty, record.unit)} opening Â· ${formatQty(record.stockRow.closing_qty, record.unit)} closing` : 'Stock count row missing'}</small></span><b className="evidence-value">{record.stockRow ? formatQty(actual, record.unit) : 'MISSING'}</b></div>
      <div className={`evidence-line ${record.receiptMismatch ? 'evidence-alert' : ''}`}><span className="evidence-index">03</span><span className="evidence-name"><b>Delivery & invoice</b><small>{record.deliveryRows ? `${formatQty(record.delivered, record.unit)} received Â· ${formatQty(record.invoice, record.unit)} invoiced` : 'Delivery row missing'}</small></span><b className="evidence-value">{record.deliveryRows ? record.receiptMismatch ? 'MISMATCH' : 'MATCHED' : 'MISSING'}</b></div>
    </div>

    <div className="reason-block"><span>WHY THIS WAS FLAGGED</span><ul>{record.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul></div>
    <div className="next-step-block"><span className="next-step-arrow">â†’</span><div><small>SUGGESTED REVIEW STEP</small><p>{suggestion}</p></div></div>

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
        {status === 'reviewed' ? 'Reopen review' : 'Mark reviewed'} <span aria-hidden="true">{status === 'reviewed' ? 'â†º' : 'âœ“'}</span>
      </button>
    </div>
    <p className="local-note">{cloud ? 'Your review status and assignment sync to your Supabase workspace.' : 'Your review status and assignment are saved in this browser.'}</p>
  </section>;
}

function ExceptionTable({ records, reviews, activeId, onSelect, compact = false }) {
  if (!records.length) return <div className="table-empty"><span>âœ“</span><b>No open exceptions</b><p>There are no flagged records for this filter.</p></div>;
  return <div className={`exception-table ${compact ? 'is-compact' : ''}`}>
    <div className="table-head"><span>ITEM / LOCATION</span><span>EXPECTED</span><span>RECORDED</span><span>VARIANCE</span><span>STATUS</span></div>
    {records.map(record => {
      const status = reviews[record.id]?.status ?? 'open';
      return <button type="button" key={record.id} onClick={() => onSelect(record.id)} className={`table-row ${activeId === record.id ? 'is-selected' : ''}`}>
        <span className="table-item"><b>{record.item}</b><small>Location {record.location} Â· {record.date}</small></span>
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
    setMessage('Reading fileâ€¦');
    try {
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
    <div className="source-card-icon">{type === 'sales' ? 'â†—' : type === 'stock' ? 'â–¤' : 'â‡„'}</div>
    <div className="source-card-copy"><h3>{SOURCE_NAMES[type]}</h3><p>{descriptions[type]}</p><small>{count} {count === 1 ? 'row' : 'rows'} currently loaded</small></div>
    <div className="source-card-actions">
      <label className="upload-button">{busy ? 'Readingâ€¦' : 'Choose CSV'}<input type="file" accept=".csv,text/csv" onChange={handleFile} disabled={busy || !uploadConsent} /></label>
      <label className="auth-consent upload-consent"><input type="checkbox" checked={uploadConsent} onChange={event => setUploadConsent(event.target.checked)} /><span>I may upload these records. They are used for inventory review{cloud ? ' and saved to this Supabase workspace' : ' and saved in this browser'}. <a href="#/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span></label>
      <button type="button" className="text-button" onClick={() => onTemplate(type)}>Download template</button>
      {message && <span className={`upload-message ${message.includes('Missing') || message.includes('Row ') || message.includes('unclosed') || message.includes('Add a header') ? 'is-error' : ''}`} role="status">{message}</span>}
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
    <div className="manual-entry-grid"><label>Record type<select value={type} onChange={event => { setType(event.target.value); setValues({}); }}><option value="stock">Stock count</option><option value="sales">Sales & recipe</option><option value="deliveries">Delivery & invoice</option></select></label><label>Date<input type="date" value={date} onChange={event => setDate(event.target.value)} required /></label><label>Location<input value={location} onChange={event => setLocation(event.target.value)} placeholder="e.g. Downtown" maxLength="100" required /></label><label>Inventory item<input value={item} onChange={event => setItem(event.target.value)} placeholder="e.g. Tomatoes" maxLength="120" required /></label>{fields.map(([key, label]) => <label key={key}>{label}<input type="number" min="0" step="any" value={values[key] ?? ''} onChange={event => setValues(current => ({ ...current, [key]: event.target.value }))} required /></label>)}<label>Unit<input value={unit} onChange={event => setUnit(event.target.value)} placeholder="kg, L, each" maxLength="20" required /></label></div>
    <label className="auth-consent manual-consent"><input type="checkbox" required /><span>Iâ€™m authorised to add this record. It is used for inventory review{cloud ? ' and saved to this Supabase workspace' : ' and saved in this browser'}. <a href="#/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span></label><button className="outline-action" type="submit">ï¼‹ Add {type === 'stock' ? 'stock count' : type === 'sales' ? 'sales record' : 'delivery record'}</button>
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
  }, [account?.id, cloudLoaded, cloudRecordId, dataset, reß_=¶‰ËkºwµçTÏÜÜ[HØØ][ÛÚÙ]Ü[ˆÛ\ÜÓ˜[YOH˜Ú\[YÙ[™HÏˆÜ[ÜÜ[Ù]ØØ][ÛÚ\™XÛÜ™Ï^Ù^Ù\[ÛœßHÏ]ˆÛ\ÜÓ˜[YOH˜Ú\Y›Ûİ\ˆÜ[“ØØ][ÛÜÜ[Ü[ÛÜ[Ûİ[H][\È™YYHXÚ\Ú[ÛÜÜ[Ù]ÜÙXİ[ÛƒBˆÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[Ûİ\˜ÙKZX[]ˆÛ\ÜÓ˜[YOHœ[™[ZXY[™È]Ü[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆ’S”U‘PÓÔ‘ÏÜÜ[‘]HÛİ\˜Ù\ÏÚÙ]]Ûˆ\OH˜]ÛˆˆÛ\ÜÓ˜[YOH^X]ÛˆˆÛÛXÚÏ^Ê
HOˆÙ]šY]Ê	Ù]IÊ_O“X[˜YÙOØ]ÛÙ]ÓØš™Xİ™[šY\ÊÓÕTÑWÓSQTÊK›X\

ÚÙ^K˜[YWJHOˆ]ˆÛ\ÜÓ˜[YOHœÛİ\˜ÙKZX[\›İÈˆÙ^O^ÚÙ^_OÜ[ˆÛ\ÜÓ˜[YOHœÛİ\˜ÙKZX[[X\šÈÚÙ^HOOH	ÜØ[\ÉÈÈ	ø¡¥ÉÈˆÙ^HOOH	ÜİØÚÉÈÈ	ø¥©	Èˆ	ø¡á	ßOÜÜ[Ü[Û˜[Y_OØÛX[ÜÛİ\˜ÙPÛİ[ÖÚÙ^W_HÜÛİ\˜ÙPÛİ[ÖÚÙ^WHOOHHÈ	Ü™XÛÜ™	Èˆ	Ü™XÛÜ™ÉßOÜÛX[ÜÜ[HÛ\ÜÓ˜[YO^ÜÛİ\˜ÙPÛİ[ÖÚÙ^WHÈ	ØÛÛ›™XİY	Èˆ	ÉßOÜÛİ\˜ÙPÛİ[ÖÚÙ^WHÈ	Ô‘PQIÈˆ	ÑSTIßOÚOÙ]Š_OÜÙXİ[ÛÙ]ƒBˆÙ]ƒBˆÛ\ÜÓ˜[YOHÛÜšÜÜXÙKY›Ûİ›İHHÏˆØ[\H™XÛÜ™È\™HšXİ[Û˜[ˆØXØÛİ[È	Ö[İ\ˆÛÜšÜÜXÙHŞ[˜ÜÈÈİ\X˜\ÙK‰Èˆ	Ò[\ÜÈ[™™]šY]ÈXÚ\Ú[ÛœÈİ^H[ˆ\Èœ›İÜÙ\‹‰ßOÜƒBˆÏŸCBƒBˆİšY]ÈOOH	Ù^Ù\[ÛœÉÈ	‰ˆ]ˆÛ\ÜÓ˜[YOH™^Ù\[ÛœË[^[İ]ÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[[\]Y]YH]ˆÛ\ÜÓ˜[YOHœ[™[ZXY[™È]Ü[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆÛÜ[Ûİ[HÔSˆ0­ÈÜ™]šY]ÙYÛİ[H‘U’QUÑQÜÜ[[›YÙÙY™XÛÜ™ÏÚÙ]]Ûˆ\OH˜]ÛˆˆÛ\ÜÓ˜[YOH›İ][™KXXİ[ÛˆˆÛÛXÚÏ^Ù^Ü™\ÜO¸¡¤È^ÜÔÕØ]ÛÙ]^Ù\[Û•X›H™XÛÜ™Ï^Ùš[\™YH™]šY]ÜÏ^Ü™]šY]ÜßHXİ]™RY^ØXİ]™T™XÛÜ™ËšYHÛ”Ù[Xİ^ÜÙ]Xİ]™RYHÏÜÙXİ[Û™]šY]Ô[™[™XÛÜ™^ØXİ]™T™XÛÜ™H™]šY]Ï^ØXİ]™T™XÛÜ™È™]šY]ÜÖØXİ]™T™XÛÜ™šYHˆ[HÛ”™]šY]ĞÚ[™ÙO^İ\]T™]šY]ßHÛİY^Ğ›ÛÛX[ŠXØÛİ[
_HÏÙ]ŸCBƒBˆİšY]ÈOOH	Ù]IÈ	‰ˆX[X[™XÛÜ™›Ü›HÛY^Ê\K›İÊHOˆÈÙ]]\Ù]
İ\œ™[Oˆ
È‹‹˜İ\œ™[İ\WNˆË‹‹˜İ\œ™[İ\WK›İ×HJJNÈÙ]Ø\İ
	ÔÓÕTÑWÓSQTÖİ\W_H™XÛÜ™YY˜
NÈ_HÛİY^Ğ›ÛÛX[ŠXØÛİ[
_HÏŸCBˆİšY]ÈOOH	Ù]IÈ	‰ˆ]ˆÛ\ÜÓ˜[YOH™]K\YÙHÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[[\Ü\[™[]ˆÛ\ÜÓ˜[YOHœ[™[ZXY[™È]Ü[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆÔÕˆSTÔ•ÜÜ[œš[™È[ˆHZ[HÛÜÙOÚ•\ØYÛ™Hš[H›ÜˆXXÚÛİ\˜ÙKˆXXÚ™]Èš[H™\XÙ\È]Ûİ\˜Ùx &\Èİ\œ™[™XÛÜ™ËÜÙ]Ü[ˆÛ\ÜÓ˜[YOH›ØØ[X˜YÙHHÏˆØXØÛİ[È	ÔÖSÑQÈÓÕQ	Èˆ	ÓÓˆTÈU’PÑIßOÜÜ[Ù]]ˆÛ\ÜÓ˜[YOHœÛİ\˜ÙKXØ\™[\İÓØš™XİšÙ^\ÊÓÕTÑWÓSQTÊK›X\
\HOˆÛİ\˜ÙPØ\™Ù^O^İ\_H\O^İ\_HÛİ[^ÜÛİ\˜ÙPÛİ[Öİ\W_HÛ•\ØY^İ\ØYÛİ\˜Ù_HÛ•[\]O^ÙİÛ›ØY[\]_HÛİY^Ğ›ÛÛX[ŠXØÛİ[
_HÏŠ_OÙ]]ˆÛ\ÜÓ˜[YOH™›Ü›X][›İH”™\]Z\™YÛÛ[[œÏØÓØš™Xİ™[šY\ÊÓÕTÑWÑ’QSÊK›X\

İ\KšY[×JHOˆÙ^O^İ\_OÜ[ÔÓÕTÑWÓSQTÖİ\W_OÜÜ[ÛÙOÙšY[ßOØÛÙOÜŠ_OÙ]ÜÙXİ[Û\ÚYHÛ\ÜÓ˜[YOH™]KX\ÚYHÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[[\Ë\İ[[X\HÜ[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆ’ÕÈ“QÔÈÓÔ’ÏÜÜ[“Û™HZ[HXİ\™K™YH™XÛÜ™ËÚ‘^XİY\ØYÙHÛÛY\Èœ›ÛHÛÛÜ[ÛœÈ[™™XÚ\H]X[]Y\Ëˆ™XÛÜ™Y\ØYÙHÛÛY\Èœ›ÛHÜ[š[™ÈİØÚË[]™\šY\È[™ÛÜÚ[™ÈÛİ[ËÜ]ˆÛ\ÜÓ˜[YOHœ[KY\]X][Ûˆ“ÔS’S‘ÈO»ï"ÏÚOˆ‘PÑRU‘QO¸¢$ÚOˆÓÔÒS‘ÈO»ï'OÚOˆ‘PÓÔ‘QTÑOÙ]]ˆÛ\ÜÓ˜[YOHœ[KY\]X][Ûˆ”ĞSTÈO°åÏÚOˆ‘PÒTHO»ï'OÚOˆVPÕQTÑOÙ]]Ûˆ\OH˜]ÛˆˆÛ\ÜÓ˜[YOH^X]ÛˆˆÛÛXÚÏ^Ê
HOˆÙ]šY]Ê	ÜÙ][™ÜÉÊ_OY\İ™]šY]È™\ÚÛ8¡¤Ø]ÛÜÙXİ[ÛÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[Ø[\K\[™[Ü[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆ•–HHÓÔ’ÔÔPÑOÜÜ[Ï”™\İÜ™HØ[\H™XÛÜ™ÏÚÏ”™\XÙHİ\œ™[[\ÜÈ[™™]šY]Èİ]\Ù\ÈÚ]šXİ[Û˜[^[\H]KÜ]Ûˆ\OH˜]ÛˆˆÛ\ÜÓ˜[YOH›İ][™KXXİ[ÛˆˆÛÛXÚÏ^Ü™\Ù]Ø[\_O”™\İÜ™HØ[\HÛÜšÜÜXÙOØ]ÛÜÙXİ[ÛØ\ÚYOÙ]ŸCBƒBˆİšY]ÈOOH	Ü™\ÜÉÈ	‰ˆÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[™\Ü\[™[]ˆÛ\ÜÓ˜[YOHœ[™[ZXY[™È]Ü[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆÕT”‘S•ÓÔ’ÔÔPÑOÜÜ[’[™[ÜH^Ù\[Ûˆ™\ÜÚ’[˜ÛY\ÈÛİ\˜ÙH]šY[˜ÙK˜\šX[˜ÙHØ[İ[][ÛœÈ[™Hİ\œ™[™]šY]Èİ]KÜÙ]]Ûˆ\OH˜]ÛˆˆÛ\ÜÓ˜[YOHœš[X\KXXİ[ÛˆˆÛÛXÚÏ^Ù^Ü™\ÜO¸¡¤ÈİÛ›ØYÔÕØ]ÛÙ]^Ù\[Û•X›H™XÛÜ™Ï^Ùš[\™YH™]šY]ÜÏ^Ü™]šY]ÜßHXİ]™RY^ØXİ]™RYHÛ”Ù[Xİ^ÚYOˆÈÙ]Xİ]™RY
Y
NÈÙ]šY]Ê	Ù^Ù\[ÛœÉÊNÈ_HÏÛ\ÜÓ˜[YOHœ™\Ü[›İH•H^ÜYš[HÛÛZ[œÈHš[\™Y^Ù\[Ûˆ\İÛ›KÜÜÙXİ[ÛŸCBƒBˆİšY]ÈOOH	Ú[	È	‰ˆ]ˆÛ\ÜÓ˜[YOHš[YÜšYÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[[XØ\™Ü[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆ‘ÑUÕT•QÜÜ[”Ù]\[İ\ˆ[™[ÜH™]šY]ÏÚÛOYØØ][ÛœÈ[™İØÚÈÛİ[ËØˆ[\ˆHİØÚÈ™XÛÜ™ÈØ]š[™È]Ü™X]\ÈHØØ][Ûˆ[™][H[ˆ[İ\ˆÛÜšÜÜXÙKÛOOYØ[\È[™[]™\H™XÛÜ™ËØˆ™]\ÙHHØ[YH]KØØ][Û‹][H[™[š]ÛÈ™XÛÜ™ÈX]ÚÛOO”™]šY]È^Ù\[ÛœËØˆY\İH™\ÚÛ\ÜÚYÛˆHX[˜YÙ\ˆ[™™XÛÜ™HXÚ\Ú[Û‹ÛOÛÛ]Ûˆ\OH˜]ÛˆˆÛ\ÜÓ˜[YOHœš[X\KXXİ[ÛˆˆÛÛXÚÏ^Ê
HOˆÙ]šY]Ê	Ù]IÊ_O»ï"ÈÙ]\ØØ][ÛœÈ	ˆ[™[ÜOØ]ÛÜÙXİ[ÛÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[[XØ\™Ü[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆ’S	ˆÕTÔ•ÜÜ[“™YY[Ù][™È\ÏÚ•\ÙHÛÛXİœ›ÛHH›ÙXİ›Ûİ\ˆÈ™XXÚİ\ÜˆÛ¸ &][˜ÛYH\ÜİÛÜ™ÈÜˆÙ[œÚ]]™Hİ\İÛY\ˆ]Z[ËÜ]Ûˆ\OH˜]ÛˆˆÛ\ÜÓ˜[YOH›İ][™KXXİ[ÛˆˆÛÛXÚÏ^Ê
HOˆÈÚ[™İË›ØØ][Û‹š\ÚH	ÈËØÛÛXİ	ÎÈ_OÛÛXİİ\Ü8¡¤Ø]Û]Ûˆ\OH˜]ÛˆˆÛ\ÜÓ˜[YOH^X]ÛˆˆÛÛXÚÏ^Ê
HOˆÙ]šY]Ê	ÜÙ][™ÜÉÊ_O“Ü[ˆ™]šY]È[\ÏØ]ÛÜÙXİ[ÛÙ]ŸCBˆİšY]ÈOOH	ÜÙ][™ÜÉÈ	‰ˆ]ˆÛ\ÜÓ˜[YOHœÙ][™ÜËYÜšYÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[™\ÚÛ\[™[Ü[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆ‘VÑTSÓˆ‘TÒÓÜÜ[•Ú[ˆÚİ[\ØYÙH™H›YÙÙYÏÚ‘›YÈ[ˆ][HÚ[ˆ™XÛÜ™Y\ØYÙHY™™\œÈœ›ÛH^XİY\ØYÙHH\È[[İ[Üˆ[Ü™Kˆ[›ÚXÙH[™[]™\HZ\ÛX]Ú\È[™Z\ÜÚ[™È™XÛÜ™È\™H[Ø^\È›YÙÙYÜX™[Û\ÜÓ˜[YOH™\ÚÛXÛÛ›Û[œ]\OHœ˜[™ÙHˆZ[HŒHˆX^HŒÌˆ˜[YO^İ™\ÚÛHÛÚ[™ÙO^Ù]™[OˆÙ]™\ÚÛ
[X™\Š]™[\™Ù]˜[YJJ_HÏÜ[İ™\ÚÛIOÜÜ[ÛX™[]ˆÛ\ÜÓ˜[YOH™\ÚÛ\ØØ[HÜ[ŒIH0­ÈÙ[œÚ]]™OÜÜ[Ü[ŒÌ	H0­ÈİšXİÜÜ[Ù]]ˆÛ\ÜÓ˜[YOH™\ÚÛ\™\İ[Ü[‘^Ù\[ÛœÈ]\È™\ÚÛÜÜ[Ù^Ù\[ÛœË›[™İOØÙ]ÜÙXİ[ÛÙXİ[ÛˆÛ\ÜÓ˜[YOHœ[™[ÛÜšÜÜXÙK\Ù][™ÜÈÜ[ˆÛ\ÜÓ˜[YOHœ[™[ZÚXÚÙ\ˆ•ÓÔ’ÔÔPÑOÜÜ[ØXØÛİ[È	ĞÛİY]H	ˆš]˜XŞIÈˆ	ÓØØ[]H	ˆš]˜XŞIßOÚ[ØXØÛİ[ÈO”Ûİ\˜ÙHš[\È\™H™XY[ˆ\Èœ›İÜÙ\ˆ[™Ø]™YÈ[İ\ˆİ\X˜\ÙHÛÜšÜÜXÙKÛOO–[İ\ˆXØÛİ[Ø[ˆXØÙ\ÜÈ]ÈİÛˆÛÜšÜÜXÙH™XÛÜ™ÛOO“›È™\İ]\˜[ÔÈÜˆİ\Y\ˆŞ\İ[H\ÈÛÛ›™XİYÛOÏˆˆO”Ûİ\˜ÙHš[\È\™H™XY[ˆ\Èœ›İÜÙ\‹ÛOO”™]šY]Èİ]\Ù\È\™HØ]™Y[ˆØØ[œ›İÜÙ\ˆİÜ˜YÙKÛOO”ÚYÛˆ[ˆÚ]İ\X˜\ÙHÈŞ[˜ÈXÜ›ÜÜÈ]šXÙ\ËÛOÏŸOİ[]Ûˆ\OH˜]ÛˆˆÛ\ÜÓ˜[YOH›İ][™KXXİ[ÛˆˆÛÛXÚÏ^Ü™\Ù]Ø[\_O”™\İÜ™HØ[\HÛÜšÜÜXÙOØ]ÛÜÙXİ[ÛÙ]ŸCBˆÜÙXİ[ÛƒBˆ›Ûİ\ˆÛ\ÜÓ˜[YOH›YØ[]ÛÜšÜÜXÙKY›Ûİ\ˆÜ[X\šÏ–ÓYØ[\Ú[™\ÜÈ˜[YWOÛX\šÏˆ0­ÈX\šÏ–Ñ[\Ú[™\ÜÈY™\Ü×OÛX\šÏÜÜ[Ü[H™YHˆËÜš]˜XŞHˆ\™Ù]H—Ø›[šÈˆ™[H››Ü™Y™\œ™\ˆ”š]˜XŞOØOH™YHˆËİ\›\Èˆ\™Ù]H—Ø›[šÈˆ™[H››Ü™Y™\œ™\ˆ•\›\ÏØOH™YHˆËÜ™Y[™ˆ\™Ù]H—Ø›[šÈˆ™[H››Ü™Y™\œ™\ˆ”™Y[™ÏØOH™YHˆËØX›İ]ˆ\™Ù]H—Ø›[šÈˆ™[H››Ü™Y™\œ™\ˆX›İ]ØOH™YHˆËØÛÛXİˆ\™Ù]H—Ø›[šÈˆ™[H››Ü™Y™\œ™\ˆÛÛXİØOH™YHˆËÜšXÚ[™Èˆ\™Ù]H—Ø›[šÈˆ™[H››Ü™Y™\œ™\ˆ”šXÚ[™ÏØOÜÜ[Ù›Ûİ\ƒBˆÛXZ[ƒBˆİØ\İ	‰ˆ]ˆÛ\ÜÓ˜[YOHØ\İˆ›ÛOHœİ]\ÈHÏİØ\İOÙ]ŸCBˆÙ]ÃBŸCBƒB™^ÜY˜][[˜İ[Ûˆ\

HÃBˆÛÛœİÜØÜ™Y[‹Ù]ØÜ™Y[—HH\ÙTİ]J	Û[™[™ÉÊNÃBˆÛÛœİÜYÙKÙ]YÙWHH\ÙTİ]J

HOˆÚ[™İË›ØØ][Û‹š\Úœİ\ÕÚ]
	ÈËÉÊHÈÚ[™İË›ØØ][Û‹š\ÚœÛXÙJŠHˆ	ÉÊNÃBˆÛÛœİØXØÛİ[Ù]XØÛİ[HH\ÙTİ]J[
NÃBˆÛÛœİØ]]ÚXÚÙYÙ]]]ÚXÚÙYHH\ÙTİ]J˜[ÙJNÃBˆÛÛœİÜ\ÜİÛÜ™™XÛİ™\KÙ]\ÜİÛÜ™™XÛİ™\WHH\ÙTİ]J˜[ÙJNÃBƒBˆ\ÙQY™™Xİ


HOˆÃBˆYˆ
\İ\X˜\ÙJHÈÙ]]]ÚXÚÙY
YJNÈ™]\›ˆ[™Yš[™YÈCBˆÛÛœİÈ]NˆÈİXœØÜš\[ÛˆHHHİ\X˜\ÙK˜]]›Û]]İ]PÚ[™ÙJ
Ù]™[Ù\ÜÚ[ÛŠHOˆÃBˆÙ]XØÛİ[
Ù\ÜÚ[ÛË\Ù\ˆÏÈ[
NÃBˆYˆ
Ù]™[OOH	ÔTÔÕÓÔ‘Ô‘PÓÕ‘T–IÊHÈÙ]\ÜİÛÜ™™XÛİ™\JYJNÈÙ]ØÜ™Y[Š	Ø]]	ÊNÈCBˆYˆ
Ù]™[OOH	ÔÒQÓ‘QÓÕU	ÊHÈÙ]\ÜİÛÜ™™XÛİ™\J˜[ÙJNÈÙ]ØÜ™Y[Š	Û[™[™ÉÊNÈCBˆÙ]]]ÚXÚÙY
YJNÃBˆJNÃBˆ™]\›ˆ

HOˆİXœØÜš\[Û‹[œİXœØÜšX™J
NÃBˆK×JNÃBƒBˆ\ÙQY™™Xİ


HOˆÃBˆÛÛœİŞ[˜ÔYÙHH

HOˆÙ]YÙJÚ[™İË›ØØ][Û‹š\Úœİ\ÕÚ]
	ÈËÉÊHÈÚ[™İË›ØØ][Û‹š\ÚœÛXÙJŠHˆ	ÉÊNÃBˆÚ[™İË˜Y]™[\İ[™\Š	Ú\ÚÚ[™ÙIËŞ[˜ÔYÙJNÃBˆ™]\›ˆ

HOˆÚ[™İËœ™[[İ™Q]™[\İ[™\Š	Ú\ÚÚ[™ÙIËŞ[˜ÔYÙJNÃBˆK×JNÃBƒBˆYˆ
YÙJH™]\›ˆYØ[YÙ\ÈYÙO^ÜYÙ_HÏÛÛÚÚYPÛÛœÙ[ÏÏÃBˆYˆ
X]]ÚXÚÙY
H™]\›ˆ]ˆÛ\ÜÓ˜[YOH˜]][ØY[™È[YÈÜ˜ÏH‹Øœ˜[™Û™^XXİ[Û‹\İY[ËZXÛÛ‹Y\šËœİ™Èˆ[HˆˆÏÜ[“ØY[™ÈÛÜšÜÜXÙx )ÜÜ[Ù]ÛÛÚÚYPÛÛœÙ[ÏÏÃBˆYˆ
ØÜ™Y[ˆOOH	İÛÜšÜÜXÙIÊH™]\›ˆÛÜšÜÜXÙHÛ’ÛYO^Ê
HOˆÙ]ØÜ™Y[Š	Û[™[™ÉÊ_HXØÛİ[^ØXØÛİ[HÛ“ÙÛİ]^Ø\Ş[˜È

HOˆÈ]ØZ]ÚYÛ“İ]

NÈÙ]XØÛİ[
[
NÈÙ]ØÜ™Y[Š	Û[™[™ÉÊNÈ_HÏÛÛÚÚYPÛÛœÙ[ÏÏÃBˆYˆ
ØÜ™Y[ˆOOH	Ø]]	ÊH™]\›ˆ]]ØÜ™Y[ˆ™XÛİ™\O^Ü\ÜİÛÜ™™XÛİ™\_HÛ˜XÚÏ^Ê
HOˆÈÙ]\ÜİÛÜ™™XÛİ™\J˜[ÙJNÈÙ]ØÜ™Y[Š	Û[™[™ÉÊNÈ_HÛ]][XØ]Y^İ\Ù\ˆOˆÈÙ]\ÜİÛÜ™™XÛİ™\J˜[ÙJNÈÙ]XØÛİ[
\Ù\ŠNÈÙ]ØÜ™Y[Š	İÛÜšÜÜXÙIÊNÈ_HÛ”™XÛİ™\PÛÛ\]O^İ\Ù\ˆOˆÈÙ]\ÜİÛÜ™™XÛİ™\J˜[ÙJNÈÙ]XØÛİ[
\Ù\ŠNÈÙ]ØÜ™Y[Š	İÛÜšÜÜXÙIÊNÈ_HÛ•TØ[\O^Ê
HOˆÈÙ]\ÜİÛÜ™™XÛİ™\J˜[ÙJNÈÙ]ØÜ™Y[Š	İÛÜšÜÜXÙIÊNÈ_HÏÛÛÚÚYPÛÛœÙ[ÏÏÃBˆ™]\›ˆ[™[™ÔYÙHÛ•TØ[\O^Ê
HOˆÈÚ[™İË[X[ZOË˜XÚÊ	ÜØ[\WİÛÜšÜÜXÙWÛÜ[™Y	ÊNÈÙ]ØÜ™Y[Š	İÛÜšÜÜXÙIÊNÈ_HÛ”ÚYÛ’[^Ê
HOˆÈÚ[™İË[X[ZOË˜XÚÊ	ÜÚYÛ—Ú[—ÛÜ[™Y	ÊNÈÙ]ØÜ™Y[Š	Ø]]	ÊNÈ_HÏÛÛÚÚYPÛÛœÙ[ÏÏÃBŸCB