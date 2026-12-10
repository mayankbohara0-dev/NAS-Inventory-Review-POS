import brand from '/brand/next-action-studio-icon-dark.svg';
import './landing.css';

const sampleRows = [
  ['Chicken thigh', 'LOCATION 04', '+14%', 'needs review'],
  ['Cooking oil', 'LOCATION 03', '+23%', 'needs review'],
  ['Mozzarella', 'LOCATION 02', '−14%', 'check count'],
];

export default function LandingPage({ onTrySample, onSignIn }) {
  return <main className="product-landing">
    <header className="landing-nav">
      <a className="landing-brand" href="#top"><img src={brand} alt="" /><span>next action<small>INVENTORY REVIEW</small></span></a>
      <nav aria-label="Product navigation"><a href="#how-it-works">How it works</a><a href="#review-controls">Review controls</a><a href="#data">Data & privacy</a></nav>
      <div className="landing-nav-actions"><button type="button" className="landing-login" onClick={onSignIn}>Sign in</button><button type="button" className="landing-nav-cta" onClick={onTrySample}>Open sample workspace <span>↗</span></button></div>
    </header>

    <section className="landing-hero" id="top">
      <div className="landing-copy">
        <span className="landing-eyebrow"><i /> INVENTORY EXCEPTION REVIEW</span>
        <h1>Catch stock problems before the next order.</h1>
        <p>Inventory Review compares recipe-based sales use with stock counts and deliveries. It shows where the records disagree and gives a manager the evidence to decide what to check.</p>
        <div className="landing-actions"><button type="button" className="landing-primary" onClick={onTrySample}>Try the sample workspace <span>→</span></button><a className="landing-secondary" href="#how-it-works">See how it works <span>↓</span></a></div>
        <div className="landing-proof"><span><i>✓</i> Source records stay visible</span><span><i>✓</i> People approve changes</span><span><i>✓</i> Start with CSV files</span></div>
      </div>

      <div className="landing-product-shot" aria-label="Example inventory exception review screen">
        <div className="shot-topbar"><div className="shot-brand"><img src={brand} alt="" /><span>Inventory Review</span></div><span className="shot-sample"><i /> FICTIONAL SAMPLE</span><span className="shot-avatar">OP</span></div>
        <div className="shot-greeting"><small>DAILY CLOSE / 08 DEC</small><b>Records that need a look.</b></div>
        <div className="shot-metrics"><div className="shot-metric shot-metric-active"><small>OPEN EXCEPTIONS</small><b>04</b><span>Across 3 locations</span></div><div className="shot-metric"><small>FILES CHECKED</small><b>12</b><span>3 source types</span></div><div className="shot-metric"><small>REVIEWED</small><b>02</b><span>By your team</span></div></div>
        <div className="shot-table"><div className="shot-table-head"><span>ITEM / LOCATION</span><span>VARIANCE</span><span>STATUS</span></div>{sampleRows.map(([item, location, variance, status]) => <div className="shot-row" key={item}><span><b>{item}</b><small>{location}</small></span><strong className={variance.startsWith('−') ? 'shot-low' : ''}>{variance}</strong><em>{status}</em></div>)}</div>
        <div className="shot-evidence"><span className="shot-evidence-line"><i>01</i><b>Sales + recipe</b><small>32.0 kg expected</small></span><span className="shot-evidence-arrow">→</span><span className="shot-evidence-line"><i>02</i><b>Stock + delivery</b><small>36.5 kg recorded</small></span><span className="shot-delta">+4.5 kg</span></div>
        <div className="shot-caption"><span>EXAMPLE REVIEW · SAMPLE DATA ONLY</span><span>NO PURCHASES ARE CHANGED</span></div>
      </div>
    </section>

    <div className="landing-ruleline"><span>SALES & RECIPES</span><i>→</i><span>STOCK COUNTS</span><i>→</i><span>DELIVERY RECORDS</span><i>→</i><b>HUMAN REVIEW</b></div>

    <section className="landing-section" id="how-it-works">
      <div className="landing-section-heading"><span className="landing-eyebrow">A SMALLER DAILY CLOSE</span><h2>Three records.<br /><em>One clear next step.</em></h2><p>Use records you already have. The review stays tied to the numbers that raised the flag.</p></div>
      <div className="landing-steps"><article><span>01 / CALCULATE</span><b>Estimate expected use</b><p>Combine items sold with the recipe quantity for each portion.</p><small>SALES × RECIPE QUANTITY</small></article><article><span>02 / COMPARE</span><b>Check stock movement</b><p>Compare opening stock, received quantities and the closing count against expected use.</p><small>OPENING + RECEIVED − CLOSING</small></article><article><span>03 / REVIEW</span><b>Give a manager the evidence</b><p>Flag unusual differences, show the records and assign the follow-up.</p><small>NO AUTOMATIC ORDER CHANGES</small></article></div>
    </section>

    <section className="landing-controls" id="review-controls">
      <div><span className="landing-eyebrow">BUILT FOR EXCEPTIONS</span><h2>Useful when the records disagree.</h2><p>Find high usage variance, invoice-to-delivery differences, missing source rows and mismatched units. Set the variance threshold that fits your operation.</p></div>
      <div className="controls-list"><span><i>01</i><b>See why each item was flagged</b><small>Keep the calculation and source rows together.</small></span><span><i>02</i><b>Assign a person to follow up</b><small>Save review status in the workspace.</small></span><span><i>03</i><b>Export the exception list</b><small>Share the current filtered review as CSV.</small></span></div>
    </section>

    <section className="landing-data" id="data"><div><span className="landing-eyebrow">START WITH YOUR FILES</span><h2>Bring a daily close.<br /><em>Keep your systems.</em></h2><p>Import CSV exports for sales, stock counts and deliveries. The workspace shows the records that can be matched and calls out missing data before a person acts.</p><button type="button" className="landing-primary" onClick={onTrySample}>Explore the workspace <span>→</span></button></div><div className="landing-data-stack"><span><i>↗</i><b>Sales & recipes</b><small>item · portions · recipe qty</small><em>CSV</em></span><span><i>▤</i><b>Stock counts</b><small>opening qty · closing qty</small><em>CSV</em></span><span><i>⇄</i><b>Deliveries & invoices</b><small>received qty · invoice qty</small><em>CSV</em></span></div></section>

    <footer className="landing-footer"><a className="landing-brand" href="#top"><img src={brand} alt="" /><span>next action<small>INVENTORY REVIEW</small></span></a><span><mark>[Legal business name]</mark> · <mark>[Full business address]</mark></span><nav className="landing-legal-links"><a href="#/about">About</a><a href="#/contact">Contact</a><a href="#/pricing">Pricing</a><a href="#/privacy">Privacy</a><a href="#/terms">Terms</a><a href="#/refund">Refunds</a></nav><button type="button" onClick={onSignIn}>Sign in to your workspace ↑</button></footer>
  </main>;
}
